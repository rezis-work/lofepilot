import { describe, expect, it } from 'vitest';
import { parseWorkerEnv, workerEnvSchema } from '../src/config/env.js';

describe('worker env schema', () => {
  it('defaults PORT to 3001', () => {
    expect(parseWorkerEnv({ NODE_ENV: 'test' }).PORT).toBe(3001);
    expect(workerEnvSchema.safeParse({ NODE_ENV: 'test' }).success).toBe(true);
  });
});
