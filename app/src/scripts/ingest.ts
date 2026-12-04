/**
 * Knowledge-base ingest — admin only, run locally.
 *
 *   yarn ingest                 index every knowledge file
 *   yarn ingest --dry-run       chunk and report, no API calls, no writes
 *   yarn ingest --only=resume   one source (repeatable)
 *   yarn ingest --allow-todo    index files that still have TODO markers
 *
 * This is the ONLY way text enters the index. There is no upload endpoint in
 * the deployed API, which is why "admin uploads only" needs no access check:
 * the capability does not exist in production.
 *
 * Each file is replaced in its own transaction, so one bad file does not undo
 * the others and a crash mid-run never leaves a half-indexed source.
 */

import { ChunkStore, type ChunkRecord } from '../db/chunk.store';
import { createPrismaClient } from '../db/prisma';
import { EmbeddingTask, GeminiClient } from '../gemini/gemini.client';
import { chunkMarkdown, DEFAULT_CHUNK_OPTIONS } from '../knowledge/chunker';
import {
  findUnresolved,
  loadKnowledgeFiles,
  resolveKnowledgeDir,
  TODO_MARKER,
  type KnowledgeFile,
} from '../knowledge/knowledge.loader';
import { fail, loadCliConfig } from './cli-env';

interface Args {
  dryRun: boolean;
  allowTodo: boolean;
  /** Empty means every source. */
  only: string[];
}

function parseArgs(argv: string[]): Args {
  const args: Args = { dryRun: false, allowTodo: false, only: [] };

  for (const arg of argv) {
    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--allow-todo') args.allowTodo = true;
    else if (arg.startsWith('--only='))
      args.only.push(arg.slice('--only='.length));
    else fail(`Unknown argument: ${arg}`);
  }

  return args;
}

/** A file and the chunks it produced. */
interface PreparedFile {
  file: KnowledgeFile;
  chunks: string[];
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const dir = resolveKnowledgeDir();

  console.log(`\n📚 Ask Aryan ingest`);
  console.log(`   source: ${dir}`);

  const allFiles = await loadKnowledgeFiles(dir);
  const files = args.only.length
    ? allFiles.filter((file) => args.only.includes(file.source))
    : allFiles;

  if (files.length === 0) {
    fail(
      `No knowledge file matched --only. Available: ${allFiles
        .map((file) => file.source)
        .join(', ')}`,
    );
  }

  // Chunk everything before embedding anything, so a chunking mistake is caught
  // before spending a single API call.
  const prepared = files.map<PreparedFile>((file) => ({
    file,
    chunks: chunkMarkdown(file.markdown, DEFAULT_CHUNK_OPTIONS).map(
      (chunk) => chunk.content,
    ),
  }));

  reportChunking(prepared);

  const empty = prepared.filter((entry) => entry.chunks.length === 0);
  if (empty.length > 0) {
    fail(
      `These files produced no chunks (are they only headings?): ${empty
        .map((entry) => entry.file.source)
        .join(', ')}`,
    );
  }

  if (args.dryRun) {
    const unresolved = findUnresolved(files);
    if (unresolved.length > 0) {
      console.log(
        `\n   note: a real ingest would refuse ${unresolved.join(', ')} — unresolved ${TODO_MARKER}`,
      );
    }
    console.log('\n🔍 Dry run — nothing embedded, nothing written.\n');
    return;
  }

  // Checked after the dry-run exit: a dry run writes nothing, so there is
  // nothing to protect, and chunking is exactly what you want to inspect while
  // the TODOs are still open.
  guardUnresolved(files, args.allowTodo);

  const config = loadCliConfig();

  const gemini = new GeminiClient({
    apiKey: config.GEMINI_API_KEY,
    embeddingModel: config.GEMINI_EMBEDDING_MODEL,
    dimensions: config.EMBEDDING_DIMENSIONS,
  });

  const prisma = createPrismaClient({
    connectionString: config.DATABASE_URL,
    maxConnections: 1,
  });
  const store = new ChunkStore(prisma);

  try {
    for (const { file, chunks } of prepared) {
      process.stdout.write(
        `   ${file.source} … embedding ${chunks.length} chunks`,
      );

      // RETRIEVAL_DOCUMENT, paired with RETRIEVAL_QUERY at query time. These
      // must stay matched; see GeminiService.embedQuery.
      const embeddings = await gemini.embedMany(chunks, EmbeddingTask.Document);

      const records = chunks.map<ChunkRecord>((content, index) => ({
        source: file.source,
        content,
        embedding: embeddings[index],
      }));

      await store.replaceSource(file.source, records, file.markdown);
      process.stdout.write(` → stored\n`);
    }

    await reportIndex(store);
  } finally {
    // Always release connections, or the script hangs instead of exiting.
    await prisma.$disconnect();
  }
}

/**
 * Refuses to index a file that still contains an unconfirmed fact.
 *
 * A placeholder in the knowledge base becomes a confident wrong answer in
 * production, and a wrong rate quoted to a client is worse than no rate, so
 * this is a hard stop rather than a warning.
 */
function guardUnresolved(files: KnowledgeFile[], allowTodo: boolean): void {
  const unresolved = findUnresolved(files);
  if (unresolved.length === 0) return;

  if (allowTodo) {
    console.warn(
      `\n⚠ Indexing anyway with unresolved ${TODO_MARKER} markers in: ${unresolved.join(', ')}`,
    );
    return;
  }

  fail(
    `These files still contain ${TODO_MARKER} markers:\n` +
      unresolved.map((source) => `  • ${source}.md`).join('\n') +
      `\n\nFill them in, or re-run with --allow-todo to index them as they are.`,
  );
}

function reportChunking(prepared: PreparedFile[]): void {
  const total = prepared.reduce((sum, entry) => sum + entry.chunks.length, 0);

  console.log(`\n   chunked ${prepared.length} files into ${total} chunks:`);
  for (const { file, chunks } of prepared) {
    const longest = Math.max(0, ...chunks.map((chunk) => chunk.length));
    console.log(
      `     ${file.source.padEnd(20)} ${String(chunks.length).padStart(3)} chunks   longest ${longest} chars`,
    );
  }
}

async function reportIndex(store: ChunkStore): Promise<void> {
  const counts = await store.countBySource();
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  console.log(
    `\n✅ Index now holds ${total} chunks across ${Object.keys(counts).length} sources:`,
  );
  for (const [source, count] of Object.entries(counts)) {
    console.log(`     ${source.padEnd(20)} ${String(count).padStart(3)}`);
  }
  console.log('');
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
