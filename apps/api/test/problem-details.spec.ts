import { type ArgumentsHost, BadRequestException, NotFoundException } from '@nestjs/common';
import { context, trace } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  StackContextManager,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import {
  PROBLEM_CONTENT_TYPE,
  healthResponseSchema,
  problemDetailsSchema,
  problemType,
} from '@lifepilot/shared';
import { describe, expect, it } from 'vitest';
import { ProblemDetailsFilter } from '../src/common/http/problem-details.filter.js';
import { ZodValidationPipe } from '../src/common/http/zod-validation.pipe.js';

function capture(exception: unknown): {
  status: number;
  headers: Record<string, string>;
  body: unknown;
} {
  const state = {
    status: 0,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
  };
  const reply = {
    header(name: string, value: string) {
      state.headers[name.toLowerCase()] = value;
      return reply;
    },
    type(value: string) {
      state.headers['content-type'] = value;
      return reply;
    },
    status(code: number) {
      state.status = code;
      return reply;
    },
    send(body: unknown) {
      state.body = body;
      return reply;
    },
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ headers: { 'x-request-id': 'req-unit' }, url: '/probe?token=secret' }),
      getResponse: () => reply,
    }),
  } as ArgumentsHost;
  new ProblemDetailsFilter().catch(exception, host);
  return state;
}

describe('problem details filter', () => {
  it('maps an HttpException', () => {
    const response = capture(new BadRequestException('limit must be positive'));
    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toBe(PROBLEM_CONTENT_TYPE);
    expect(response.headers['x-request-id']).toBe('req-unit');
    const problem = problemDetailsSchema.parse(response.body);
    expect(problem).toEqual({
      type: problemType('bad-request'),
      title: 'Bad Request',
      status: 400,
      traceId: 'req-unit',
      detail: 'limit must be positive',
      instance: '/probe',
    });
    expect(JSON.stringify(problem)).not.toContain('secret');
  });

  it('maps a zod failure to field errors without the rejected value', () => {
    const parsed = healthResponseSchema.safeParse({ service: 'secret-marker' });
    expect(parsed.success).toBe(false);
    if (parsed.success) {
      return;
    }

    const response = capture(parsed.error);
    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toBe(PROBLEM_CONTENT_TYPE);
    const problem = problemDetailsSchema.parse(response.body);
    expect(problem).toMatchObject({
      type: problemType('validation-error'),
      title: 'Validation failed',
      status: 400,
      traceId: 'req-unit',
      instance: '/probe',
    });
    expect(problem.errors?.length).toBeGreaterThan(0);
    expect(JSON.stringify(problem)).not.toContain('secret-marker');
  });

  it('hides an unknown error', () => {
    const response = capture(new Error('database password=secret-marker'));
    expect(response.status).toBe(500);
    const problem = problemDetailsSchema.parse(response.body);
    expect(problem).toEqual({
      type: problemType('internal-error'),
      title: 'Internal Server Error',
      status: 500,
      traceId: 'req-unit',
      instance: '/probe',
    });
    expect(JSON.stringify(problem)).not.toContain('secret-marker');
  });

  it('uses the active span trace id and keeps the request id header', async () => {
    const manager = new StackContextManager().enable();
    const provider = new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter: new InMemorySpanExporter() })],
    });
    expect(context.setGlobalContextManager(manager)).toBe(true);
    expect(trace.setGlobalTracerProvider(provider)).toBe(true);
    try {
      trace.getTracer('problem-details').startActiveSpan('probe', (span) => {
        const response = capture(new NotFoundException('Cannot GET /missing'));
        const problem = problemDetailsSchema.parse(response.body);
        expect(problem.traceId).toBe(span.spanContext().traceId);
        expect(problem.traceId).not.toBe('req-unit');
        expect(response.headers['x-request-id']).toBe('req-unit');
        span.end();
      });
    } finally {
      await provider.shutdown();
      trace.disable();
      context.disable();
    }
  });

  it('maps a missing route', () => {
    const response = capture(new NotFoundException('Cannot GET /missing'));
    expect(response.status).toBe(404);
    const problem = problemDetailsSchema.parse(response.body);
    expect(problem).toMatchObject({
      type: problemType('not-found'),
      title: 'Not Found',
      status: 404,
      detail: 'Cannot GET /missing',
      traceId: 'req-unit',
    });
  });
});

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(healthResponseSchema);

  it('returns the parsed shared schema', () => {
    expect(pipe.transform({ status: 'ok', service: 'api', extra: true })).toEqual({
      status: 'ok',
      service: 'api',
    });
  });

  it('throws a validation exception that the filter understands', () => {
    expect(() => pipe.transform({})).toThrowError();
    try {
      pipe.transform({});
    } catch (error) {
      const problem = problemDetailsSchema.parse(capture(error).body);
      expect(problem.status).toBe(400);
      expect(problem.type).toBe(problemType('validation-error'));
      expect(problem.errors?.map((issue) => issue.path).sort()).toEqual(['service', 'status']);
    }
  });
});
