import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { healthResponseSchema, problemDetailsSchema, problemType } from '@lifepilot/shared';
import { z } from 'zod';
import { AppModule } from './app.module.js';

const REQUEST_ID_DESCRIPTION =
  'Opaque correlation id. The server generates one when the header is missing or not a single token, and echoes it on the response. Problem documents copy it to traceId until tracing is enabled.';

/**
 * Build the public API document from the Nest modules already registered.
 * DatabaseModule is not one of them, so this does not open Postgres and does
 * not need DATABASE_URL. Worker routes, including POST /jobs/ping, are a
 * separate process and stay out of this file.
 */
export function buildOpenApiDocument(app: NestFastifyApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion('3.1.0')
    .setTitle('LifePilot API')
    .setDescription(
      [
        'Public HTTP API for LifePilot.',
        'Resource routes will live under `/v1`.',
        'Errors use RFC 9457 `application/problem+json` and always include `type`, `title`, `status`, and `traceId`.',
        '`detail` and `instance` are included when they add information. Validation problems also include `errors`.',
        'Send `X-Request-Id` to correlate a call. The same value is returned on the response and, until tracing lands, as `traceId`.',
      ].join(' '),
    )
    .setVersion('0.0.0')
    .addServer('/', 'API origin. Local development listens on http://localhost:3000.')
    .addTag('health', 'Process liveness. This is not a readiness check.')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  return withProblemContract(document);
}

export async function mountOpenApi(app: NestFastifyApplication): Promise<OpenAPIObject> {
  const document = buildOpenApiDocument(app);
  await Promise.resolve(
    SwaggerModule.setup('docs', app, document, {
      jsonDocumentUrl: 'openapi.json',
    }),
  );
  return document;
}

function withProblemContract(document: OpenAPIObject): OpenAPIObject {
  const schemas = {
    ...(document.components?.schemas ?? {}),
    HealthResponse: jsonSchema(healthResponseSchema),
    ProblemDetails: jsonSchema(problemDetailsSchema),
    RequestId: {
      type: 'string',
      minLength: 1,
      maxLength: 128,
      pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$',
      description: 'Opaque correlation id.',
    },
  };

  document.openapi = '3.1.0';
  document.info.contact = {
    name: 'LifePilot',
    url: 'https://github.com/rezis-work/lofepilot',
  };
  document.components = {
    ...document.components,
    schemas,
    parameters: {
      ...(document.components?.parameters ?? {}),
      RequestId: {
        name: 'X-Request-Id',
        in: 'header',
        required: false,
        description: REQUEST_ID_DESCRIPTION,
        schema: { $ref: '#/components/schemas/RequestId' },
      },
    },
    headers: {
      ...(document.components?.headers ?? {}),
      RequestId: {
        description: REQUEST_ID_DESCRIPTION,
        schema: { $ref: '#/components/schemas/RequestId' },
      },
    },
    responses: {
      ...(document.components?.responses ?? {}),
      Problem: {
        description: 'The request failed. The body is an RFC 9457 problem document.',
        headers: {
          'X-Request-Id': { $ref: '#/components/headers/RequestId' },
        },
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/ProblemDetails' },
            example: {
              type: problemType('not-found'),
              title: 'Not Found',
              status: 404,
              traceId: '11111111-1111-4111-8111-111111111111',
              detail: 'Cannot GET /missing',
              instance: '/missing',
            },
          },
        },
      },
    },
  };

  for (const [path, pathItem] of Object.entries(document.paths ?? {})) {
    if (!pathItem) {
      continue;
    }
    for (const method of ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'] as const) {
      const operation = pathItem[method];
      if (!operation) {
        continue;
      }
      operation.parameters = [
        ...(operation.parameters ?? []).filter((parameter) => !isRequestIdParameter(parameter)),
        { $ref: '#/components/parameters/RequestId' },
      ];
      operation.responses = operation.responses ?? {};
      const ok = operation.responses['200'];
      if (ok && !('$ref' in ok)) {
        ok.headers = {
          ...(ok.headers ?? {}),
          'X-Request-Id': { $ref: '#/components/headers/RequestId' },
        };
        if (
          (path === '/health' || path === '/health/live' || path === '/health/ready') &&
          method === 'get'
        ) {
          ok.content = {
            'application/json': {
              schema: { $ref: '#/components/schemas/HealthResponse' },
              example: { status: 'ok', service: 'api' },
            },
          };
        }
      }
      operation.responses.default = { $ref: '#/components/responses/Problem' };
    }
  }

  return document;
}

function isRequestIdParameter(parameter: { $ref?: string; name?: string }): boolean {
  return (
    parameter.$ref === '#/components/parameters/RequestId' || parameter.name === 'X-Request-Id'
  );
}

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const generated: unknown = z.toJSONSchema(schema, { target: 'draft-2020-12' });
  if (typeof generated !== 'object' || generated === null) {
    throw new Error('Expected a JSON schema object');
  }
  const record = { ...(generated as Record<string, unknown>) };
  delete record['$schema'];
  return record;
}

async function exportOpenApi(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    logger: ['error', 'warn'],
  });
  try {
    await app.init();
    const document = buildOpenApiDocument(app);
    const requested = process.argv[2];
    const destination = resolve(
      process.cwd(),
      requested && !requested.startsWith('-') ? requested : 'openapi.json',
    );
    await writeFile(destination, `${JSON.stringify(document, null, 2)}\n`);
    process.stdout.write(`${destination}\n`);
  } finally {
    await app.close();
  }
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return import.meta.url === pathToFileURL(resolve(entry)).href;
}

if (isDirectRun()) {
  const logger = new Logger('OpenApi');
  exportOpenApi().catch((error: unknown) => {
    logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    process.exit(1);
  });
}
