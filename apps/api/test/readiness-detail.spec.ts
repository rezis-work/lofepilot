import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { readinessFailureDetail } from '../src/observability/readiness.js';

describe('readiness failure detail', () => {
  it('names the failed dependency and drops the connection string', () => {
    const error = new ServiceUnavailableException({
      status: 'error',
      error: {
        postgres: {
          status: 'down',
          message: 'connect ECONNREFUSED postgres://lifepilot:s3cret@127.0.0.1:1/lifepilot',
        },
      },
    });
    expect(readinessFailureDetail(error)).toBe('postgres is not ready');
    expect(readinessFailureDetail(error)).not.toContain('s3cret');
    expect(readinessFailureDetail(error)).not.toContain('postgres://');
  });

  it('names redis without the token', () => {
    const error = new ServiceUnavailableException({
      error: { redis: { status: 'down', message: 'Bearer test-redis-token' } },
    });
    expect(readinessFailureDetail(error)).toBe('redis is not ready');
    expect(readinessFailureDetail(error)).not.toContain('test-redis-token');
  });
});
