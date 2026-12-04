# Setup Guide

How to run Ask Aryan locally, from an empty Supabase project to a working health check.

> All application code lives in the [`app/`](../app) directory. Run every command below from there unless a step says otherwise.

---

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | `>= 24` | `@codegenie/serverless-express` v5 requires it; also matches the Lambda runtime |
| Yarn | `1.x` (Classic) | Package manager |
| Supabase project | free tier | Postgres with the `pgvector` extension |
| Gemini API key | free tier | Google AI Studio, no card needed |

---

## Walkthrough

### 1. Install Node 24 and Yarn

```bash
node --version    # v24.x
yarn --version    # 1.22.x
```

On Node 22 the install fails the engine check. You can get past it with `yarn install --ignore-engines`, but `@codegenie/serverless-express` is then running outside its supported range, so prefer Node 24.

### 2. Clone and install

```bash
git clone https://github.com/AryanThakur01/ask-aryan.git
cd ask-aryan/app
yarn install
```

`yarn install` also runs `prisma generate` through the `postinstall` hook, so the generated Prisma Client exists before the first build.

### 3. Create a Supabase project

Create a new project at [supabase.com](https://supabase.com) and note the database password you set. The migration enables `pgvector` itself (`create extension if not exists vector`), so there is nothing to switch on in the dashboard.

### 4. Get the connection string

In the dashboard go to **Project Settings → Database → Connection string → URI**, and replace `[YOUR-PASSWORD]` with your database password. Use the **session pooler** (port `5432`) for local work and for ingest. The transaction pooler (port `6543`) is for the deployed Lambda; see [Deployment](deployment.md#configuration).

Keep `?sslmode=require` on the end. Supabase refuses plaintext connections.

### 5. Get a Gemini API key

Create a free key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey). No card is needed.

### 6. Create `app/.env`

```bash
cp .env.example .env
```

Set `DATABASE_URL` and `GEMINI_API_KEY`. Everything else has a default or is optional. See [Environment variables](#environment-variables).

### 7. Run the migration

No migration is committed. Prisma authors migrations itself, on your machine, against a live database, so `app/prisma/migrations/` only appears once you generate one. The first run is three steps, from `app/`:

```bash
yarn migrate:dev --create-only --name init                        # 1. Prisma writes the migration from the schema, without applying it
cat prisma/manual/match_chunks.sql >> prisma/migrations/*_init/migration.sql   # 2. append the SQL the schema cannot express
yarn migrate                                                      # 3. apply it
```

Step 1 needs a reachable database, because Prisma compares the schema against one. Step 2 exists because `match_chunks()`, `ENABLE ROW LEVEL SECURITY` and the `REVOKE`s have no equivalent in the Prisma schema language, so they are kept in [`app/prisma/manual/match_chunks.sql`](../app/prisma/manual/match_chunks.sql) and appended to the generated migration. See [`app/prisma/manual/README.md`](../app/prisma/manual/README.md) for the detail. The result creates the `chunks` table, the `match_chunks` function and the row-level-security lockdown.

Later schema changes are just `yarn migrate:dev --name <what-changed>`; the manual file is not involved again unless the function itself changes. To check state at any point:

```bash
yarn migrate:status       # prisma migrate status: list applied / pending
```

Prisma records what it has applied in its own `_prisma_migrations` table, so re-running `yarn migrate` is harmless: it skips migrations already applied. Note that the SQL itself is not re-runnable on its own, because Prisma's generated `CREATE TABLE` carries no `IF NOT EXISTS` — applying a migration file by hand twice fails with `42P07`. Let the ledger decide, rather than running the file directly.

`yarn migrate` reads `DIRECT_URL` if it is set and falls back to `DATABASE_URL` (see [`prisma.config.ts`](../app/prisma.config.ts)). If `DATABASE_URL` is the transaction pooler, set `DIRECT_URL` as well; see [Environment variables](#environment-variables).

### 8. Ingest the knowledge base

```bash
yarn ingest --dry-run     # chunk and report; no API calls, no writes
yarn ingest               # embed and store
```

Run the dry run first and check the chunk counts and longest-chunk lengths look sensible. Ingest is the only way text enters the index. See [Ingest flags](#ingest-flags).

### 9. Start the server and check it

```bash
yarn start:dev
```

```bash
curl http://localhost:3001/api/v1/health
```

A `200` with `"database": "up"` confirms the app booted and reached Postgres. See the [API reference](api.md#get-apiv1health).

---

## Environment variables

The app validates these at startup with Zod ([`config.schema.ts`](../app/src/common/config/config.schema.ts)) and **refuses to boot** if a required one is missing or malformed. The `ingest` and `calibrate` CLIs load `app/.env` and validate against the same schema. `prisma migrate` does not go through this schema: [`prisma.config.ts`](../app/prisma.config.ts) loads `app/.env` itself and reads only `DIRECT_URL` and `DATABASE_URL`.

| Variable | Required / default | Description |
| --- | --- | --- |
| `PORT` | default `3001` | HTTP port for the local server |
| `NODE_ENV` | default `development` | `development` \| `production` \| `test` |
| `DATABASE_URL` | **required** | Postgres connection string, must start with `postgres`. Include the password and `sslmode=require` |
| `DIRECT_URL` | optional | Direct Postgres connection string, used **only** by `prisma migrate`. Migrations take advisory locks and run DDL, which Supabase's transaction pooler cannot carry, so set it when `DATABASE_URL` points at that pooler. Unset, `prisma migrate` falls back to `DATABASE_URL` |
| `GEMINI_API_KEY` | **required** | Google AI Studio API key |
| `GEMINI_EMBEDDING_MODEL` | default `gemini-embedding-001` | Model used to embed chunks and questions |
| `GEMINI_CHAT_MODEL` | default `gemini-2.5-flash-lite` | Answer model. Any free Gemini Flash or Flash-Lite model. Read by the config, but not yet called (see [API](api.md#planned)) |
| `EMBEDDING_DIMENSIONS` | default `768` | Vector width. Must equal `vector(768)` in the migration and in `match_chunks`; changing it needs a new migration and a re-ingest |
| `RETRIEVAL_TOP_K` | default `5` | Chunks retrieved per question. Integer, max `20` |
| `RETRIEVAL_MIN_SIMILARITY` | default `0.6` | Cosine-similarity floor in `[0, 1]`. Below it, nothing is retrieved and the API refuses to answer. Measured with `yarn calibrate` — see [architecture](architecture.md#calibrating-the-threshold) before changing it |

---

## Ingest flags

| Flag | Effect |
| --- | --- |
| `--dry-run` | Chunk every file and print the counts. No embedding calls, no database writes, and no `.env` is needed |
| `--only=<source>` | Index one source only, e.g. `--only=resume`. Repeatable. `<source>` is the filename without `.md` |
| `--allow-todo` | Index files that still contain `TODO(aryan)` markers |

Flags go after the script name: `yarn ingest --only=resume --only=faq`.

By default ingest **refuses** any file containing a `TODO(aryan)` marker, because a placeholder in the index becomes a confident wrong answer. A dry run only prints a note about those files, since it writes nothing. The rules for writing knowledge files are in [`knowledge/README.md`](../knowledge/README.md). Re-run ingest after editing a file (see the [Usage guide](usage.md)): it replaces all of that file's chunks, so edits and deletions both take effect.

---

## Scripts

| Command | Description |
| --- | --- |
| `yarn start` | Start the server |
| `yarn start:dev` | Start in watch mode |
| `yarn start:debug` | Start in watch + debug mode |
| `yarn start:prod` | Run the compiled build (`dist/main`) |
| `yarn build` | Compile with the Nest CLI to `dist/` |
| `yarn lint` | Lint and auto-fix with ESLint |
| `yarn format` | Format `src` and `test` with Prettier |
| `yarn test` | Run the Jest unit tests |
| `yarn test:watch` | Jest in watch mode |
| `yarn test:cov` | Jest with coverage |
| `yarn migrate` | Apply pending Prisma migrations (`prisma migrate deploy`) |
| `yarn migrate:dev` | Create and apply a migration from schema changes (`prisma migrate dev`) |
| `yarn migrate:status` | List applied and pending migrations (`prisma migrate status`) |
| `yarn prisma:generate` | Regenerate the Prisma Client (`prisma generate`) |
| `yarn ingest` | Chunk, embed and store `knowledge/` |
| `yarn calibrate` | Measure `RETRIEVAL_MIN_SIMILARITY` against the question sets |

---

## Troubleshooting

**`Invalid environment in app/.env` from `ingest`** — a required variable is missing or malformed. The message lists each problem by variable name.

**`Config validation error` on startup** — the same cause, reported by the server. Check `DATABASE_URL` and `GEMINI_API_KEY` are set.

**Gemini `429` during ingest** — the free tier is rate-limited per minute. The client retries quota and `5xx` errors up to four attempts with exponential backoff, and sends batches sequentially. If it still fails, wait a minute and re-run; files already stored are unaffected.

**Database errors on the first ingest about vector dimensions** — `EMBEDDING_DIMENSIONS` does not match the `vector(768)` column.

**`prisma` commands fail with `Error in Schema engine` / `required arguments were not provided`** — neither `DIRECT_URL` nor `DATABASE_URL` is set to a non-empty value. `.env.example` ships `DIRECT_URL=` empty, which is fine as long as `DATABASE_URL` is filled in.

**Connection hangs or refuses** — check `sslmode=require` is on the URL and that the password was substituted for `[YOUR-PASSWORD]`.

**`/health` returns `503`** — the app is up but cannot reach Postgres. Check `DATABASE_URL`.

**`@prisma/client did not initialize yet`** — the generated client is missing, usually after `node_modules` was rewritten. Run `yarn prisma:generate`.

**Port already in use**

```bash
lsof -i :3001
kill -9 <PID>
```


---

## Calibrating the retrieval threshold

```bash
yarn calibrate
```

Embeds the current knowledge base in memory and scores a set of on-topic,
off-topic and injection questions against it, then reports whether
`RETRIEVAL_MIN_SIMILARITY` sits in a window that answers the real questions and
refuses the rest. No database needed, nothing written.

Worth running after any edit to `knowledge/`, because the usable window moves
with the content. The reasoning behind the current value is in
[architecture.md](architecture.md#calibrating-the-threshold).

---

## Free-tier rate limits

The Gemini free tier allows **100 embed requests per minute**, and a batch is
counted per text inside it rather than as one request. A full ingest of this
knowledge base is around 55 embeddings and a calibration run is around 90, so
both sit close to the ceiling.

`GeminiClient` handles this rather than leaving it to luck: it paces batches to
stay under the limit, and on a 429 it backs off for 15, 30 then 60 seconds
(honouring `Retry-After` when the server sends one) rather than retrying in
milliseconds against a per-minute quota. An ingest therefore takes a little
under a minute and does not fail partway through.
