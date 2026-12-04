import { Module } from '@nestjs/common';
import { ConfigModule } from './common/config/config.module';
import { DbModule } from './db/db.module';
import { GeminiModule } from './gemini/gemini.module';
import { HealthModule } from './health/health.module';

@Module({
  // ConfigModule and DbModule are @Global: imported once here, injectable
  // everywhere. The chat module lands next to HealthModule on day 2.
  imports: [ConfigModule, DbModule, GeminiModule, HealthModule],
})
export class AppModule {}
