import { Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { closeDatabase, createDatabase, requireDatabaseUrl, type Database } from './client.js';

/**
 * Drizzle connection for later modules.
 *
 * AppModule does not import this. HTTP boot and OpenAPI export stay up without
 * Postgres. Readiness pings with a short-lived client on /health/ready and does
 * not use this module, so a missing DATABASE_URL fails the probe instead of boot.
 * Constructing the provider throws EnvValidationError when DATABASE_URL is unset.
 */
@Injectable()
export class DatabaseConnection implements OnModuleDestroy {
  readonly db: Database;

  constructor(config: ConfigService) {
    this.db = createDatabase(
      requireDatabaseUrl({ DATABASE_URL: config.get<string>('DATABASE_URL') }),
    );
  }

  async onModuleDestroy(): Promise<void> {
    await closeDatabase(this.db);
  }
}

@Module({
  providers: [DatabaseConnection],
  exports: [DatabaseConnection],
})
export class DatabaseModule {}
