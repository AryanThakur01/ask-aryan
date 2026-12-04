import { Module } from '@nestjs/common';
import { ChatModule } from './chat/chat.module';
import { ConfigModule } from './common/config/config.module';
import { DbModule } from './db/db.module';
import { GeminiModule } from './gemini/gemini.module';
import { HealthModule } from './health/health.module';

@Module({
  // ConfigModule and DbModule are @Global: imported once here, injectable
  // everywhere.
  imports: [ConfigModule, DbModule, GeminiModule, HealthModule, ChatModule],
})
export class AppModule {}
