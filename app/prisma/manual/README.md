# Manual SQL

Prisma authors every migration in this repo. No migration is committed ahead of
it, so `prisma/migrations/` only appears once someone generates one.

Two things this project needs cannot be written in the Prisma schema language:

| | Why the schema cannot express it |
| --- | --- |
| `match_chunks()` | A SQL function over pgvector's `<=>` operator. Prisma models describe tables, not functions |
| RLS + `REVOKE` | Row-level security and role grants have no schema equivalent |

So [`match_chunks.sql`](match_chunks.sql) lives here and is appended to the
migration Prisma generates. This is Prisma's own documented pattern for SQL
outside the schema: generate, edit, then apply.

## Creating the first migration

```bash
cd app

# 1. Let Prisma write the migration from the schema, without applying it.
yarn migrate:dev --create-only --name init

# 2. Append the SQL the schema cannot express.
cat prisma/manual/match_chunks.sql >> prisma/migrations/*_init/migration.sql

# 3. Apply it.
yarn migrate
```

Step 1 needs a reachable database: `prisma migrate dev` compares the schema
against one. `DIRECT_URL` is used if set, otherwise `DATABASE_URL` — and it must
be a direct or session connection, because migrations take advisory locks and
run DDL that Supabase's transaction pooler cannot carry.

## Changing the schema later

Edit `prisma/schema/`, then `yarn migrate:dev --name <what-changed>`. Prisma
diffs against the database and writes only the delta, so this file is not
involved again.

Re-append from this file only when the function itself changes. `CREATE OR
REPLACE FUNCTION` makes that safe to ship in a later migration, but the
`CREATE TABLE` in the first migration is not re-runnable, so never re-apply an
old migration file by hand — let `yarn migrate` and the `_prisma_migrations`
ledger decide what has already run.
