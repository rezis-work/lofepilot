import { loadServiceEnv, parseServiceEnv, type ServiceEnv } from '@lifepilot/config';

export { EnvValidationError, apiEnvSchema } from '@lifepilot/config';
export type { ServiceEnv as ApiEnv } from '@lifepilot/config';

export function loadApiEnv(cwd: string = process.cwd()): ServiceEnv {
  return loadServiceEnv('api', cwd);
}

export function parseApiEnv(source: NodeJS.ProcessEnv): ServiceEnv {
  return parseServiceEnv('api', source);
}
