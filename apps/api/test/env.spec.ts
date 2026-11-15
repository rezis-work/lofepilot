import { describe, expect, it } from 'vitest';
import { apiEnvSchema, parseApiEnv } from '../src/config/env.js';

describe('api env schema', () => {
  it('defaults PORT to 3000', () => {
    expect(parseApiEnv({ NODE_ENV: 'test' }).PORT).toBe(3000);
    expect(apiEnvSchema.safeParse({ NODE_ENV: 'test' }).success).toBe(true);
  });
});
