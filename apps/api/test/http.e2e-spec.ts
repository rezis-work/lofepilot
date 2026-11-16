import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import {
  PROBLEM_CONTENT_TYPE,
  healthResponseSchema,
  problemDetailsSchema,
  problemType,
  type HealthResponse,
} from '@lifepilot/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ZodValidationPipe } from '../src/common/http/zod-validation.pipe.js';

@Controller('probe')
class ProbeController {
  @Post()
  create(@Body(new ZodValidationPipe(healthResponseSchema)) body: HealthResponse): HealthResponse {
    return body;
  }

  @Get('boom')
  boom(): never {
    throw new Error('database password=secret-marker');
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('HTTP errors and request ids', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, ProbeModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('echoes a caller request id and mints one when the header is unusable', async () => {
    const supplied = await request(app.getHttpServer())
      .get('/health')
      .set('X-Request-Id', 'client-123')
      .expect(200);
    expect(supplied.headers['x-request-id']).toBe('client-123');

    const minted = await request(app.getHttpServer())
      .get('/health')
      .set('X-Request-Id', 'bad id')
      .expect(200);
    expect(minted.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(minted.headers['x-request-id']).not.toBe('bad id');
  });

  it('returns problem+json for an unknown route without the query string', async () => {
    const response = await request(app.getHttpServer())
      .get('/missing?token=secret-marker')
      .expect(404);
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    const problem = problemDetailsSchema.parse(response.body);
    expect(problem).toMatchObject({
      type: problemType('not-found'),
      title: 'Not Found',
      status: 404,
      instance: '/missing',
    });
    expect(problem.traceId).toBe(response.headers['x-request-id']);
    expect(JSON.stringify(problem)).not.toContain('secret-marker');
  });

  it('returns validation problems from the shared schema', async () => {
    const response = await request(app.getHttpServer())
      .post('/probe')
      .set('X-Request-Id', 'probe-1')
      .send({ service: 'secret-marker' })
      .expect(400);
    expect(response.headers['content-type']).toContain(PROBLEM_CONTENT_TYPE.split(';')[0]);
    const problem = problemDetailsSchema.parse(response.body);
    expect(problem).toMatchObject({
      type: problemType('validation-error'),
      status: 400,
      traceId: 'probe-1',
      instance: '/probe',
    });
    expect(problem.errors?.length).toBeGreaterThan(0);
    expect(JSON.stringify(problem)).not.toContain('secret-marker');
  });

  it('hides unknown failures and invalid JSON bodies', async () => {
    const boom = await request(app.getHttpServer()).get('/probe/boom').expect(500);
    const problem = problemDetailsSchema.parse(boom.body);
    expect(problem.type).toBe(problemType('internal-error'));
    expect(JSON.stringify(problem)).not.toContain('secret-marker');

    const invalid = await request(app.getHttpServer())
      .post('/probe')
      .set('content-type', 'application/json')
      .send('secret-marker')
      .expect(400);
    const jsonProblem = problemDetailsSchema.parse(invalid.body);
    expect(jsonProblem.type).toBe(problemType('invalid-json'));
    expect(JSON.stringify(jsonProblem)).not.toContain('secret-marker');
  });
});
