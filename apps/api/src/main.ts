import 'reflect-metadata';
import './observability/register.js';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { EnvValidationError, loadApiEnv } from './config/env.js';
import { mountOpenApi } from './openapi.js';

const logger = new Logger('Bootstrap');

async function bootstrap(): Promise<void> {
  const env = loadApiEnv();
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
  app.enableShutdownHooks();
  await app.init();
  await mountOpenApi(app);
  await app.listen(env.PORT, env.HOST);
  logger.log(`listening on http://${env.HOST}:${String(env.PORT)}`);
}

bootstrap().catch((error: unknown) => {
  if (error instanceof EnvValidationError) {
    logger.error(error.message);
  } else {
    const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
    logger.error(message);
  }
  process.exit(1);
});
