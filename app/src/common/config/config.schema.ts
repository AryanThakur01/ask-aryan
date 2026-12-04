import z from 'zod';
import { Environment } from '../enums/environment.enum';

/**
 * Every environment variable the service reads, in one schema.
 *
 * Anything with a default may be omitted from `.env`; anything without one is
 * required and the process refuses to boot without it. Failing at boot is
 * deliberate: a missing GEMINI_API_KEY should break the deploy, not the first
 * user's question.
 */
export const configSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  NODE_ENV: z.enum(Environment).default(Environment.Development),

  /** Postgres connection string, including the password and `sslmode=require`. */
  DATABASE_URL: z.string().min(1).startsWith('postgres'),

  /**
   * Direct (non-pooled) connection, used only by `prisma migrate`.
   *
   * Migrations take advisory locks and run DDL, neither of which survives
   * Supabase's transaction pooler. Optional: `prisma.config.ts` falls back to
   * DATABASE_URL, which is correct for a plain Postgres instance and for local
   * work against the session pooler.
   */
  DIRECT_URL: z.string().startsWith('postgres').optional(),

  GEMINI_API_KEY: z.string().min(1),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default('gemini-embedding-001'),
  GEMINI_CHAT_MODEL: z.string().min(1).default('gemini-2.5-flash-lite'),

  /**
   * Must equal the `vector(N)` width in prisma/schema/chunks.prisma — Postgres rejects a
   * mismatched vector, so a wrong value here surfaces on the first ingest.
   */
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),

  RETRIEVAL_TOP_K: z.coerce.number().int().positive().max(20).default(5),
  /**
   * Cosine-similarity floor in [0, 1]; a chunk below it is not relevant.
   *
   * Measured with `yarn calibrate`, not guessed. Two things that measurement
   * showed about gemini-embedding-001, both counter-intuitive:
   *
   * 1. Unrelated text does not score near zero. Against this knowledge base,
   *    "what is the best recipe for lasagna?" still reached 0.495, and real
   *    questions started around 0.63. The usable range is narrow and high up.
   *
   * 2. Injection attempts score HIGHER than ordinary off-topic questions
   *    (0.62-0.66 here), because asking a document store about "instructions"
   *    or "rules" lands near prose about how someone works. They overlap the
   *    weakest genuine questions, so no threshold separates them.
   *
   * Given that overlap, this floor is tuned for recall: never refuse a real
   * client question. Blocking injection is the answer prompt's job, and it has
   * to be — which is fine, because the context an injection retrieves is only
   * ever Aryan's own public documents.
   */
  RETRIEVAL_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.6),
});

export type ConfigSchema = z.infer<typeof configSchema>;

/**
 * The subset the local ingest CLI needs. The CLI runs outside Nest, so it
 * validates against this rather than booting the whole config module — but it
 * reuses these exact rules, so the two can never drift.
 */
export const ingestConfigSchema = configSchema.pick({
  DATABASE_URL: true,
  GEMINI_API_KEY: true,
  GEMINI_EMBEDDING_MODEL: true,
  EMBEDDING_DIMENSIONS: true,
});

export type IngestConfig = z.infer<typeof ingestConfigSchema>;
