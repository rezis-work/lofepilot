import { HttpException, Injectable } from '@nestjs/common';
import { HealthIndicatorService, type HealthIndicatorResult } from '@nestjs/terminus';
import { Redis } from 'ioredis';
import pg from 'pg';

const NOT_READY = {
  postgres: 'postgres is not ready',
  redis: 'redis is not ready',
} as const;

/**
 * Dependency checks run on the readiness request and read the process
 * environment at that moment. They do not open the shared Drizzle pool.
 * AppModule does not import DatabaseModule, so OpenAPI export and dev boot
 * still work without DATABASE_URL. A missing URL, a failed `select 1`, a
 * missing Redis target, or a failed ping fails this probe.
 */
@Injectable()
export class ReadinessService {
  constructor(private readonly indicators: HealthIndicatorService) {}

  async postgres(): Promise<HealthIndicatorResult> {
    const indicator = this.indicators.check('postgres');
    try {
      await pingPostgres(process.env['DATABASE_URL']);
      return indicator.up();
    } catch {
      return indicator.down();
    }
  }

  async redis(): Promise<HealthIndicatorResult> {
    const indicator = this.indicators.check('redis');
    try {
      await pingRedis({
        restUrl: process.env['UPSTASH_REDIS_REST_URL'],
        restToken: process.env['UPSTASH_REDIS_REST_TOKEN'],
        redisUrl: process.env['UPSTASH_REDIS_URL'],
      });
      return indicator.up();
    } catch {
      return indicator.down();
    }
  }
}

export async function pingPostgres(url: string | undefined): Promise<void> {
  if (!url) {
    throw new Error(NOT_READY.postgres);
  }
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 1000 });
  try {
    await client.connect();
    await client.query('select 1');
  } catch {
    throw new Error(NOT_READY.postgres);
  } finally {
    await client.end().catch(() => undefined);
  }
}

export async function pingRedis(target: {
  restUrl?: string;
  restToken?: string;
  redisUrl?: string;
}): Promise<void> {
  try {
    if (target.restUrl && target.restToken) {
      await pingRedisRest(target.restUrl, target.restToken);
      return;
    }
    if (target.redisUrl) {
      await pingLocalRedis(target.redisUrl);
      return;
    }
  } catch {
    throw new Error(NOT_READY.redis);
  }
  throw new Error(NOT_READY.redis);
}

export function readinessFailureDetail(error: unknown): string {
  const response = error instanceof HttpException ? error.getResponse() : undefined;
  const failed =
    typeof response === 'object' && response !== null && 'error' in response
      ? response.error
      : response;
  let serialized: string;
  try {
    serialized = JSON.stringify(failed ?? {});
  } catch {
    serialized = '';
  }
  const postgres = serialized.includes('"postgres"');
  const redis = serialized.includes('"redis"');
  if (postgres && redis) {
    return 'postgres and redis are not ready';
  }
  if (postgres) {
    return NOT_READY.postgres;
  }
  if (redis) {
    return NOT_READY.redis;
  }
  return 'postgres and redis are not ready';
}

async function pingRedisRest(restUrl: string, restToken: string): Promise<void> {
  const response = await fetch(new URL('/ping', restUrl), {
    method: 'GET',
    headers: { authorization: `Bearer ${restToken}` },
    redirect: 'manual',
    signal: AbortSignal.timeout(1000),
  });
  if (!response.ok) {
    throw new Error(NOT_READY.redis);
  }
  const payload: unknown = await response.json();
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('result' in payload) ||
    payload.result !== 'PONG'
  ) {
    throw new Error(NOT_READY.redis);
  }
}

async function pingLocalRedis(url: string): Promise<void> {
  const client = new Redis(url, {
    connectTimeout: 1000,
    commandTimeout: 1000,
    maxRetriesPerRequest: 1,
    lazyConnect: true,
    enableOfflineQueue: false,
    retryStrategy: () => null,
  });
  client.on('error', () => undefined);
  try {
    await client.connect();
    const result = await client.ping();
    if (result !== 'PONG') {
      throw new Error(NOT_READY.redis);
    }
  } finally {
    client.disconnect();
  }
}
