import {
  chunkMarkdown,
  estimateTokens,
  DEFAULT_CHUNK_OPTIONS,
} from './chunker';
import { normalize } from '../gemini/gemini.client';

describe('chunkMarkdown', () => {
  it('returns no chunks for empty or heading-only input', () => {
    expect(chunkMarkdown('')).toEqual([]);
    expect(chunkMarkdown('   \n\n  ')).toEqual([]);
    expect(chunkMarkdown('# Resume\n\n## Experience')).toEqual([]);
  });

  it('keeps a short document in a single chunk', () => {
    const chunks = chunkMarkdown('# Resume\n\nAryan is an engineer.');

    expect(chunks).toHaveLength(1);
    expect(chunks[0].index).toBe(0);
    expect(chunks[0].content).toContain('Aryan is an engineer.');
  });

  it('prefixes each chunk with its heading trail', () => {
    const chunks = chunkMarkdown(
      '# Resume\n\n## Experience\n\n### Blinker\n\nJune 2024 to present.',
    );

    expect(chunks[0].content).toBe(
      'Resume > Experience > Blinker\n\nJune 2024 to present.',
    );
  });

  it('drops deeper headings when a shallower one follows', () => {
    const chunks = chunkMarkdown(
      '# Resume\n\n## Experience\n\n### Blinker\n\nFirst.\n\n## Skills\n\nSecond.',
    );

    expect(chunks[0].content).toContain('Resume > Experience > Blinker');
    // "Blinker" must not leak into the Skills section.
    expect(chunks[1].content).toContain('Resume > Skills');
    expect(chunks[1].content).not.toContain('Blinker');
  });

  it('never merges two sections into one chunk', () => {
    const chunks = chunkMarkdown('# A\n\nalpha.\n\n# B\n\nbeta.');

    expect(chunks).toHaveLength(2);
    expect(chunks[0].content).not.toContain('beta');
    expect(chunks[1].content).not.toContain('alpha');
  });

  it('splits a long section into several chunks under the budget', () => {
    const paragraph = `${'word '.repeat(60).trim()}.`;
    const markdown = `# Projects\n\n${Array.from({ length: 12 }, () => paragraph).join('\n\n')}`;

    const chunks = chunkMarkdown(markdown, {
      maxTokens: 120,
      overlapTokens: 20,
    });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(estimateTokens(chunk.content)).toBeLessThanOrEqual(120);
    }
  });

  it('overlaps consecutive chunks so a boundary fact survives', () => {
    const markdown = [
      '# Projects',
      '',
      'Alpha paragraph about the first project and what it does.',
      '',
      'Bravo paragraph about the second project and what it does.',
      '',
      'Charlie paragraph about the third project and what it does.',
      '',
      'Delta paragraph about the fourth project and what it does.',
    ].join('\n');

    const chunks = chunkMarkdown(markdown, {
      maxTokens: 50,
      overlapTokens: 20,
    });

    expect(chunks.length).toBeGreaterThan(1);
    // The tail of chunk N re-opens chunk N+1.
    const tailOfFirst = chunks[0].content.split('\n\n').at(-1);
    expect(chunks[1].content).toContain(tailOfFirst);
  });

  it('numbers chunks sequentially from zero', () => {
    const paragraph = `${'word '.repeat(60).trim()}.`;
    const markdown = `# Projects\n\n${Array.from({ length: 8 }, () => paragraph).join('\n\n')}`;

    const chunks = chunkMarkdown(markdown, {
      maxTokens: 120,
      overlapTokens: 20,
    });

    expect(chunks.map((chunk) => chunk.index)).toEqual(
      chunks.map((_, index) => index),
    );
  });

  it('splits a single oversized paragraph on sentence boundaries', () => {
    const sentence = `${'word '.repeat(40).trim()}.`;
    const markdown = `# Faq\n\n${Array.from({ length: 6 }, () => sentence).join(' ')}`;

    const chunks = chunkMarkdown(markdown, {
      maxTokens: 80,
      overlapTokens: 10,
    });

    expect(chunks.length).toBeGreaterThan(1);
    // No chunk ends mid-sentence.
    for (const chunk of chunks) {
      expect(chunk.content.trimEnd().endsWith('.')).toBe(true);
    }
  });

  it('terminates on a document that is one unsplittable paragraph', () => {
    const markdown = `# Faq\n\n${'word '.repeat(500).trim()}`;

    const chunks = chunkMarkdown(markdown, {
      maxTokens: 50,
      overlapTokens: 10,
    });

    expect(chunks).toHaveLength(1);
  });

  it('defaults to roughly 500-token chunks with 50 overlap', () => {
    expect(DEFAULT_CHUNK_OPTIONS).toEqual({
      maxTokens: 500,
      overlapTokens: 50,
    });
  });
});

describe('normalize', () => {
  it('scales a vector to unit length', () => {
    const unit = normalize([3, 4]);

    expect(unit).toEqual([0.6, 0.8]);
    expect(Math.hypot(...unit)).toBeCloseTo(1);
  });

  it('leaves an already-normalised vector unchanged', () => {
    expect(normalize([1, 0, 0])).toEqual([1, 0, 0]);
  });

  it('passes a zero vector through instead of dividing by zero', () => {
    expect(normalize([0, 0, 0])).toEqual([0, 0, 0]);
  });

  it('makes the dot product equal cosine similarity', () => {
    const a = normalize([2, 0, 1]);
    const b = normalize([4, 0, 2]);

    // Same direction, different magnitudes — cosine similarity is 1.
    const dot = a.reduce((sum, value, i) => sum + value * b[i], 0);
    expect(dot).toBeCloseTo(1);
  });
});
