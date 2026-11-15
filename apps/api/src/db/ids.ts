import { v7 as uuidv7 } from 'uuid';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * RFC 9562 UUIDv7, the same version PostgreSQL 18 generates with `uuidv7()`.
 * Use this when the application needs an id before insert. Otherwise omit `id`
 * and let the column default run in the database.
 */
export function newId(): string {
  return uuidv7();
}

export function isUuidV7(value: string): boolean {
  return UUID_V7.test(value);
}
