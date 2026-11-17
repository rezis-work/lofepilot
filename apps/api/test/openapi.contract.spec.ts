import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { problemDetailsSchema } from '@lifepilot/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { buildOpenApiDocument, mountOpenApi } from '../src/openapi.js';

const execFileAsync = promisify(execFile);

function repoRoot(start: string): string {
  let current = start;
  for (;;) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      throw new Error('repo root not found');
    }
    current = parent;
  }
}

describe('OpenAPI contract', () => {
  const previousDatabaseUrl = process.env['DATABASE_URL'];
  let app: NestFastifyApplication;

  beforeAll(async () => {
    delete process.env['DATABASE_URL'];
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    await mountOpenApi(app);
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousDatabaseUrl === undefined) {
      delete process.env['DATABASE_URL'];
    } else {
      process.env['DATABASE_URL'] = previousDatabaseUrl;
    }
  });

  it('builds a public spec that Spectral accepts', async () => {
    const document = buildOpenApiDocument(app);
    expect(document.openapi).toBe('3.1.0');
    expect(Object.keys(document.paths ?? {}).sort()).toEqual([
      '/health',
      '/health/live',
      '/health/ready',
    ]);
    expect(document.paths?.['/jobs/ping']).toBeUndefined();
    expect(document.components?.schemas).not.toHaveProperty('User');
    expect(document.components?.schemas).not.toHaveProperty('Users');

    const problemResponse = document.components?.responses?.['Problem'];
    const example = (
      problemResponse && 'content' in problemResponse
        ? problemResponse.content?.['application/problem+json']?.example
        : undefined
    ) as unknown;
    expect(problemDetailsSchema.parse(example)).toMatchObject({ status: 404 });

    const health = document.paths?.['/health']?.get;
    expect(health?.operationId).toBe('getHealth');
    expect(document.paths?.['/health/live']?.get?.operationId).toBe('getLiveness');
    expect(document.paths?.['/health/ready']?.get?.operationId).toBe('getReadiness');
    expect(health?.responses?.['200']).toBeDefined();
    expect(health?.responses?.default).toEqual({ $ref: '#/components/responses/Problem' });

    const directory = await mkdtemp(join(tmpdir(), 'lifepilot-openapi-'));
    const specPath = join(directory, 'openapi.json');
    await writeFile(specPath, `${JSON.stringify(document, null, 2)}\n`);
    const root = repoRoot(dirname(fileURLToPath(import.meta.url)));
    const { stdout } = await execFileAsync(
      'pnpm',
      [
        'exec',
        'spectral',
        'lint',
        specPath,
        '--ruleset',
        join(root, '.spectral.yaml'),
        '--fail-severity',
        'error',
      ],
      { cwd: join(root, 'apps/api'), encoding: 'utf8' },
    );
    expect(stdout).toContain("No results with a severity of 'error' found!");
  });

  it('serves the UI and the document', async () => {
    const docs = await request(app.getHttpServer()).get('/docs').expect(200);
    expect(docs.headers['content-type']).toMatch(/html/);

    const spec = await request(app.getHttpServer()).get('/openapi.json').expect(200);
    const body = spec.body as {
      openapi?: string;
      paths?: Record<string, unknown>;
    };
    expect(body).toMatchObject({
      openapi: '3.1.0',
      paths: {
        '/health': { get: { operationId: 'getHealth' } },
        '/health/live': { get: { operationId: 'getLiveness' } },
        '/health/ready': { get: { operationId: 'getReadiness' } },
      },
    });
    expect(body.paths?.['/jobs/ping']).toBeUndefined();
  });
});
