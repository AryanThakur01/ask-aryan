import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { DbService } from '../db/db.service';

/**
 * `GET /api/v1/health` — is the service up and can it reach Postgres?
 *
 * Reports an unreachable database as 503 rather than throwing, so an uptime
 * check sees a degraded service instead of a stack trace, and a cold Lambda
 * can be warmed without asking a question.
 */
@Controller('health')
export class HealthController {
  constructor(private readonly dbService: DbService) {}

  @Get()
  async check(@Res() response: Response): Promise<void> {
    const database = await this.dbService.ping();

    response
      .status(database ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .json({
        status: database ? 'ok' : 'degraded',
        database: database ? 'up' : 'down',
        timestamp: new Date().toISOString(),
      });
  }
}
