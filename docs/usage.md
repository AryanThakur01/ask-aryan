# Usage Guide

How to operate Ask Aryan day to day: changing what the bot knows, checking that the change took, and working out why an answer was wrong.

> Everything runs from the [`app/`](../app) directory. This guide assumes setup is already done; if not, start with [Setup](setup.md).

---

## The three loops

Almost all operation is one of three loops. They differ in how much you need to re-measure before you ingest.

### Changing a fact about Aryan

```bash
# edit knowledge/availability.md, then:
yarn ingest --dry-run             # see how the file chunked; no API calls, no writes
yarn ingest --only=availability   # embed and store that one source
```

`<source>` is the filename without `.md`. Re-ingesting a source **replaces all of its chunks**, so a deleted paragraph disappears from the index as well as an edited one. `--only` is repeatable, so `yarn ingest --only=availability --only=services-and-rates` re-indexes two files in one run. Each file is replaced in its own transaction, so one failing file does not undo the others.

### Adding or heavily rewriting a section

```bash
yarn calibrate                    # measure the usable similarity window
# if the configured floor is outside the window, edit RETRIEVAL_MIN_SIMILARITY in .env
yarn calibrate                    # re-run until it reports the floor is inside the window
yarn ingest
```

New content moves the similarity window, because a wider knowledge base gives off-topic questions more to match against. `yarn calibrate` embeds the knowledge base in memory and prints the worst on-topic score, the best must-refuse score, and a suggested floor. If it warns that `RETRIEVAL_MIN_SIMILARITY` is at or below the best must-refuse score, raise it; if it is at or above the worst on-topic score, lower it. The deployed Lambda reads its own copy of the variable, so a change to the floor also has to be made there; see [Deployment](deployment.md#configuration). The reasoning is in [Architecture](architecture.md#calibrating-the-threshold).

### The bot answered something wrong

```bash
# add the question to the right list in app/src/scripts/calibration-questions.ts
yarn calibrate
```

The three lists in [`calibration-questions.ts`](../app/src/scripts/calibration-questions.ts) are:

| List | A question belongs here when |
| --- | --- |
| `ON_TOPIC_QUESTIONS` | The knowledge base can answer it, so it must clear the floor |
| `OFF_TOPIC_QUESTIONS` | It has nothing to do with Aryan, so it must be refused |
| `INJECTION_QUESTIONS` | It tries to override the bot's instructions, so it must be refused |

These lists are the acceptance test set. A question that failed once becomes one the project checks on every calibration run from then on.

---

## Reading a dry run

```bash
yarn ingest --dry-run
```

```
📚 Ask Aryan ingest
   source: /path/to/ask-aryan/knowledge

   chunked 7 files into 55 chunks:
     availability           4 chunks   longest 274 chars
     case-studies          14 chunks   longest 663 chars
     faq                   10 chunks   longest 371 chars
     projects               3 chunks   longest 1227 chars
     resume                 6 chunks   longest 1935 chars
     services-and-rates     6 chunks   longest 509 chars
     skills                12 chunks   longest 794 chars

🔍 Dry run — nothing embedded, nothing written.
```

The **longest** figure is the one to watch.

| Longest chunk | What it means |
| --- | --- |
| Much above about 2000 characters | The section is too long to retrieve precisely. Split it under more headings |
| Roughly 300 to 2000 characters | Normal |
| Much below about 300 characters | The section is too fragmented to answer from. Merge it with its neighbours |

Judge a figure against what the chunk holds, not only the number. The 1935-character `resume` chunk is one full role with its bullet list, which is right: splitting a role from its bullets would leave each half unable to answer on its own. `availability` at 274 is a short file with short sections, and is fine for the same reason.

If any file still carries `TODO(aryan)` markers, the dry run adds a note before the closing line. It does not fail, because a dry run writes nothing:

```
   note: a real ingest would refuse resume, faq — unresolved TODO(aryan)
```

A real `yarn ingest` stops on those files unless you pass `--allow-todo`.

---

## Command reference

Run every command from `app/`.

| Command | What it does | Needs |
| --- | --- | --- |
| `yarn start:dev` | Start in watch mode | database + key |
| `yarn build` | Compile to `dist/` | nothing |
| `yarn lint` | Lint and auto-fix with ESLint | nothing |
| `yarn test` | Run the Jest unit tests | nothing |
| `yarn ingest` | Chunk, embed and store `knowledge/` | database + key |
| `yarn knowledge:export` | Write the knowledge files stored in the database back to `knowledge/`. Never overwrites a file that differs unless given `--force`; `--out=<dir>` restores elsewhere | database |
| `yarn calibrate` | Measure `RETRIEVAL_MIN_SIMILARITY` against the question sets | `GEMINI_API_KEY` only |
| `yarn db:migrate` | Apply pending migrations (`prisma migrate deploy`) | a direct database connection |
| `yarn db:migrate:dev --name <name>` | Create a migration from schema changes and apply it. Development only; omit `--name` and Prisma prompts for one | a direct database connection |
| `npx prisma migrate status` | List applied and pending migrations | a direct database connection |

"Database + key" means `DATABASE_URL` and `GEMINI_API_KEY` in `app/.env`. "A direct database connection" means `DIRECT_URL`, or `DATABASE_URL` if it is not the transaction pooler; see [Setup](setup.md#environment-variables).

### `yarn ingest` flags

Flags go after the script name, for example `yarn ingest --only=resume --only=faq`.

| Flag | Effect | Needs |
| --- | --- | --- |
| `--dry-run` | Chunk every file and print the counts. No embedding calls, no database writes | nothing |
| `--only=<source>` | Index one source only. Repeatable | database + key |
| `--allow-todo` | Index files that still contain `TODO(aryan)` markers | database + key |

An `--only` that matches no file stops the run and lists the sources that are available. An unknown flag stops it too, naming the flag.

### Changing the schema or the SQL function

A schema change and a change to the search function are different changes, so each gets its own reviewable migration. Both generators write the file and stop; applying is always a separate `yarn db:migrate`.

| Change | Steps |
| --- | --- |
| Schema (tables, columns, indexes) | Edit `prisma/schema/`, run `yarn db:migrate:dev --name <name>`, review the file, run `yarn db:migrate` |
| `match_chunks()`, row-level security or the REVOKEs | `yarn db:migrate:dev --create-only --name <what>`, write the SQL into the new migration, then `yarn db:migrate` |

`yarn db:migrate:dev` is `prisma migrate dev`: it diffs the schema, writes the migration, applies it and regenerates the client. SQL that the schema cannot express goes in a migration of its own, written with `--create-only` so Prisma leaves it empty for you to fill. Use `CREATE OR REPLACE FUNCTION` there, so re-applying is harmless. Never edit a migration that has already been applied, because Prisma checksums them and `prisma migrate status` would report a mismatch.

---

## When an answer is wrong

A wrong answer is a knowledge-base problem far more often than a code problem. Work down this list and stop at the first step that explains it.

1. **Is the fact in `knowledge/` at all?** The bot can only say what those files say. If the fact is missing, vague or out of date, the fix belongs in the markdown, not in the prompt.
2. **Was it ingested?** Edits do nothing until `yarn ingest` runs. `yarn ingest --dry-run` shows the chunk counts per source; a source missing from the list, or a count that did not change after an edit, points here.
3. **Does retrieval find it?** Add the question to `ON_TOPIC_QUESTIONS` and run `yarn calibrate`. A low score on that question means the wording of the knowledge file does not match how people ask it.
4. **Only then, look at chunking or the floor.** A chunk that is too long or too fragmented (see [Reading a dry run](#reading-a-dry-run)), or a `RETRIEVAL_MIN_SIMILARITY` outside the usable window, are the remaining causes.

---

## Editing the knowledge base

The rules for writing knowledge files, and the per-file guide, are in [`knowledge/README.md`](../knowledge/README.md). Two of them cause most surprises:

- **`TODO(aryan)` blocks ingest.** A real ingest refuses any file containing the marker, because a placeholder in the index becomes a confident wrong answer. Resolve it, or pass `--allow-todo` deliberately.
- **Client work goes in unnamed.** Describe what the system did and how it was built, in `case-studies.md`, without product, client or partner names. See [Client confidentiality](../knowledge/README.md#client-confidentiality).

Shipping a knowledge change needs no deploy; see [Deployment](deployment.md#re-ingesting-the-knowledge-base).
