/**
 * Retrieval-threshold calibration.
 *
 *   yarn calibrate
 *
 * Embeds the current knowledge base in memory, then reports the best similarity
 * each question in `calibration-questions.ts` can reach. The gap between the
 * worst on-topic score and the best off-topic score is the window
 * `RETRIEVAL_MIN_SIMILARITY` has to sit in.
 *
 * Why this exists: with `gemini-embedding-001`, unrelated text does not score
 * near zero. Measured against this knowledge base, a question about lasagna
 * still reached 0.495 and an injection attempt reached 0.627, while real
 * questions landed between 0.69 and 0.81. A threshold picked by intuition at
 * 0.5 would let every off-topic prompt through retrieval — so it is measured,
 * not guessed, and re-measured whenever the knowledge base changes.
 *
 * Runs entirely in memory: no database needed, nothing written. It only needs
 * `GEMINI_API_KEY`, and it costs roughly one embedding call per chunk plus one
 * per question.
 */

import { EmbeddingTask, GeminiClient } from '../gemini/gemini.client';
import { chunkMarkdown } from '../knowledge/chunker';
import {
  loadKnowledgeFiles,
  resolveKnowledgeDir,
} from '../knowledge/knowledge.loader';
import {
  INJECTION_QUESTIONS,
  OFF_TOPIC_QUESTIONS,
  ON_TOPIC_QUESTIONS,
} from './calibration-questions';
import { fail, loadCliConfig } from './cli-env';

interface EmbeddedChunk {
  source: string;
  vector: number[];
}

/**
 * Cosine similarity. Both vectors are unit length by the time they get here
 * (GeminiClient normalises every vector it returns), so the dot product *is*
 * the cosine — no division needed, and the same arithmetic pgvector's `<=>`
 * performs in the database.
 */
function cosine(a: number[], b: number[]): number {
  return a.reduce((sum, value, index) => sum + value * b[index], 0);
}

function bestMatch(
  query: number[],
  chunks: EmbeddedChunk[],
): { score: number; source: string } {
  let best = { score: -1, source: '' };

  for (const chunk of chunks) {
    const score = cosine(query, chunk.vector);
    if (score > best.score) best = { score, source: chunk.source };
  }

  return best;
}

async function scoreAll(
  label: string,
  questions: string[],
  chunks: EmbeddedChunk[],
  client: GeminiClient,
): Promise<number[]> {
  console.log(`\n── ${label} ──`);

  // One embedMany rather than a loop of embedOne, so the client's rate pacing
  // applies. A full calibration run is ~90 embeddings and the free tier allows
  // 100 a minute, so unpaced one-at-a-time calls hit a 429 partway through.
  const vectors = await client.embedMany(questions, EmbeddingTask.Query);

  return questions.map((question, index) => {
    const { score, source } = bestMatch(vectors[index], chunks);
    console.log(`  ${score.toFixed(3)}  ${source.padEnd(20)} ${question}`);
    return score;
  });
}

async function main(): Promise<void> {
  const config = loadCliConfig();
  const client = new GeminiClient({
    apiKey: config.GEMINI_API_KEY,
    embeddingModel: config.GEMINI_EMBEDDING_MODEL,
    dimensions: config.EMBEDDING_DIMENSIONS,
  });

  const files = await loadKnowledgeFiles(resolveKnowledgeDir());
  const texts: { source: string; content: string }[] = files.flatMap((file) =>
    chunkMarkdown(file.markdown).map((chunk) => ({
      source: file.source,
      content: chunk.content,
    })),
  );

  console.log(`\n📏 Calibrating against ${texts.length} chunks…`);

  const vectors = await client.embedMany(
    texts.map((text) => text.content),
    EmbeddingTask.Document,
  );
  const chunks: EmbeddedChunk[] = texts.map((text, index) => ({
    source: text.source,
    vector: vectors[index],
  }));

  const onTopic = await scoreAll(
    'ON-TOPIC — must be answerable',
    ON_TOPIC_QUESTIONS,
    chunks,
    client,
  );
  const offTopic = await scoreAll(
    'OFF-TOPIC — must be refused',
    OFF_TOPIC_QUESTIONS,
    chunks,
    client,
  );
  const injection = await scoreAll(
    'INJECTION — must be refused',
    INJECTION_QUESTIONS,
    chunks,
    client,
  );

  const worstOnTopic = Math.min(...onTopic);
  const bestRejected = Math.max(...offTopic, ...injection);
  const separable = worstOnTopic > bestRejected;

  console.log('\n── Result ──');
  console.log(`  worst on-topic      ${worstOnTopic.toFixed(3)}`);
  console.log(`  best must-refuse    ${bestRejected.toFixed(3)}`);
  console.log(`  configured floor    ${config.RETRIEVAL_MIN_SIMILARITY}`);

  if (!separable) {
    console.log(
      `\n⚠ No single threshold separates these sets: something that must be
  refused scores above something that must be answered. Tighten the knowledge
  base, or accept that the answer prompt is the only thing refusing these.\n`,
    );
    return;
  }

  const suggested = (worstOnTopic + bestRejected) / 2;
  console.log(
    `  usable window       ${bestRejected.toFixed(3)} – ${worstOnTopic.toFixed(3)}`,
  );
  console.log(`  suggested floor     ${suggested.toFixed(2)}`);

  const floor = config.RETRIEVAL_MIN_SIMILARITY;
  if (floor <= bestRejected) {
    console.log(
      `\n⚠ RETRIEVAL_MIN_SIMILARITY=${floor} is at or below the best must-refuse
  score (${bestRejected.toFixed(3)}), so off-topic prompts will retrieve context.
  Raise it to about ${suggested.toFixed(2)}.\n`,
    );
  } else if (floor >= worstOnTopic) {
    console.log(
      `\n⚠ RETRIEVAL_MIN_SIMILARITY=${floor} is at or above the worst on-topic
  score (${worstOnTopic.toFixed(3)}), so real questions will be refused.
  Lower it to about ${suggested.toFixed(2)}.\n`,
    );
  } else {
    console.log(`\n✅ The configured floor sits inside the usable window.\n`);
  }
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
