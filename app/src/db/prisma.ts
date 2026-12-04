import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

/**
 * Builds a PrismaClient sized for the environment it runs in.
 *
 * Framework-free so the Nest module and the ingest CLI create their clients the
 * same way, including the pool limits and the TLS setting Supabase requires.
 *
 * Uses the `pg` driver adapter rather than Prisma's own connection handling,
 * because the pool is what needs tuning for Lambda and the adapter is the only
 * place to tune it.
 */
export interface PrismaOptions {
  connectionString: string;
  /**
   * Lambda runs one request per container at a time, so a large pool there just
   * holds idle Postgres connections open across hundreds of warm containers
   * until the database refuses new ones. The CLI, doing one bulk job, wants
   * fewer still.
   */
  maxConnections?: number;
}

export function createPrismaClient({
  connectionString,
  maxConnections = 2,
}: PrismaOptions): PrismaClient {
  const adapter = new PrismaPg({
    connectionString,
    max: maxConnections,

    // Release a connection quickly: a frozen Lambda container cannot run
    // timers, so a long-lived idle connection is one the database keeps
    // reserved for a container that may never be invoked again.
    idleTimeoutMillis: 10_000,

    // Fail fast instead of hanging until the Lambda times out, which would
    // bill for the wait and return nothing useful.
    connectionTimeoutMillis: 10_000,

    // Supabase terminates plaintext connections, and its pooler presents a
    // certificate for its own hostname rather than the project's, so the chain
    // cannot be verified from here. The connection is still encrypted.
    ssl: { rejectUnauthorized: false },
  });

  return new PrismaClient({ adapter });
}
