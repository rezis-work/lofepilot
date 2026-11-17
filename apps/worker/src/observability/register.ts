import { mergeLocalEnv } from '@lifepilot/config';
import { initSentry, startTelemetry } from '@lifepilot/api/observability/telemetry';

/**
 * Same preload as the API, with the worker service name. Import this before
 * the worker's AppModule. Env validation still happens in main.ts.
 */
const merged = mergeLocalEnv(process.env, process.cwd());
for (const [key, value] of Object.entries(merged)) {
  if (value !== undefined && process.env[key] === undefined) {
    process.env[key] = value;
  }
}

startTelemetry({ defaultServiceName: 'lifepilot-worker' });
initSentry();
