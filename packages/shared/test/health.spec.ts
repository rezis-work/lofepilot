import { describe, expect, it } from 'vitest';
import { healthResponse, healthResponseSchema } from '../src/health.js';

describe('healthResponse', () => {
  it('builds an ok payload for each service', () => {
    expect(healthResponse('api')).toEqual({ status: 'ok', service: 'api' });
    expect(healthResponse('worker')).toEqual({ status: 'ok', service: 'worker' });
  });

  it('rejects an unknown service', () => {
    const parsed = healthResponseSchema.safeParse({ status: 'ok', service: 'admin' });
    expect(parsed.success).toBe(false);
  });
});
