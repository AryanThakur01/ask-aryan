import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { Response } from 'express';
import { ZodError } from 'zod';

/**
 * Turns a ZodError from the validation pipe into a 400.
 *
 * `@Catch(ZodError)` is load-bearing. Without it Nest treats this as a
 * catch-all filter, so every exception in the app — a 503 from a provider
 * failure included — comes back as `400 Bad Request` with an undefined
 * `message`. The real status never reaches the client.
 */
@Catch(ZodError)
export class ZodExceptionFilter implements ExceptionFilter {
  catch(exception: ZodError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const status = 400;

    response.status(status).json({
      statusCode: status,
      message: exception.issues,
      error: 'Bad Request',
    });
  }
}
