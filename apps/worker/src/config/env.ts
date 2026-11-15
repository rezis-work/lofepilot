import { loadServiceEnv, parseServiceEnv, type ServiceEnv } from '@lifepilot/config';

export { EnvValidationError, workerEnvSchema } from '@lifepilot/config';
export type { ServiceEnv as WorkerEnv } from '@lifepilot/config';

export function loadWorkerEnv(cwd: string = process.cwd()): ServiceEnv {
  return loadServiceEnv('worker', cwd);
}

export function parseWorkerEnv(source: NodeJS.ProcessEnv): ServiceEnv {
  return parseServiceEnv('worker', source);
}
