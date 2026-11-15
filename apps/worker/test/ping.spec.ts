import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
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
        .send({ probe: 'b1.3' })
        .expect(503);
      expect(JSON.stringify(response.body)).toContain('QSTASH_CURRENT_SIGNING_KEY');
      expect(JSON.stringify(response.body)).not.toContain('b1.3');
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
      expect(JSON.stringify(missing.body)).toContain('missing Upstash-Signature');

      const invalid = await request(app.getHttpServer())
        .post('/jobs/ping')
        .set('Upstash-Signature', 'not-a-real-signature')
        .send({})
        .expect(401);
      expect(JSON.stringify(invalid.body)).toContain('invalid Upstash-Signature');
      expect(JSON.stringify(invalid.body)).not.toContain('not-a-real-signature');
    } finally {
      await app.close();
    }
  });
});
