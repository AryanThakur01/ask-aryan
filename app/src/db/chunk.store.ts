import { Prisma, type PrismaClient } from '@prisma/client';

/**
 * Every read and write of the `chunks` table, in one place.
 *
 * Takes a `PrismaClient` rather than resolving one itself, so the Nest service
 * and the local ingest CLI share this single implementation instead of each
 * writing their own SQL — the ingest path and the query path must agree about
 * how a vector is serialised, or retrieval silently breaks.
 *
 * Everything touching `embedding` goes through `$queryRaw`/`$executeRaw`:
 * pgvector's type has no Prisma equivalent, so the column is
 * `Unsupported("vector(768)")` in the schema and Prisma Client cannot read or
 * write it through the generated API. Prisma still owns the column and the
 * migration; only these few statements are hand-written.
 */

/** A chunk ready to be stored. */
export interface ChunkRecord {
  /** File basename without extension: `resume`, `projects`. */
  source: string;
  content: string;
  /** Unit-length vector, exactly `EMBEDDING_DIMENSIONS` long. */
  embedding: number[];
}

/** A chunk returned by a similarity search. */
export interface MatchedChunk {
  id: number;
  source: string;
  content: string;
  /** Cosine similarity in [-1, 1]; 1 is identical. */
  similarity: number;
}

/** Row shape `match_chunks` returns, before bigint/numeric narrowing. */
interface MatchRow {
  id: bigint;
  source: string;
  content: string;
  similarity: number;
}

export class ChunkStore {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Replaces every chunk belonging to `source` with `chunks`, and stores the
   * original `markdown` beside them, atomically.
   *
   * Replace rather than upsert because chunk boundaries move when a file is
   * edited: upserting by id would leave orphaned chunks of deleted text in the
   * index, and the bot would keep citing paragraphs that no longer exist.
   *
   * Both statements run in one interactive transaction, so a failure mid-ingest
   * leaves the previous version of the file served rather than a half-indexed
   * file.
   */
  async replaceSource(
    source: string,
    chunks: ChunkRecord[],
    markdown: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // The original file, so `yarn knowledge:export` can restore it exactly.
      // Same transaction as the chunks, so the stored file and the index never
      // describe different versions.
      await tx.document.upsert({
        where: { source },
        create: { source, content: markdown },
        update: { content: markdown },
      });

      await tx.chunk.deleteMany({ where: { source } });

      if (chunks.length === 0) return;

      // One statement for all rows regardless of count: `unnest` zips the two
      // arrays into rows, so the parameter count stays at three and there is no
      // generated SQL string to get wrong.
      await tx.$executeRaw`
        INSERT INTO chunks (source, content, embedding)
        SELECT ${source}, chunk.content, chunk.embedding::vector
        FROM unnest(
          ${chunks.map((chunk) => chunk.content)}::text[],
          ${chunks.map((chunk) => toVectorLiteral(chunk.embedding))}::text[]
        ) AS chunk(content, embedding)
      `;
    });
  }

  /**
   * Returns the `limit` chunks closest to `embedding` that clear
   * `minSimilarity`, nearest first.
   *
   * An empty result is the expected answer for an off-topic question, not an
   * error — it is what lets the API refuse instead of inventing something.
   */
  async match(
    embedding: number[],
    limit: number,
    minSimilarity: number,
  ): Promise<MatchedChunk[]> {
    const rows = await this.prisma.$queryRaw<MatchRow[]>`
      SELECT * FROM match_chunks(
        ${toVectorLiteral(embedding)}::vector,
        ${limit}::int,
        ${minSimilarity}::float
      )
    `;

    // `id` is a bigint so it arrives as a BigInt, which does not survive
    // JSON.stringify. Narrowed here rather than leaking out of the store.
    return rows.map((row) => ({
      id: Number(row.id),
      source: row.source,
      content: row.content,
      similarity: Number(row.similarity),
    }));
  }

  /** Every stored knowledge file, sorted by source. */
  async documents(): Promise<{ source: string; content: string }[]> {
    return this.prisma.document.findMany({
      select: { source: true, content: true },
      orderBy: { source: 'asc' },
    });
  }

  /** Chunk count per source. Used by the ingest CLI to report what it indexed. */
  async countBySource(): Promise<Record<string, number>> {
    const grouped = await this.prisma.chunk.groupBy({
      by: ['source'],
      _count: { _all: true },
      orderBy: { source: 'asc' },
    });

    return Object.fromEntries(
      grouped.map((row) => [row.source, row._count._all]),
    );
  }

  /** True once the schema is reachable — a cheap liveness probe. */
  async ping(): Promise<void> {
    await this.prisma.$queryRaw(Prisma.sql`SELECT 1`);
  }
}

/**
 * Serialises a vector the way pgvector's text input expects: `[1,2,3]`.
 *
 * The literal is passed as a bound `text` parameter and cast with `::vector` in
 * SQL, so the values are never interpolated into the statement.
 */
export function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(',')}]`;
}
