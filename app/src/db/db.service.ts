import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { ConfigService } from '../common/config/config.service';
import { ChunkStore } from './chunk.store';
import { createPrismaClient } from './prisma';

/**
 * Owns the PrismaClient for the Nest app and exposes the chunk store over it.
 *
 * The client is created in the constructor, which in Lambda means once per
 * container rather than once per request — a fresh connection per request would
 * add a TLS handshake to every answer's latency.
 */
@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  private readonly prisma: PrismaClient;

  readonly chunks: ChunkStore;

  constructor(configService: ConfigService) {
    this.prisma = createPrismaClient({
      connectionString: configService.databaseUrl,
    });
    this.chunks = new ChunkStore(this.prisma);
  }

  /** Cheap liveness probe for the health endpoint. */
  async ping(): Promise<boolean> {
    try {
      await this.chunks.ping();
      return true;
    } catch (error) {
      this.logger.error('Database ping failed', error);
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.prisma.$disconnect();
  }
}
