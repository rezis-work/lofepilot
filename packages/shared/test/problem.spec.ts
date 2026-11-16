import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import {
  httpProblem,
  internalProblem,
  invalidJsonProblem,
  issuesFromZodError,
  problemDetailsSchema,
  problemType,
  validationProblem,
} from '../src/problem.js';
import { serviceNameSchema } from '../src/health.js';

const context = { traceId: 'req-1', instance: '/health' };

describe('problem details', () => {
  it('builds an HTTP problem with the status type and title', () => {
    expect(httpProblem({ ...context, status: 404, detail: 'Cannot GET /health' })).toEqual({
      type: problemType('not-found'),
      title: 'Not Found',
      status: 404,
      traceId: 'req-1',
      detail: 'Cannot GET /health',
      instance: '/health',
    });
  });

  it('drops a query string from the detail', () => {
    const problem = httpProblem({
      traceId: 'req-1',
      status: 404,
      detail: 'Cannot GET /missing?token=secret-marker',
      instance: '/missing',
    });
    expect(problem.detail).toBe('Cannot GET /missing');
    expect(JSON.stringify(problem)).not.toContain('secret-marker');
  });

  it('omits detail on an unknown failure', () => {
    const problem = internalProblem(context);
    expect(problem.status).toBe(500);
    expect(problem.title).toBe('Internal Server Error');
    expect(problem).not.toHaveProperty('detail');
    expect(problemDetailsSchema.parse(problem)).toEqual(problem);
  });

  it('uses a fixed invalid-json problem', () => {
    expect(invalidJsonProblem({ traceId: 'req-2' })).toMatchObject({
      type: problemType('invalid-json'),
      status: 400,
      detail: 'The request body is not valid JSON.',
    });
  });

  it('attaches validation issues and drops the rejected value', () => {
    const parsed = z
      .object({ password: z.string().min(12), service: serviceNameSchema })
      .safeParse({ password: 's3cret', service: 'nope' });
    expect(parsed.success).toBe(false);
    if (parsed.success) {
      return;
    }

    const errors = issuesFromZodError(parsed.error);
    const problem = validationProblem(context, errors);
    expect(problem.type).toBe(problemType('validation-error'));
    expect(problem.errors?.map((issue) => issue.path).sort()).toEqual(['password', 'service']);
    expect(JSON.stringify(problem)).not.toContain('s3cret');
    expect(JSON.stringify(problem)).not.toContain('nope');
  });
});
