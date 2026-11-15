import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';

const DEFAULT_PORT = 3000;
const logger = new Logger('Bootstrap');

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
  app.enableShutdownHooks();

  const host = process.env['HOST'] ?? '0.0.0.0';
  const port = resolvePort(process.env['PORT'], DEFAULT_PORT);
  await app.listen(port, host);

  logger.log(`listening on http://${host}:${String(port)}`);
}

// PR-B1.2 replaces this with the shared environment schema.
function resolvePort(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') {
    return fallback;
  }

  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer from 1 to 65535, received ${raw}`);
  }

  return port;
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
  logger.error(message);
  process.exit(1);
});
