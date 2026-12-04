import { VersioningType, type INestApplication } from '@nestjs/common';
import { ZodExceptionFilter } from './common/filters/zod-exception-filter';

/**
 * Global setup shared by both entrypoints.
 *
 * Lives here rather than being written twice so local development and Lambda
 * cannot drift — a route that works on localhost and 404s in production,
 * because only one of them set the `api` prefix, is a very dull afternoon.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new ZodExceptionFilter());

  // The browser calls this API directly from the portfolio, and the portfolio
  // is also embedded from a couple of hosts (apex and www), so CORS stays open.
  // There is nothing to protect with an origin check: every endpoint is public,
  // unauthenticated and read-only, and an origin header is trivially forged.
  app.enableCors({
    origin: '*',
    methods: 'GET,HEAD,POST,OPTIONS',
    preflightContinue: false,
    optionsSuccessStatus: 204,
  });
}
