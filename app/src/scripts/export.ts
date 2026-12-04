/**
 * Writes the knowledge files stored in the database back out as markdown.
 *
 *   yarn knowledge:export              restore into knowledge/
 *   yarn knowledge:export --force      also overwrite files that differ
 *   yarn knowledge:export --out=<dir>  restore somewhere else
 *
 * `knowledge/` is kept out of git, so the `documents` table is where the files
 * live. This is how you get them back on a new machine, or after losing the
 * folder.
 *
 * By default a local file that differs from the database is left alone and
 * reported, because it most likely holds edits that have not been ingested yet.
 * `--force` overwrites it with the stored version.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ChunkStore } from '../db/chunk.store';
import { createPrismaClient } from '../db/prisma';
import { resolveKnowledgeDir } from '../knowledge/knowledge.loader';
import { fail, loadCliConfig } from './cli-env';

interface Args {
  force: boolean;
  out: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { force: false, out: resolveKnowledgeDir() };

  for (const arg of argv) {
    if (arg === '--force') args.force = true;
    else if (arg.startsWith('--out=')) args.out = resolve(arg.slice(6));
    else fail(`Unknown argument: ${arg}`);
  }

  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const config = loadCliConfig();
  const prisma = createPrismaClient({
    connectionString: config.DATABASE_URL,
    maxConnections: 1,
  });

  try {
    const documents = await new ChunkStore(prisma).documents();

    if (documents.length === 0) {
      fail('No knowledge files are stored yet. Run `yarn ingest` first.');
    }

    mkdirSync(args.out, { recursive: true });
    console.log(`\n📤 Exporting ${documents.length} file(s) to ${args.out}\n`);

    const skipped: string[] = [];

    for (const { source, content } of documents) {
      const path = join(args.out, `${source}.md`);
      const existing = existsSync(path) ? readFileSync(path, 'utf8') : null;

      if (existing === content) {
        console.log(`   ${source}.md  unchanged`);
      } else if (existing !== null && !args.force) {
        console.log(`   ${source}.md  SKIPPED — differs from the database`);
        skipped.push(source);
      } else {
        writeFileSync(path, content);
        console.log(
          `   ${source}.md  ${existing === null ? 'written' : 'overwritten'}`,
        );
      }
    }

    if (skipped.length > 0) {
      console.log(
        `\n⚠ ${skipped.length} local file(s) differ from the database and were left alone.` +
          `\n  Run \`yarn ingest\` to store your local version, or re-run with --force` +
          `\n  to replace it with the stored one.\n`,
      );
    } else {
      console.log('\n✅ Done.\n');
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
