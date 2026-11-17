import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { problemDetailsSchema, problemType } from '@lifepilot/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { installRawBodyParser } from '../src/jobs/raw-body-parser.js';
import { QSTASH_LOCAL_DEV } from '../src/jobs/qstash-local.js';

const SIGNING_KEYS = ['QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY'] as const;

describe('POST /jobs/ping', () => {
  const previous: Partial<Record<(typeof SIGNING_KEYS)[number], string | undefined>> = {};

  beforeAll(() => {
    for (const key of SIGNING_KEYS) {
      previous[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterAll(() => {
    for (const key of SIGNING_KEYS) {
      const value = previous[key];
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  async function boot(): Promise<NestFastifyApplication> {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    installRawBodyParser(app);
    await app.getHttpAdapter().getInstance().ready();
    return app;
  }

  it('refuses to verify when the signing keys are unset', async () => {
    const app = await boot();
    try {
      const response = await request(app.getHttpServer())
        .post('/jobs/ping')
        .set('X-Request-Id', 'ping-503')
        .send({ probe: 'b1.3' })
        .expect(503);
      expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
      const problem = problemDetailsSchema.parse(response.body);
      expect(problem).toMatchObject({
        type: problemType('service-unavailable'),
        status: 503,
        traceId: 'ping-503',
        instance: '/jobs/ping',
      });
      expect(problem.detail).toContain('QSTASH_CURRENT_SIGNING_KEY');
      expect(JSON.stringify(problem)).not.toContain('b1.3');
    } finally {
      await app.close();
    }
  });

  it('rejects a missing or invalid signature without echoing it', async () => {
    process.env['QSTASH_CURRENT_SIGNING_KEY'] = QSTASH_LOCAL_DEV.currentSigningKey;
    process.env['QSTASH_NEXT_SIGNING_KEY'] = QSTASH_LOCAL_DEV.nextSigningKey;
    const app = await boot();
    try {
      const missing = await request(app.getHttpServer()).post('/jobs/ping').send({}).expect(401);
      const missingProblem = problemDetailsSchema.parse(missing.body);
      expect(missingProblem).toMatchObject({
        type: problemType('unauthorized'),
        status: 401,
      });
      expect(missingProblem.detail).toContain('missing Upstash-Signature');
      expect(missing.headers['x-request-id']).toBe(missingProblem.traceId);

      const invalid = await request(app.getHttpServer())
        .post('/jobs/ping')
        .set('Upstash-Signature', 'not-a-real-signature')
        .send({})
        .expect(401);
      const invalidProblem = problemDetailsSchema.parse(invalid.body);
      expect(invalidProblem.detail).toContain('invalid Upstash-Signature');
      expect(JSON.stringify(invalidProblem)).not.toContain('not-a-real-signature');
    } finally {
      await app.close();
    }
  });

  it('does not echo an invalid JSON body', async () => {
    process.env['QSTASH_CURRENT_SIGNING_KEY'] = QSTASH_LOCAL_DEV.currentSigningKey;
    process.env['QSTASH_NEXT_SIGNING_KEY'] = QSTASH_LOCAL_DEV.nextSigningKey;
    const app = await boot();
    try {
      const response = await request(app.getHttpServer())
        .post('/jobs/ping')
        .set('content-type', 'application/json')
        .set('Upstash-Signature', 'not-a-real-signature')
        .send('secret-marker')
        .expect(400);
      const problem = problemDetailsSchema.parse(response.body);
      expect(problem.type).toBe(problemType('invalid-json'));
      expect(JSON.stringify(problem)).not.toContain('secret-marker');
      expect(JSON.stringify(problem)).not.toContain('not-a-real-signature');
    } finally {
      await app.close();
    }
  });
});
