import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import {
  configSchema,
  type ConfigSchema,
} from '../common/config/config.schema';

/**
 * Environment loading for the local CLI scripts.
 *
 * The CLIs run outside Nest, so they cannot use ConfigModule — but they
 * validate against the very same zod schema, so the rules, coercions and
 * defaults can never drift from what the server enforces.
 */

/** Loads `app/.env` and validates it, exiting with a readable error if invalid. */
export function loadCliConfig(): ConfigSchema {
  // Resolved from this file, not from process.cwd(), so the script works when
  // invoked from the repository root as well as from app/.
  loadDotenv({ path: resolve(__dirname, '..', '..', '.env'), quiet: true });

  const parsed = configSchema.safeParse(process.env);

  if (!parsed.success) {
    const problems = parsed.error.issues
      .map(
        (issue) => `  • ${issue.path.join('.') || '(root)'}: ${issue.message}`,
      )
      .join('\n');

    fail(`Invalid environment in app/.env:\n${problems}`);
  }

  return parsed.data;
}

/** Prints a message to stderr and exits non-zero, so CI and shells notice. */
export function fail(message: string): never {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}
