import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { EnvValidationError, type ServiceEnv } from '@lifepilot/config';
import pg from 'pg';
import { loadApiEnv } from '../config/env.js';
import * as schema from './schema.js';

const { Pool } = pg;

export type Database = NodePgDatabase<typeof schema> & {
  $client: pg.Pool;
};

export function createDatabase(url: string): Database {
  const pool = new Pool({ connectionString: url });
  return drizzle(pool, { schema });
}

/**
 * DATABASE_URL is optional for process boot. Opening a client is not.
 * The caller passes an already loaded env, or this reads the process env.
 */
export function requireDatabaseUrl(env: Pick<ServiceEnv, 'DATABASE_URL'> = loadApiEnv()): string {
  if (!env.DATABASE_URL) {
    throw new EnvValidationError('api', [
      {
        path: 'DATABASE_URL',
        message:
          'required to open a database connection. Development uses the docker compose URL; staging and production take it from the platform secret store',
      },
    ]);
  }
  return env.DATABASE_URL;
}

export async function closeDatabase(db: Database): Promise<void> {
  await db.$client.end();
}
