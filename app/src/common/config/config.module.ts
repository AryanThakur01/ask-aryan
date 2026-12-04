import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestjsConfigModule } from '@nestjs/config';
import { configSchema } from './config.schema';
import { ConfigService } from './config.service';

@Global()
@Module({
  imports: [
    NestjsConfigModule.forRoot({
      isGlobal: true,
      validate: (config) => {
        const parsed = configSchema.safeParse(config);
        if (!parsed.success)
          throw new Error(`Config validation error: ${parsed.error.message}`);

        // Returning parsed.data is what makes zod's coercion and defaults
        // visible to ConfigService — without it, every get() returns a string.
        return parsed.data;
      },
    }),
  ],
  providers: [ConfigService],
  exports: [ConfigService],
})
export class ConfigModule {}
