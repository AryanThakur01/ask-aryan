import { Injectable } from '@nestjs/common';
import { ConfigService } from '../common/config/config.service';
import { EmbeddingTask, GeminiClient } from './gemini.client';

/**
 * Nest-facing wrapper over {@link GeminiClient}.
 *
 * Holds the only configured client in the app, so no caller has to remember
 * which task type a query embedding needs — {@link embedQuery} is the only way
 * to get one.
 */
@Injectable()
export class GeminiService {
  private readonly client: GeminiClient;

  constructor(private readonly configService: ConfigService) {
    this.client = new GeminiClient({
      apiKey: configService.geminiApiKey,
      embeddingModel: configService.geminiEmbeddingModel,
      dimensions: configService.embeddingDimensions,
    });
  }

  /**
   * Embeds a user's question for retrieval.
   *
   * `RETRIEVAL_QUERY` is not interchangeable with the `RETRIEVAL_DOCUMENT` used
   * at ingest: the pair is what the model is tuned for, and swapping either
   * side degrades matching without raising an error.
   */
  embedQuery(question: string): Promise<number[]> {
    return this.client.embedOne(question, EmbeddingTask.Query);
  }

  /**
   * Generates an answer from a system instruction and the visitor's question.
   *
   * The configured chat model is supplied here so no caller has to know which
   * of the two models does which job.
   */
  generateAnswer(systemInstruction: string, question: string): Promise<string> {
    return this.client.generateAnswer({
      model: this.configService.geminiChatModel,
      systemInstruction,
      question,
    });
  }
}
