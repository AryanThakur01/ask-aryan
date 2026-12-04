import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '../common/config/config.service';
import type { MatchedChunk } from '../db/chunk.store';
import { DbService } from '../db/db.service';
import { GeminiError } from '../gemini/gemini.client';
import { GeminiService } from '../gemini/gemini.service';
import type { AskResponse } from './dto/ask.dto';
import {
  buildSystemInstruction,
  REFUSAL,
  sourcesOf,
  UNAVAILABLE,
} from './prompt';

/**
 * Answers one question, or declines to.
 *
 * The whole flow is: embed the question, find the nearest chunks, and either
 * refuse or ask the model to answer from them. Nothing else. Keeping it in one
 * service means the decision to refuse lives in exactly one place.
 */
@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly dbService: DbService,
    private readonly geminiService: GeminiService,
  ) {}

  async ask(question: string): Promise<AskResponse> {
    const chunks = await this.retrieve(question);

    // Zero rows is the expected answer to an off-topic question, not an error.
    // Refusing here costs nothing and means the model is never even asked.
    if (chunks.length === 0) {
      this.logger.log(`Refused (no context): ${truncate(question)}`);
      return { answer: REFUSAL, sources: [] };
    }

    const answer = await this.generate(question, chunks);

    return {
      answer,
      // A refusal the model produced itself carries no sources either, or the
      // chips would claim the knowledge base backs an answer it did not give.
      sources: answer.trim() === REFUSAL ? [] : sourcesOf(chunks),
    };
  }

  /** Embeds the question and returns the chunks that clear the floor. */
  private async retrieve(question: string): Promise<MatchedChunk[]> {
    try {
      const embedding = await this.geminiService.embedQuery(question);

      return await this.dbService.chunks.match(
        embedding,
        this.configService.retrievalTopK,
        this.configService.retrievalMinSimilarity,
      );
    } catch (error) {
      throw this.unavailable('retrieval', error);
    }
  }

  /** Asks the model to answer from the retrieved context. */
  private async generate(
    question: string,
    chunks: MatchedChunk[],
  ): Promise<string> {
    try {
      return await this.geminiService.generateAnswer(
        buildSystemInstruction(chunks),
        question,
      );
    } catch (error) {
      throw this.unavailable('generation', error);
    }
  }

  /**
   * Collapses every provider failure into one 503 with a fixed message.
   *
   * A quota error, a bad key and a safety block are all the same thing to a
   * visitor: it is not working right now. The real cause is logged, never
   * returned — an error body that distinguishes "quota exhausted" from "invalid
   * API key" tells an attacker about the deployment for no benefit.
   */
  private unavailable(
    stage: string,
    error: unknown,
  ): ServiceUnavailableException {
    const detail =
      error instanceof GeminiError
        ? `${error.status} ${error.message}`
        : error instanceof Error
          ? error.message
          : String(error);

    this.logger.error(`Chat ${stage} failed: ${detail}`);

    // Returned rather than thrown here, so the call site does the throwing and
    // what gets thrown is plainly an Error.
    return new ServiceUnavailableException(UNAVAILABLE);
  }
}

function truncate(text: string): string {
  return text.length <= 120 ? text : `${text.slice(0, 120)}…`;
}
