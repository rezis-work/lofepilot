import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mergeLocalEnv } from '../src/env.js';

const roots: string[] = [];

function repo(): { root: string; appDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'lifepilot-env-'));
  roots.push(root);
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages: []\n');
  const appDir = join(root, 'apps', 'api');
  mkdirSync(appDir, { recursive: true });
  return { root, appDir };
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('mergeLocalEnv', () => {
  it('reads the repo-root .env when cwd is an app directory', () => {
    const { root, appDir } = repo();
    writeFileSync(
      join(root, '.env'),
      'DATABASE_URL=postgres://localhost/lifepilot\n# comment\nPORT=\n',
    );
    const merged = mergeLocalEnv({}, appDir);
    expect(merged['DATABASE_URL']).toBe('postgres://localhost/lifepilot');
    expect(merged['PORT']).toBe('');
  });

  it('lets the process environment win over the file', () => {
    const { appDir, root } = repo();
    writeFileSync(join(root, '.env'), 'HOST=from-file\nONLY_FILE=1\n');
    const merged = mergeLocalEnv({ HOST: 'from-process' }, appDir);
    expect(merged['HOST']).toBe('from-process');
    expect(merged['ONLY_FILE']).toBe('1');
  });

  it('does not read .env for test, staging, or production', () => {
    const { appDir, root } = repo();
    writeFileSync(
      join(root, '.env'),
      `DATABASE_URL=postgres://localhost/from-file\nTOKEN=file-secret\n`,
    );
    for (const nodeEnv of ['test', 'staging', 'production']) {
      const merged = mergeLocalEnv({ NODE_ENV: nodeEnv }, appDir);
      expect(merged['DATABASE_URL']).toBeUndefined();
      expect(merged['TOKEN']).toBeUndefined();
    }
  });
});
