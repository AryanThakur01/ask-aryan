import { Injectable } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';
import { ConfigSchema } from './config.schema';

/**
 * Typed accessors over the validated config.
 *
 * Wrapping Nest's ConfigService means the rest of the app never names an
 * environment variable as a string, so a rename is a compile error instead of
 * an `undefined` at runtime.
 */
@Injectable()
export class ConfigService {
  constructor(
    private readonly nestConfigService: NestConfigService<ConfigSchema, true>,
  ) {}

  get port(): number {
    return this.nestConfigService.get('PORT', { infer: true });
  }

  get nodeEnv(): string {
    return this.nestConfigService.get('NODE_ENV', { infer: true });
  }

  get databaseUrl(): string {
    return this.nestConfigService.get('DATABASE_URL', { infer: true });
  }

  /** Undefined unless set; only `prisma migrate` needs it. */
  get directUrl(): string | undefined {
    return this.nestConfigService.get('DIRECT_URL', { infer: true });
  }

  get geminiApiKey(): string {
    return this.nestConfigService.get('GEMINI_API_KEY', { infer: true });
  }

  get geminiEmbeddingModel(): string {
    return this.nestConfigService.get('GEMINI_EMBEDDING_MODEL', {
      infer: true,
    });
  }

  get geminiChatModel(): string {
    return this.nestConfigService.get('GEMINI_CHAT_MODEL', { infer: true });
  }

  get embeddingDimensions(): number {
    return this.nestConfigService.get('EMBEDDING_DIMENSIONS', { infer: true });
  }

  get retrievalTopK(): number {
    return this.nestConfigService.get('RETRIEVAL_TOP_K', { infer: true });
  }

  get retrievalMinSimilarity(): number {
    return this.nestConfigService.get('RETRIEVAL_MIN_SIMILARITY', {
      infer: true,
    });
  }
}
