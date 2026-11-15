import { sql } from 'drizzle-orm';
import { timestamp, uuid } from 'drizzle-orm/pg-core';

/**
 * Columns every LifePilot table starts with.
 *
 * `id` defaults to PostgreSQL 18 `uuidv7()`. `newId()` emits the same RFC 9562
 * version in the application. Do not use `crypto.randomUUID()` here; that is version 4.
 *
 * `deleted_at` is the soft-delete marker. Recycle-bin behaviour arrives in B3.7.
 */
export const baseColumns = {
  id: uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
};
