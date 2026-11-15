import { pgTable, text } from 'drizzle-orm/pg-core';
import { baseColumns } from './base-columns.js';

/**
 * Minimal user row so migrations and the seed have a table.
 * B2.1 adds identities, phone, sessions, and preferences.
 */
export const users = pgTable('users', {
  ...baseColumns,
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  status: text('status').notNull().default('active'),
});
