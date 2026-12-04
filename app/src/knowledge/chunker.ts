/**
 * Splits a markdown knowledge file into overlapping chunks for embedding.
 *
 * Pure functions, no I/O and no framework, so the behaviour that decides answer
 * quality is directly testable (see `chunker.spec.ts`).
 *
 * Three ideas do the work:
 *
 * 1. **Split on structure, not on character count.** Cutting mid-sentence
 *    produces a chunk that retrieves well and then reads as nonsense in the
 *    prompt, so paragraphs are packed whole and only an oversized paragraph is
 *    ever cut.
 *
 * 2. **Carry the heading trail into every chunk.** A chunk is retrieved alone,
 *    with no neighbours. "June 2024 — Present" means nothing by itself; a chunk
 *    that opens with "Resume > Experience > Software Engineer, Blinker
 *    Technology" answers the question it was retrieved for. This also gives the
 *    embedding the topic words even when the body omits them.
 *
 * 3. **Overlap by whole paragraphs.** A fact that straddles a boundary would
 *    otherwise be unanswerable from either side, so each chunk re-opens with
 *    the tail of its predecessor.
 */

/** Tuning for {@link chunkMarkdown}. */
export interface ChunkOptions {
  /** Target ceiling per chunk, in estimated tokens. */
  maxTokens: number;
  /** Roughly how much of the previous chunk to repeat at the start of the next. */
  overlapTokens: number;
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = {
  maxTokens: 500,
  overlapTokens: 50,
};

export interface Chunk {
  /** Heading trail plus body — exactly the text that gets embedded and stored. */
  content: string;
  /** Position within the source file, from 0. Stable for a given input. */
  index: number;
}

/**
 * English averages close to four characters per token across Gemini's and
 * OpenAI's tokenisers, which is accurate enough to pack chunks with.
 *
 * A real tokeniser would cost a dependency and a download to tighten a number
 * that only needs to keep chunks in the right ballpark — the limit here is a
 * retrieval-quality preference (~500 tokens), not the model's hard 2k+ input
 * ceiling, so an estimate being off by a tenth changes nothing.
 */
const CHARS_PER_TOKEN = 4;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/** A paragraph of body text, tagged with the headings in scope above it. */
interface Block {
  text: string;
  /** Outermost heading first, e.g. `['Resume', 'Experience']`. */
  headings: string[];
}

const HEADING_PATTERN = /^(#{1,6})\s+(.*)$/;

/**
 * Splits markdown into chunks. Returns `[]` for input with no body text.
 *
 * Headings are consumed into the trail rather than emitted as content, so a
 * file of nothing but headings yields no chunks.
 */
export function chunkMarkdown(
  markdown: string,
  options: ChunkOptions = DEFAULT_CHUNK_OPTIONS,
): Chunk[] {
  const blocks = toBlocks(markdown);
  const packed = packBlocks(blocks, options);

  return packed.map((group, index) => ({
    content: render(group),
    index,
  }));
}

/**
 * Walks the document once, tracking the heading stack and grouping the lines
 * between blank lines into paragraphs.
 */
function toBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];

  // headings[i] is the current heading at depth i+1, or undefined if none.
  const headings: (string | undefined)[] = [];
  let paragraph: string[] = [];

  const flush = () => {
    if (paragraph.length === 0) return;
    blocks.push({
      text: paragraph.join('\n'),
      headings: headings.filter((heading): heading is string => !!heading),
    });
    paragraph = [];
  };

  for (const line of markdown.split(/\r?\n/)) {
    const heading = HEADING_PATTERN.exec(line);

    if (heading) {
      // A heading closes the paragraph above it and replaces everything at its
      // depth or deeper, so `## Skills` after `### Backend` drops "Backend".
      flush();
      const depth = heading[1].length;
      headings.length = depth;
      headings[depth - 1] = heading[2].trim();
      continue;
    }

    if (line.trim() === '') {
      flush();
      continue;
    }

    paragraph.push(line);
  }

  flush();
  return blocks;
}

/**
 * Greedily packs blocks into groups under `maxTokens`.
 *
 * A group is also closed when the heading trail changes, so one chunk never
 * spans two sections — a chunk can only carry one trail, and a mixed chunk
 * would be mislabelled.
 */
function packBlocks(blocks: Block[], options: ChunkOptions): Block[][] {
  const groups: Block[][] = [];
  let current: Block[] = [];

  const budgetFor = (group: Block[], block: Block) =>
    estimateTokens(render([...group, block]));

  for (const block of blocks) {
    for (const piece of splitOversized(block, options.maxTokens)) {
      const sectionChanged =
        current.length > 0 &&
        !sameHeadings(current[current.length - 1].headings, piece.headings);

      if (
        sectionChanged ||
        (current.length > 0 && budgetFor(current, piece) > options.maxTokens)
      ) {
        groups.push(current);
        // Re-open with the tail of what we just closed, unless the section
        // changed — overlap exists to preserve continuity, and across a section
        // boundary there is none to preserve.
        current = sectionChanged
          ? []
          : overlapTail(current, options.overlapTokens);
      }

      current.push(piece);
    }
  }

  if (current.length > 0) groups.push(current);
  return groups;
}

/**
 * Splits a paragraph that alone exceeds `maxTokens` on sentence boundaries.
 *
 * The fallback for a single sentence longer than the budget is to keep it
 * whole: an over-long chunk still reads correctly, while one cut mid-sentence
 * does not, and it stays far below the model's real input limit either way.
 */
function splitOversized(block: Block, maxTokens: number): Block[] {
  if (estimateTokens(block.text) <= maxTokens) return [block];

  const sentences = block.text.split(/(?<=[.!?])\s+/);
  const pieces: Block[] = [];
  let buffer: string[] = [];

  const flush = () => {
    if (buffer.length === 0) return;
    pieces.push({ text: buffer.join(' '), headings: block.headings });
    buffer = [];
  };

  for (const sentence of sentences) {
    const candidate = [...buffer, sentence].join(' ');
    if (buffer.length > 0 && estimateTokens(candidate) > maxTokens) flush();
    buffer.push(sentence);
  }

  flush();
  return pieces;
}

/**
 * Takes whole blocks from the end of a group until `overlapTokens` is reached,
 * so the next chunk re-opens with at least the last paragraph of this one.
 */
function overlapTail(group: Block[], overlapTokens: number): Block[] {
  if (overlapTokens <= 0 || group.length === 0) return [];

  const tail: Block[] = [];
  let budget = overlapTokens;

  for (let i = group.length - 1; i >= 0; i--) {
    const block = group[i];
    tail.unshift(block);

    budget -= estimateTokens(block.text);
    if (budget <= 0) break;
  }

  // Never repeat an entire chunk as the next chunk's overlap, or a group that
  // is one long paragraph would loop forever.
  return tail.length === group.length ? tail.slice(1) : tail;
}

/** Renders a group as the heading trail followed by its paragraphs. */
function render(group: Block[]): string {
  if (group.length === 0) return '';

  const trail = group[0].headings;
  const body = group.map((block) => block.text).join('\n\n');

  return trail.length > 0 ? `${trail.join(' > ')}\n\n${body}` : body;
}

function sameHeadings(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((heading, i) => heading === b[i]);
}
