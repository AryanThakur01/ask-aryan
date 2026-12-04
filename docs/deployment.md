# Deployment Guide

How Ask Aryan ships to production.

---

## Overview

Production runs as a single **AWS Lambda** (`ask-aryan-api`) fronted by a free Lambda **Function URL**. The deployed handler is `dist/lambda.handler` (see [`lambda.ts`](../app/src/lambda.ts)).

Deployment of code is fully automated via GitHub Actions — see [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml). Updating what the bot *knows* is a separate step; see [Re-ingesting the knowledge base](#re-ingesting-the-knowledge-base).

---

## Trigger

| Event | Result |
| --- | --- |
| Push to the `prod` branch | Deploys automatically |
| `workflow_dispatch` (manual run) | Deploys on demand |

A `concurrency` guard (`deploy-ask-aryan-prod`) ensures only one prod deployment runs at a time; an in-progress deploy is cancelled when a newer push arrives.

---

## Pipeline

Running from the `app/` working directory:

1. **Checkout** and set up **Node.js 24** with a Yarn cache. Node 24 is required by `@codegenie/serverless-express` v5 and matches the Lambda runtime.
2. `yarn install --frozen-lockfile` — install exact locked dependencies. The `postinstall` hook runs `prisma generate`, so the Prisma Client exists for the build.
3. `yarn lint`
4. `yarn test`
5. `yarn build` — compile to `dist/`.
6. **Prune** to production-only dependencies (`yarn install --production --frozen-lockfile --ignore-scripts`).
7. **Regenerate Prisma Client** (`npx --yes prisma@7.10.1 generate`). `--ignore-scripts` skipped `postinstall` and the prune rewrote `node_modules`, so without this step the Lambda cold-starts into `@prisma/client did not initialize yet`. `npx` is used because the `prisma` CLI is a devDependency and is no longer installed.
8. **Authenticate to AWS via OIDC** — assumes a pre-configured IAM role; no long-lived AWS keys are stored anywhere.
9. **Zip** `dist/` + `node_modules/` and push it:

   ```bash
   aws lambda update-function-code \
     --function-name ask-aryan-api \
     --zip-file fileb://dist.zip \
     --region ap-south-1
   ```

A failing lint or test step stops the run before anything is pushed.

---

## Configuration

| Setting | Value |
| --- | --- |
| AWS region | `ap-south-1` |
| Lambda function | `ask-aryan-api` |
| Handler | `dist/lambda.handler` |
| Auth | GitHub OIDC → assumed IAM role (`github-deploy-portfolio`) |
| Ingress | Lambda Function URL (free; no API Gateway) |

Runtime environment variables are configured on the Lambda function itself, not in this repository. `DATABASE_URL` and `GEMINI_API_KEY` are set there, so a secret is never in the artefact. See [Setup](setup.md#environment-variables) for the full list.

For the Lambda, set `DATABASE_URL` to the Supabase **transaction pooler** string (port `6543`), not the session pooler (port `5432`) used locally. Many short-lived containers can then share a bounded set of Postgres connections. See [Architecture](architecture.md#connection-pooling-on-lambda).

---

## Database migrations

The deploy workflow does **not** apply migrations. Changing the schema is a separate, deliberate step: run `yarn migrate` locally with `DIRECT_URL` set to the production database's direct connection string (the transaction pooler cannot carry migrations), and check it with `yarn migrate:status`. No migration is committed, so `yarn migrate` alone only applies migrations that exist in your working tree. A first-time production setup runs the three-step flow from [Setup](setup.md#7-run-the-migration) (`yarn migrate:dev --create-only --name init`, append `prisma/manual/match_chunks.sql`, then `yarn migrate`), and `--create-only` still needs a reachable database to compare against, so generate the migration against a development database rather than production. Do this before shipping code that depends on the change, because the old code keeps running until the deploy lands. See [Setup](setup.md#7-run-the-migration) and [Architecture](architecture.md#prisma-and-pgvector).

---

## Re-ingesting the knowledge base

Changing what the bot knows needs **no deploy**. Edit the files in [`knowledge/`](../knowledge) and run, locally:

```bash
cd app
yarn ingest
```

This writes straight to the Supabase database, so the live Lambda serves the new content on its next query. Use the session pooler string in your local `.env`. The day-to-day workflow is in the [Usage guide](usage.md#the-three-loops). The deployed API has no upload endpoint, so this local command is the only way text enters the index. It needs no migration unless the schema changed.

---

## Verify a deployment

After a deploy completes, hit the health endpoint through the Function URL:

```bash
curl https://<function-url>/api/v1/health
```

A `200` with `"database": "up"` confirms the app booted and can reach Postgres. A `503` with `"database": "down"` means the function is running but `DATABASE_URL` is wrong or the database is unreachable.
