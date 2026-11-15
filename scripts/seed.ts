import { seedDatabase } from '@lifepilot/api/db';
import { reportAndExit } from './fail.js';

try {
  const demo = await seedDatabase();
  console.log(`seeded ${demo.email}`);
} catch (error) {
  reportAndExit(error);
}
