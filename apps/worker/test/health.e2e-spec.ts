import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { healthResponseSchema } from '@lifepilot/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';

describe('GET /health', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 200 and the worker health payload', async () => {
    const response = await request(app.getHttpServer()).get('/health').expect(200);

    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(healthResponseSchema.parse(response.body)).toEqual({
      status: 'ok',
      service: 'worker',
    });
  });

  it('aliases liveness to the same payload', async () => {
    const response = await request(app.getHttpServer()).get('/health/live').expect(200);
    expect(healthResponseSchema.parse(response.body)).toEqual({
      status: 'ok',
      service: 'worker',
    });
  });
});
