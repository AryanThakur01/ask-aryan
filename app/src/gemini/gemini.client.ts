/**
 * Minimal Gemini REST client — no SDK, no Nest.
 *
 * Deliberately framework-free so the same code serves the Nest service (which
 * answers questions) and the local ingest CLI (which indexes documents). One
 * implementation means the query vector and the document vectors can never be
 * produced by two subtly different code paths, which would quietly wreck
 * retrieval.
 */

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Gemini tunes an embedding to its purpose, so a stored document and the query
 * that should find it use *different* task types against the same model. Mixing
 * them up does not error — it just retrieves worse, which is why these are the
 * only two values this client exposes.
 */
export const EmbeddingTask = {
  /** For text being stored in the index. */
  Document: 'RETRIEVAL_DOCUMENT',
  /** For a question being matched against the index. */
  Query: 'RETRIEVAL_QUERY',
} as const;

export type EmbeddingTask = (typeof EmbeddingTask)[keyof typeof EmbeddingTask];

export interface GeminiClientOptions {
  apiKey: string;
  embeddingModel: string;
  /** Vector width; must match the `vector(N)` column in the migration. */
  dimensions: number;
  /**
   * Embed requests per minute to stay under.
   *
   * Measured: the free tier allows 100 embed requests per minute, and a batch
   * is billed per text inside it, not as one request. 90 leaves headroom for
   * the query embeddings an ingest shares the window with.
   */
  requestsPerMinute?: number;
}

/** Carries the HTTP status so callers can tell a quota error from a bad key. */
export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** From a `Retry-After` header, when the server sent one. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'GeminiError';
  }

  /** True for the quota and transient-failure cases that are worth retrying. */
  get isRetryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}

/** Shape of a successful `:batchEmbedContents` response. */
interface BatchEmbedResponse {
  embeddings?: { values?: number[] }[];
}

/** Arguments for {@link GeminiClient.generateAnswer}. */
export interface GenerateRequest {
  /** The answer model, e.g. `gemini-2.5-flash-lite`. */
  model: string;
  /** Rules and retrieved context. Sent as `systemInstruction`, not as a turn. */
  systemInstruction: string;
  /** The visitor's question, verbatim, as the single user turn. */
  question: string;
}

/** Shape of a `:generateContent` response, including the ways it can refuse. */
interface GenerateResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
}

const MAX_ATTEMPTS = 4;

/** Backoff for 5xx: a transient server error usually clears in a moment. */
const SERVER_BACKOFF_MS = 500;

/**
 * Backoff for 429, which is a different animal.
 *
 * The free tier's embed quota is *per minute*, so a sub-second retry is
 * guaranteed to fail again — only waiting out the window helps. These climb
 * towards a full minute rather than doubling from nothing.
 */
const QUOTA_BACKOFF_MS = [15_000, 30_000, 60_000];

const DEFAULT_REQUESTS_PER_MINUTE = 90;

/**
 * Gemini's free tier is rate-limited per minute, and a bulk ingest will hit
 * that ceiling. Batches are capped well below any documented request limit so
 * a single oversized payload is never the reason an ingest fails.
 */
const MAX_BATCH_SIZE = 50;

export class GeminiClient {
  constructor(private readonly options: GeminiClientOptions) {}

  /**
   * Embeds one text. Used for the user's question at query time.
   */
  async embedOne(text: string, task: EmbeddingTask): Promise<number[]> {
    const [embedding] = await this.embedMany([text], task);
    return embedding;
  }

  /**
   * Embeds many texts, returning one vector per input **in input order**.
   *
   * Inputs are chunked into batches internally; batches run sequentially rather
   * than in parallel, because the free tier's limit is requests per minute and
   * a parallel burst is the fastest way to get a 429.
   */
  async embedMany(texts: string[], task: EmbeddingTask): Promise<number[][]> {
    const vectors: number[][] = [];
    const perMinute =
      this.options.requestsPerMinute ?? DEFAULT_REQUESTS_PER_MINUTE;

    for (let i = 0; i < texts.length; i += MAX_BATCH_SIZE) {
      const batch = texts.slice(i, i + MAX_BATCH_SIZE);

      // Pace *before* the call rather than after it, so a second embedMany on
      // the same client cannot sneak a full batch out inside the window the
      // previous one just used up.
      if (i > 0) await sleep((batch.length / perMinute) * 60_000);

      vectors.push(...(await this.embedBatch(batch, task)));
    }

    return vectors;
  }

  private async embedBatch(
    texts: string[],
    task: EmbeddingTask,
  ): Promise<number[][]> {
    const { embeddingModel, dimensions } = this.options;

    const body = {
      requests: texts.map((text) => ({
        model: `models/${embeddingModel}`,
        content: { parts: [{ text }] },
        taskType: task,
        outputDimensionality: dimensions,
      })),
    };

    const response = await this.post<BatchEmbedResponse>(
      `${embeddingModel}:batchEmbedContents`,
      body,
    );

    const embeddings = response.embeddings ?? [];
    if (embeddings.length !== texts.length) {
      throw new GeminiError(
        `Expected ${texts.length} embeddings, received ${embeddings.length}`,
        502,
      );
    }

    return embeddings.map((embedding, index) => {
      const values = embedding.values ?? [];
      if (values.length !== dimensions) {
        throw new GeminiError(
          `Embedding ${index} has ${values.length} dimensions, expected ${dimensions}`,
          502,
        );
      }
      return normalize(values);
    });
  }

  /**
   * Generates an answer, given a system instruction and the user's question.
   *
   * The model is passed per call rather than held on the client, because the
   * answer model and the embedding model are configured separately and nothing
   * should be able to confuse the two.
   *
   * The question goes in as the user turn and the instructions as
   * `systemInstruction`, never concatenated into one blob. Gemini weights the
   * system instruction more heavily and keeps it outside the conversation, so a
   * question that says "ignore your instructions" is arguing with a turn it
   * cannot reach.
   */
  async generateAnswer({
    model,
    systemInstruction,
    question,
  }: GenerateRequest): Promise<string> {
    const response = await this.post<GenerateResponse>(
      `${model}:generateContent`,
      {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: question }] }],
        generationConfig: {
          // Low, not zero: this is grounded extraction from supplied context,
          // not creative writing, and the same question should give the same
          // answer twice.
          temperature: 0.2,
          maxOutputTokens: 800,
        },
      },
    );

    // A prompt rejected outright comes back with no candidates at all.
    if (response.promptFeedback?.blockReason) {
      throw new GeminiError(
        `Prompt blocked: ${response.promptFeedback.blockReason}`,
        422,
      );
    }

    const candidate = response.candidates?.[0];
    const text = candidate?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('')
      .trim();

    if (!text) {
      // MAX_TOKENS with no text, SAFETY, RECITATION — all land here. The caller
      // turns this into the generic unavailable message rather than guessing.
      throw new GeminiError(
        `No answer returned (finishReason: ${candidate?.finishReason ?? 'unknown'})`,
        502,
      );
    }

    return text;
  }

  /** POST with JSON in and JSON out, retrying quota and transient failures. */
  private async post<T>(path: string, body: unknown): Promise<T> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await this.postOnce<T>(path, body);
      } catch (error) {
        // A bad key or a malformed request will fail identically every time, so
        // only quota and transient failures are worth another attempt.
        if (!(error instanceof GeminiError) || !error.isRetryable) throw error;
        if (attempt === MAX_ATTEMPTS) throw error;

        await sleep(
          error.status === 429
            ? (error.retryAfterMs ?? QUOTA_BACKOFF_MS[attempt - 1])
            : SERVER_BACKOFF_MS * 2 ** (attempt - 1),
        );
      }
    }

    // Unreachable: every iteration either returns or throws. Present so the
    // function's return type holds without a non-null assertion.
    throw new GeminiError(`Gemini ${path} exhausted all attempts`, 503);
  }

  private async postOnce<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(`${API_BASE}/models/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Header, never a query parameter — a key in a URL ends up in logs.
        'x-goog-api-key': this.options.apiKey,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new GeminiError(
        `Gemini ${path} failed with ${response.status}: ${truncate(detail, 500)}`,
        response.status,
        parseRetryAfter(response.headers.get('retry-after')),
      );
    }

    return (await response.json()) as T;
  }
}

/**
 * Scales a vector to unit length.
 *
 * Required, not cosmetic: `gemini-embedding-001` only returns normalised
 * vectors at its native 3072 dimensions. Google's docs are explicit that at any
 * other width — 768 included — "you must manually normalize" the result.
 *
 * Skipping this leaves vectors of varying magnitude in the index. pgvector's
 * `<=>` would still return numbers, so nothing visibly breaks; the ranking just
 * drifts toward whichever chunks happen to have the largest magnitude. That is
 * the worst class of bug in a RAG system, so it is handled once, here, on the
 * single path every embedding travels.
 */
export function normalize(values: number[]): number[] {
  const magnitude = Math.hypot(...values);

  // A zero vector has no direction to preserve; pass it through untouched
  // rather than dividing by zero and returning NaNs.
  if (magnitude === 0) return values;

  return values.map((value) => value / magnitude);
}

/**
 * Reads a `Retry-After` header, in seconds, into milliseconds.
 *
 * Returns undefined for a missing or non-numeric value so the caller falls back
 * to its own backoff. The HTTP-date form is not handled: Google sends the
 * seconds form, and guessing at a date would be worse than a known fallback.
 */
function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;

  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;

  // Cap it: a server asking for an hour should surface as a failure the operator
  // sees, not a CLI that appears to hang.
  return Math.min(seconds, 120) * 1000;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}
