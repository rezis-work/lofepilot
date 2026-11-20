import { createServer, type Server } from 'node:http';
import { type NestFastifyApplication } from '@nestjs/platform-fastify';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { InMemorySpanExporter, type ReadableSpan } from '@opentelemetry/sdk-trace';
import {
  PROBLEM_CONTENT_TYPE,
  healthResponseSchema,
  problemDetailsSchema,
} from '@lifepilot/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { captureRequestLogs } from '../src/observability/logger.js';
import { shutdownTelemetry, startTelemetry } from '../src/observability/sdk.js';

const REDIS_TOKEN = 'test-redis-token';

describe('GET /health/ready', () => {
  const exporter = new InMemorySpanExporter();
  let container: StartedPostgreSqlContainer | undefined;
  let databaseUrl = '';
  let redis: Server;
  let redisOrigin = '';
  let logs: ReturnType<typeof captureRequestLogs>;
  let app: Awaited<ReturnType<typeof boot>>;

  beforeAll(async () => {
    startTelemetry({ defaultServiceName: 'lifepilot-api', traceExporter: exporter });
    logs = captureRequestLogs();
    const serviceUrl =
      process.env['GITHUB_ACTIONS'] === 'true' ? process.env['DATABASE_URL'] : undefined;
    if (serviceUrl) {
      databaseUrl = serviceUrl;
    } else {
      container = await new PostgreSqlContainer('postgres:18-alpine')
        .withDatabase('lifepilot')
        .withUsername('lifepilot')
        .withPassword('lifepilot')
        .start();
      databaseUrl = container.getConnectionUri();
    }
    redis = createServer((req, res) => {
      if (req.url?.startsWith('/ping') && req.headers.authorization === `Bearer ${REDIS_TOKEN}`) {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ result: 'PONG' }));
        return;
      }
      res.statusCode = 401;
      res.end('no');
    });
    await new Promise<void>((resolve) => {
      redis.listen(0, '127.0.0.1', resolve);
    });
    const address = redis.address();
    if (address === null || typeof address === 'string') {
      throw new Error('redis test server did not bind');
    }
    redisOrigin = `http://127.0.0.1:${String(address.port)}`;
    process.env['DATABASE_URL'] = databaseUrl;
    process.env['UPSTASH_REDIS_REST_URL'] = redisOrigin;
    process.env['UPSTASH_REDIS_REST_TOKEN'] = REDIS_TOKEN;
    app = await boot();
  }, 180_000);

  afterAll(async () => {
    delete process.env['DATABASE_URL'];
    delete process.env['UPSTASH_REDIS_REST_URL'];
    delete process.env['UPSTASH_REDIS_REST_TOKEN'];
    await app?.close();
    logs.stop();
    await shutdownTelemetry();
    await new Promise<void>((resolve, reject) => {
      redis.close((error) => (error ? reject(error) : resolve()));
    });
    await container?.stop();
  });

  it('returns 200, one log line, and postgres plus Upstash spans', async () => {
    process.env['DATABASE_URL'] = databaseUrl;
    process.env['UPSTASH_REDIS_REST_URL'] = redisOrigin;
    process.env['UPSTASH_REDIS_REST_TOKEN'] = REDIS_TOKEN;
    exporter.reset();
    const before = logs.lines().length;
    const response = await request(app.getHttpServer()).get('/health/ready').expect(200);
    expect(healthResponseSchema.parse(response.body)).toEqual({ status: 'ok', service: 'api' });

    const written = logs.lines().slice(before);
    expect(written).toHaveLength(1);
    const line = JSON.parse(written[0] ?? '{}') as {
      msg?: string;
      requestId?: string;
      traceId?: string;
      path?: string;
      statusCode?: number;
    };
    expect(line).toMatchObject({ msg: 'request', path: '/health/ready', statusCode: 200 });
    expect(line.requestId).toBe(response.headers['x-request-id']);
    expect(line.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(written[0]).not.toContain(REDIS_TOKEN);
    expect(written[0]).not.toContain('lifepilot');

    const spans = exporter
      .getFinishedSpans()
      .filter((span) => span.spanContext().traceId === line.traceId);
    expect(spans.some((span) => isPostgresSpan(span))).toBe(true);
    expect(spans.some((span) => isUpstashSpan(span, redisOrigin))).toBe(true);
  }, 30_000);

  it('fails when Postgres is down and keeps /health up', async () => {
    process.env['DATABASE_URL'] = 'postgres://lifepilot:lifepilot@127.0.0.1:1/lifepilot';
    process.env['UPSTASH_REDIS_REST_URL'] = redisOrigin;
    process.env['UPSTASH_REDIS_REST_TOKEN'] = REDIS_TOKEN;
    await request(app.getHttpServer()).get('/health').expect(200);
    const response = await request(app.getHttpServer()).get('/health/ready').expect(503);
    expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE);
    const problem = problemDetailsSchema.parse(response.body);
    expect(problem.detail).toBe('postgres is not ready');
    const body = JSON.stringify(problem);
    expect(body).not.toContain('postgres://');
    expect(body).not.toContain('127.0.0.1');
  }, 20_000);

  it('fails when Redis is down', async () => {
    process.env['DATABASE_URL'] = databaseUrl;
    process.env['UPSTASH_REDIS_REST_URL'] = 'http://127.0.0.1:1';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = REDIS_TOKEN;
    const response = await request(app.getHttpServer()).get('/health/ready').expect(503);
    expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE);
    const problem = problemDetailsSchema.parse(response.body);
    expect(problem.detail).toBe('redis is not ready');
    expect(JSON.stringify(problem)).not.toContain(REDIS_TOKEN);
  }, 20_000);
});

async function boot(): Promise<NestFastifyApplication> {
  const { Test } = await import('@nestjs/testing');
  const { FastifyAdapter } = await import('@nestjs/platform-fastify');
  const { AppModule } = await import('../src/app.module.js');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

function isPostgresSpan(span: ReadableSpan): boolean {
  return (
    span.instrumentationScope.name.includes('instrumentation-pg') || span.name.startsWith('pg')
  );
}

function isUpstashSpan(span: ReadableSpan, origin: string): boolean {
  const host = new URL(origin).host;
  const text = JSON.stringify({ name: span.name, attributes: span.attributes });
  return (
    (span.instrumentationScope.name.includes('undici') ||
      span.instrumentationScope.name.includes('instrumentation-http')) &&
    text.includes(host)
  );
}
