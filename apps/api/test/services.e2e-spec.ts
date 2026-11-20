import { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';

const onActions = process.env['GITHUB_ACTIONS'] === 'true';

/**
 * The readiness probe still talks to an in-process Upstash REST stub so its
 * span assertion stays stable. This file is the proof that the Redis service
 * container on the GitHub Actions runner answers a protocol PING.
 */
describe.skipIf(!onActions)('GitHub Actions Redis service', () => {
  it('answers PING', async () => {
    const client = new Redis(process.env['UPSTASH_REDIS_URL'] ?? 'redis://127.0.0.1:6379', {
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      enableOfflineQueue: false,
    });
    client.on('error', () => {
      // ping() below reports a refused connection.
    });
    try {
      await client.connect();
      expect(await client.ping()).toBe('PONG');
    } finally {
      client.disconnect();
    }
  });
});
