import { mergeLocalEnv } from '@lifepilot/config';
import { initSentry, startTelemetry } from './telemetry.js';

/**
 * Preload entry. It runs before AppModule, copies a development `.env` the same
 * way the config package does, and starts tracing only when an exporter is
 * configured. It does not validate env. main.ts still exits on EnvValidationError
 * before NestFactory.create.
 */
const merged = mergeLocalEnv(process.env, process.cwd());
for (const [key, value] of Object.entries(merged)) {
  if (value !== undefined && process.env[key] === undefined) {
    process.env[key] = value;
  }
}

startTelemetry({ defaultServiceName: 'lifepilot-api' });
initSentry();
