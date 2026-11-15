import { closeDatabase, createDatabase, requireDatabaseUrl, type Database } from './client.js';
import { newId } from './ids.js';
import { users } from './schema.js';

export const DEMO_USER = {
  email: 'demo@lifepilot.local',
  name: 'Demo User',
  status: 'active',
} as const;

export async function seedDemoUser(db: Database): Promise<void> {
  await db
    .insert(users)
    .values({
      id: newId(),
      email: DEMO_USER.email,
      name: DEMO_USER.name,
      status: DEMO_USER.status,
    })
    .onConflictDoNothing({ target: users.email });
}

export async function seedDatabase(url: string = requireDatabaseUrl()): Promise<typeof DEMO_USER> {
  const db = createDatabase(url);
  try {
    await seedDemoUser(db);
    return DEMO_USER;
  } finally {
    await closeDatabase(db);
  }
}
