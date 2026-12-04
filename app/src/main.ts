import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { ConfigService } from './common/config/config.service';

/**
 * Local development entrypoint — a long-lived HTTP server.
 * Production runs `lambda.ts` instead.
 */
async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  configureApp(app);

  // Lets onModuleDestroy run on SIGTERM, so the Postgres pool closes cleanly
  // instead of leaving connections for Supabase to time out.
  app.enableShutdownHooks();

  const configService = app.get(ConfigService);
  await app.listen(configService.port);
}

void bootstrap();
