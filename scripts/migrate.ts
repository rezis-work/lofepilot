import { migrateDatabase } from '@lifepilot/api/db';
import { reportAndExit } from './fail.js';

try {
  await migrateDatabase();
  console.log('migrations applied');
} catch (error) {
  reportAndExit(error);
}
