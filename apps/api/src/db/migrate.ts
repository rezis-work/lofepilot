import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findRepoRoot } from '@lifepilot/config';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { closeDatabase, createDatabase, requireDatabaseUrl } from './client.js';

export function migrationsFolder(): string {
  const root =
    findRepoRoot(process.cwd()) ?? findRepoRoot(dirname(fileURLToPath(import.meta.url)));
  if (!root) {
    throw new Error('Could not find drizzle/. Run migrate from the LifePilot repository.');
  }
  return join(root, 'drizzle');
}

export async function migrateDatabase(url: string = requireDatabaseUrl()): Promise<void> {
  const db = createDatabase(url);
  try {
    await migrate(db, { migrationsFolder: migrationsFolder() });
  } finally {
    await closeDatabase(db);
  }
}
