import { Global, Module } from '@nestjs/common';
import { DbService } from './db.service';

/**
 * Global so the single pool is shared by every module that needs the database,
 * rather than each importing DbModule and risking a second pool.
 */
@Global()
@Module({
  providers: [DbService],
  exports: [DbService],
})
export class DbModule {}
