import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

/**
 * Where `prisma migrate` finds the database.
 *
 * Prisma 7 takes the connection URL out of the schema, and it does not read
 * `.env` for itself either — the CLI runs outside the app's own start-up, which
 * is where `--env-file` would normally come in. So the file is loaded here,
 * with Node's own loader rather than a dependency.
 *
 * The schema says what the shape is, this says which database to apply it to,
 * and the running process gets its own connection through the adapter in
 * `src/db/prisma.ts`.
 *
 * DIRECT_URL is preferred when set: migrations run DDL and advisory locks,
 * which Supabase's transaction pooler cannot carry. DATABASE_URL is the
 * fallback so a plain Postgres instance needs only the one setting.
 *
 * Without a URL the datasource is left out rather than sent empty, because the
 * schema engine answers a missing one with its own usage text — `required
 * arguments were not provided: --datasource` — which reads like a broken
 * install rather than an unset setting.
 */

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

/**
 * First of these that is actually set to something.
 *
 * `??` is wrong here: `.env.example` ships `DIRECT_URL=` empty, and an empty
 * string is not nullish, so `DIRECT_URL ?? DATABASE_URL` would hand the engine
 * an empty datasource on every fresh clone — which it reports as `required
 * arguments were not provided`, reading like a broken install.
 */
function firstSet(...values: (string | undefined)[]): string | undefined {
  return values.map((value) => value?.trim()).find((value) => !!value);
}

const url = firstSet(process.env.DIRECT_URL, process.env.DATABASE_URL);

export default defineConfig({
  ...(url ? { datasource: { url } } : {}),
  migrations: { path: 'prisma/migrations' },
  schema: 'prisma/schema',
});
