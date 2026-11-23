import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EnvValidationError } from '@lifepilot/config';
import { describe, expect, it } from 'vitest';
import { isUuidV7, migrationsFolder, newId, requireDatabaseUrl } from '../src/db/index.js';

describe('database helpers', () => {
  it('generates a UUIDv7', () => {
    const id = newId();
    expect(isUuidV7(id)).toBe(true);
    expect(newId()).not.toBe(id);
  });

  it('requires DATABASE_URL before opening a connection', () => {
    const previous = process.env['DATABASE_URL'];
    delete process.env['DATABASE_URL'];
    try {
      expect(() => requireDatabaseUrl()).toThrow(EnvValidationError);
      try {
        requireDatabaseUrl();
      } catch (error) {
        expect(error).toBeInstanceOf(EnvValidationError);
        expect((error as EnvValidationError).message).toContain('DATABASE_URL');
        expect((error as EnvValidationError).message).not.toContain('postgres://');
      }
    } finally {
      if (previous === undefined) {
        delete process.env['DATABASE_URL'];
      } else {
        process.env['DATABASE_URL'] = previous;
      }
    }
  });

  it('uses DRIZZLE_MIGRATIONS_DIR when that directory exists', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lifepilot-drizzle-'));
    const previous = process.env['DRIZZLE_MIGRATIONS_DIR'];
    process.env['DRIZZLE_MIGRATIONS_DIR'] = dir;
    try {
      expect(migrationsFolder()).toBe(dir);
    } finally {
      if (previous === undefined) {
        delete process.env['DRIZZLE_MIGRATIONS_DIR'];
      } else {
        process.env['DRIZZLE_MIGRATIONS_DIR'] = previous;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
