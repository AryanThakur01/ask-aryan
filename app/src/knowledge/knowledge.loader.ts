import { readdir, readFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';

/**
 * Reads the repository's `knowledge/` directory from disk.
 *
 * Used only by the local ingest CLI. Nothing in the deployed API touches the
 * filesystem: production serves what is already in Postgres, which is what
 * keeps "admin uploads only, no public upload path" true by construction
 * rather than by an access check someone could get wrong.
 */

export interface KnowledgeFile {
  /** Basename without extension — the source label shown under an answer. */
  source: string;
  /** Absolute path, for error messages. */
  path: string;
  markdown: string;
}

/** `knowledge/README.md` documents the directory; it is not knowledge. */
const EXCLUDED = new Set(['readme']);

/**
 * Marks a fact the author has not confirmed. Ingest refuses to index a file
 * containing one, so an unverified claim cannot reach production by accident.
 */
export const TODO_MARKER = 'TODO(aryan)';

/**
 * The `knowledge/` directory, resolved from this file rather than from
 * `process.cwd()` so the CLI works from any directory.
 *
 * Walks up out of `app/src/knowledge` to the repository root.
 */
export function resolveKnowledgeDir(): string {
  return resolve(__dirname, '..', '..', '..', 'knowledge');
}

/**
 * Loads every markdown file in `dir`, sorted by source for stable output.
 *
 * Throws if the directory is missing or holds no indexable markdown — an empty
 * knowledge base would otherwise ingest "successfully" and leave a bot that
 * refuses every question.
 */
export async function loadKnowledgeFiles(
  dir: string,
): Promise<KnowledgeFile[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => {
    throw new Error(`Knowledge directory not found: ${dir}`);
  });

  const markdown = entries
    .filter((entry) => entry.isFile() && extname(entry.name) === '.md')
    .map((entry) => ({
      source: basename(entry.name, '.md'),
      path: join(dir, entry.name),
    }))
    .filter((file) => !EXCLUDED.has(file.source.toLowerCase()))
    .sort((a, b) => a.source.localeCompare(b.source));

  if (markdown.length === 0) {
    throw new Error(`No markdown files to ingest in ${dir}`);
  }

  return Promise.all(
    markdown.map(async (file) => ({
      ...file,
      markdown: await readFile(file.path, 'utf8'),
    })),
  );
}

/** The sources that still contain an unresolved TODO marker. */
export function findUnresolved(files: KnowledgeFile[]): string[] {
  return files
    .filter((file) => file.markdown.includes(TODO_MARKER))
    .map((file) => file.source);
}
