import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseEnv as parseEnvFile } from 'node:util';
import { z } from 'zod';

/**
 * Environment rules for every LifePilot process.
 *
 * Tiers:
 * - runtime: always present. The schema fills a default when the variable is unset.
 * - deployed: required when NODE_ENV is `staging` or `production`. Optional in
 *   `development` and `test`, so local boot and unit tests need no real credentials.
 *   Format is still checked whenever a value is set.
 *   DATABASE_URL stays in this tier after the Drizzle client lands. Nest does
 *   not open a connection during boot. createDatabase, migrate, and seed
 *   require the variable in every environment and fail with EnvValidationError
 *   when it is missing. Readiness probes Postgres lazily on /health/ready and
 *   does not import DatabaseModule, so OpenAPI export and dev boot still work
 *   when DATABASE_URL is unset. A down or unconfigured database fails the probe.
 * - optional: not required in any environment yet. Validated only when set.
 *   `OPTIONAL_UNTIL` names the phase that should promote the key into
 *   `DEPLOYED_ENV_KEYS` once that code path ships. SENTRY_DSN stays optional
 *   so a missing DSN cannot block boot.
 *
 * Staging and production receive values from the platform secret store.
 * A local `.env` is read only when NODE_ENV is unset or `development`, and
 * variables already in the process environment win. The file is never read
 * for `test`, `staging`, or `production`.
 *
 * Error text names the variable and the problem. It does not repeat the value,
 * because URLs and tokens can carry secrets.
 */

export const SERVICE_NAMES = ['api', 'worker'] as const;
export type ServiceName = (typeof SERVICE_NAMES)[number];

export const NODE_ENVS = ['development', 'test', 'staging', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

export const DEFAULT_PORTS: Record<ServiceName, number> = {
  api: 3000,
  worker: 3001,
};

export const RUNTIME_ENV_KEYS = [
  'NODE_ENV',
  'HOST',
  'PORT',
  'STT_PRIMARY',
  'KIMI_BASE_URL',
  'OPENAI_BASE_URL',
  'BOG_OAUTH_TOKEN_URL',
  'BOG_API_BASE_URL',
  'OTEL_SERVICE_NAME',
] as const;

export const DEPLOYED_ENV_KEYS = [
  'PUBLIC_API_URL',
  'DATABASE_URL',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'UPSTASH_REDIS_URL',
  'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY',
  'QSTASH_NEXT_SIGNING_KEY',
  'JOBS_BASE_URL',
  'UPSTASH_VECTOR_REST_URL',
  'UPSTASH_VECTOR_REST_TOKEN',
] as const;

export const OPTIONAL_ENV_KEYS = [
  'JWT_SIGNING_KEY',
  'KMS_KEY_ID',
  'MOONSHOT_API_KEY',
  'OPENAI_API_KEY',
  'LLM_ROUTES_OVERRIDE',
  'STT_SECONDARY',
  'TTS_PROVIDER',
  'AZURE_SPEECH_KEY',
  'AZURE_SPEECH_REGION',
  'BOG_CLIENT_ID',
  'BOG_CLIENT_SECRET',
  'BOG_CALLBACK_URL',
  'BOG_CALLBACK_PUBLIC_KEY',
  'BOG_SUCCESS_URL',
  'BOG_FAIL_URL',
  'APPLE_IAP_ISSUER_ID',
  'APPLE_IAP_KEY_ID',
  'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON',
  'S3_BUCKET',
  'S3_REGION',
  'S3_ENDPOINT',
  'EXPO_ACCESS_TOKEN',
  'EMAIL_API_KEY',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'SENTRY_DSN',
  'POSTHOG_KEY',
  'OTEL_EXPORTER_OTLP_ENDPOINT',
] as const;

/**
 * Phase that starts using the variable. Promote that key to DEPLOYED_ENV_KEYS
 * in that PR. SENTRY_DSN and OTEL_EXPORTER_OTLP_ENDPOINT stay optional after B1.5.
 */
export const OPTIONAL_UNTIL: Record<(typeof OPTIONAL_ENV_KEYS)[number], string> = {
  JWT_SIGNING_KEY: 'B2.4',
  KMS_KEY_ID: 'B16.1',
  MOONSHOT_API_KEY: 'B6.2',
  OPENAI_API_KEY: 'B6.2',
  LLM_ROUTES_OVERRIDE: 'B6.2',
  STT_SECONDARY: 'B7.2',
  TTS_PROVIDER: 'B7.5',
  AZURE_SPEECH_KEY: 'B7.5',
  AZURE_SPEECH_REGION: 'B7.5',
  BOG_CLIENT_ID: 'B14.2',
  BOG_CLIENT_SECRET: 'B14.2',
  BOG_CALLBACK_URL: 'B14.3',
  BOG_CALLBACK_PUBLIC_KEY: 'B14.4',
  BOG_SUCCESS_URL: 'B14.3',
  BOG_FAIL_URL: 'B14.3',
  APPLE_IAP_ISSUER_ID: 'B14.7',
  APPLE_IAP_KEY_ID: 'B14.7',
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: 'B14.7',
  S3_BUCKET: 'B11.1',
  S3_REGION: 'B11.1',
  S3_ENDPOINT: 'B11.1',
  EXPO_ACCESS_TOKEN: 'B5.2',
  EMAIL_API_KEY: 'B5.3',
  TWILIO_ACCOUNT_SID: 'B5.4',
  TWILIO_AUTH_TOKEN: 'B5.4',
  SENTRY_DSN: 'B1.5 (stays optional; a missing DSN must not block boot)',
  POSTHOG_KEY: 'B15.3',
  OTEL_EXPORTER_OTLP_ENDPOINT:
    'B1.5 (stays optional; unset means the process does not export traces)',
};

export const ENV_KEYS = [...RUNTIME_ENV_KEYS, ...DEPLOYED_ENV_KEYS, ...OPTIONAL_ENV_KEYS] as const;
export type EnvKey = (typeof ENV_KEYS)[number];

const HTTPS_WHEN_DEPLOYED = [
  'PUBLIC_API_URL',
  'JOBS_BASE_URL',
  'BOG_CALLBACK_URL',
  'BOG_SUCCESS_URL',
  'BOG_FAIL_URL',
  'S3_ENDPOINT',
  'SENTRY_DSN',
  'UPSTASH_REDIS_REST_URL',
] as const;

const STORE_BILLING_KEYS = [
  'APPLE_IAP_ISSUER_ID',
  'APPLE_IAP_KEY_ID',
  'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON',
] as const;

export interface EnvIssue {
  readonly path: string;
  readonly message: string;
}

export class EnvValidationError extends Error {
  readonly service: ServiceName;
  readonly issues: readonly EnvIssue[];

  constructor(service: ServiceName, issues: readonly EnvIssue[]) {
    const unique = uniqueIssues(issues);
    super(formatEnvError(service, unique));
    this.name = 'EnvValidationError';
    this.service = service;
    this.issues = unique;
  }
}

export interface ServiceEnv {
  NODE_ENV: NodeEnv;
  HOST: string;
  PORT: number;
  PUBLIC_API_URL?: string;
  DATABASE_URL?: string;
  JWT_SIGNING_KEY?: string;
  KMS_KEY_ID?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  UPSTASH_REDIS_URL?: string;
  QSTASH_TOKEN?: string;
  QSTASH_CURRENT_SIGNING_KEY?: string;
  QSTASH_NEXT_SIGNING_KEY?: string;
  JOBS_BASE_URL?: string;
  UPSTASH_VECTOR_REST_URL?: string;
  UPSTASH_VECTOR_REST_TOKEN?: string;
  MOONSHOT_API_KEY?: string;
  KIMI_BASE_URL: string;
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL: string;
  LLM_ROUTES_OVERRIDE?: string;
  STT_PRIMARY: 'openai';
  STT_SECONDARY?: 'google' | 'azure';
  TTS_PROVIDER?: 'openai-realtime' | 'azure';
  AZURE_SPEECH_KEY?: string;
  AZURE_SPEECH_REGION?: string;
  BOG_CLIENT_ID?: string;
  BOG_CLIENT_SECRET?: string;
  BOG_OAUTH_TOKEN_URL: string;
  BOG_API_BASE_URL: string;
  BOG_CALLBACK_URL?: string;
  BOG_CALLBACK_PUBLIC_KEY?: string;
  BOG_SUCCESS_URL?: string;
  BOG_FAIL_URL?: string;
  APPLE_IAP_ISSUER_ID?: string;
  APPLE_IAP_KEY_ID?: string;
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON?: string;
  S3_BUCKET?: string;
  S3_REGION?: string;
  S3_ENDPOINT?: string;
  EXPO_ACCESS_TOKEN?: string;
  EMAIL_API_KEY?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  SENTRY_DSN?: string;
  POSTHOG_KEY?: string;
  OTEL_SERVICE_NAME: string;
  OTEL_EXPORTER_OTLP_ENDPOINT?: string;
}

const looseUrl = urlWithProtocols('must be a URL', ['http:', 'https:']);
const httpsUrl = urlWithProtocols('must be an https:// URL', ['https:']);
const postgresUrl = urlWithProtocols('must be a postgres:// or postgresql:// URL', [
  'postgres:',
  'postgresql:',
]);
const redisUrl = urlWithProtocols('must be a redis:// or rediss:// URL', ['redis:', 'rediss:']);

const jsonObject = z.string().refine((value) => {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
}, 'must be a JSON object');

const pemPublicKey = z
  .string()
  .refine((value) => value.includes('BEGIN PUBLIC KEY'), 'must be a PEM public key');

const signingKey = z.string().min(32, { error: 'must be at least 32 characters' });

function portSchema(defaultPort: number) {
  return z.preprocess(
    (value: unknown) => (value === undefined ? String(defaultPort) : value),
    z
      .string({ error: 'must be an integer from 1 to 65535' })
      .regex(/^[0-9]+$/, { error: 'must be an integer from 1 to 65535' })
      .refine((value) => {
        const port = Number(value);
        return port >= 1 && port <= 65535;
      }, 'must be an integer from 1 to 65535')
      .transform((value) => Number(value)),
  );
}

function buildServiceEnvSchema(service: ServiceName) {
  return z.preprocess(
    normalizeEnv,
    z
      .object({
        NODE_ENV: z
          .enum(NODE_ENVS, {
            error: 'must be one of development, test, staging, production',
          })
          .default('development'),
        HOST: z.string().min(1, { error: 'must not be empty' }).default('0.0.0.0'),
        PORT: portSchema(DEFAULT_PORTS[service]),
        OTEL_SERVICE_NAME: z
          .string()
          .min(1, { error: 'must not be empty' })
          .default(service === 'api' ? 'lifepilot-api' : 'lifepilot-worker'),
        OTEL_EXPORTER_OTLP_ENDPOINT: looseUrl.optional(),
        PUBLIC_API_URL: looseUrl.optional(),
        DATABASE_URL: postgresUrl.optional(),
        JWT_SIGNING_KEY: signingKey.optional(),
        KMS_KEY_ID: z.string().min(1).optional(),
        UPSTASH_REDIS_REST_URL: looseUrl.optional(),
        UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
        UPSTASH_REDIS_URL: redisUrl.optional(),
        QSTASH_TOKEN: z.string().min(1).optional(),
        QSTASH_CURRENT_SIGNING_KEY: z.string().min(1).optional(),
        QSTASH_NEXT_SIGNING_KEY: z.string().min(1).optional(),
        JOBS_BASE_URL: looseUrl.optional(),
        UPSTASH_VECTOR_REST_URL: httpsUrl.optional(),
        UPSTASH_VECTOR_REST_TOKEN: z.string().min(1).optional(),
        MOONSHOT_API_KEY: z.string().min(1).optional(),
        KIMI_BASE_URL: httpsUrl.default('https://api.moonshot.ai/v1'),
        OPENAI_API_KEY: z.string().min(1).optional(),
        OPENAI_BASE_URL: httpsUrl.default('https://api.openai.com/v1'),
        LLM_ROUTES_OVERRIDE: jsonObject.optional(),
        STT_PRIMARY: z.enum(['openai'], { error: 'must be openai' }).default('openai'),
        STT_SECONDARY: z.enum(['google', 'azure'], { error: 'must be google or azure' }).optional(),
        TTS_PROVIDER: z
          .enum(['openai-realtime', 'azure'], { error: 'must be openai-realtime or azure' })
          .optional(),
        AZURE_SPEECH_KEY: z.string().min(1).optional(),
        AZURE_SPEECH_REGION: z.string().min(1).optional(),
        BOG_CLIENT_ID: z.string().min(1).optional(),
        BOG_CLIENT_SECRET: z.string().min(1).optional(),
        BOG_OAUTH_TOKEN_URL: httpsUrl.default(
          'https://oauth2.bog.ge/auth/realms/bog/protocol/openid-connect/token',
        ),
        BOG_API_BASE_URL: httpsUrl.default('https://api.bog.ge/payments/v1'),
        BOG_CALLBACK_URL: looseUrl.optional(),
        BOG_CALLBACK_PUBLIC_KEY: pemPublicKey.optional(),
        BOG_SUCCESS_URL: looseUrl.optional(),
        BOG_FAIL_URL: looseUrl.optional(),
        APPLE_IAP_ISSUER_ID: z.string().min(1).optional(),
        APPLE_IAP_KEY_ID: z.string().min(1).optional(),
        GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: jsonObject.optional(),
        S3_BUCKET: z.string().min(1).optional(),
        S3_REGION: z.string().min(1).optional(),
        S3_ENDPOINT: looseUrl.optional(),
        EXPO_ACCESS_TOKEN: z.string().min(1).optional(),
        EMAIL_API_KEY: z.string().min(1).optional(),
        TWILIO_ACCOUNT_SID: z.string().min(1).optional(),
        TWILIO_AUTH_TOKEN: z.string().min(1).optional(),
        SENTRY_DSN: looseUrl.optional(),
        POSTHOG_KEY: z.string().min(1).optional(),
      })
      .superRefine((data, ctx) => {
        refineEnv(data, ctx);
      }),
  );
}

const schemaCache = {
  api: buildServiceEnvSchema('api'),
  worker: buildServiceEnvSchema('worker'),
} as const;

export const apiEnvSchema = schemaCache.api;
export const workerEnvSchema = schemaCache.worker;

export function createServiceEnvSchema(service: ServiceName) {
  return schemaCache[service];
}

export function parseServiceEnv(service: ServiceName, source: NodeJS.ProcessEnv): ServiceEnv {
  const result = schemaCache[service].safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      service,
      result.error.issues.map((issue) => ({
        path: issue.path.length === 0 ? 'environment' : issue.path.map(String).join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

/**
 * Merge a repo-root `.env` under `cwd` into `source`.
 * Existing `source` values win. The file is ignored for test, staging, and production.
 */
export function mergeLocalEnv(source: NodeJS.ProcessEnv, cwd: string): NodeJS.ProcessEnv {
  const merged: NodeJS.ProcessEnv = {};
  const nodeEnv = source['NODE_ENV']?.trim() ?? '';
  if (nodeEnv !== 'test' && nodeEnv !== 'staging' && nodeEnv !== 'production') {
    const root = findRepoRoot(cwd);
    if (root !== undefined) {
      const file = join(root, '.env');
      if (existsSync(file)) {
        const parsed = parseEnvFile(readFileSync(file, 'utf8'));
        for (const [key, value] of Object.entries(parsed)) {
          merged[key] = value;
        }
      }
    }
  }
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) {
      merged[key] = value;
    }
  }
  return merged;
}

/**
 * Load the local `.env` when allowed, validate, then copy file values into
 * `process.env` so Nest's ConfigModule sees the same set. Throws
 * `EnvValidationError` before the caller creates the Nest application.
 */
export function loadServiceEnv(service: ServiceName, cwd: string = process.cwd()): ServiceEnv {
  const merged = mergeLocalEnv(process.env, cwd);
  const env = parseServiceEnv(service, merged);
  for (const [key, value] of Object.entries(merged)) {
    if (value !== undefined && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
  return env;
}

export function findRepoRoot(start: string): string | undefined {
  let current = start;
  for (;;) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

function normalizeEnv(input: unknown): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {};
  }
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (typeof value !== 'string') {
      if (value !== undefined) {
        normalized[key] = value;
      }
      continue;
    }
    const trimmed = value.trim();
    if (trimmed !== '') {
      normalized[key] = trimmed;
    }
  }
  return normalized;
}

function refineEnv(data: object, ctx: z.RefinementCtx): void {
  const nodeEnv = readString(data, 'NODE_ENV');
  if (nodeEnv === undefined) {
    return;
  }
  const deployed = nodeEnv === 'staging' || nodeEnv === 'production';

  if (deployed) {
    for (const key of DEPLOYED_ENV_KEYS) {
      if (readString(data, key) === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'required when NODE_ENV is staging or production',
        });
      }
    }
    for (const key of HTTPS_WHEN_DEPLOYED) {
      const value = readString(data, key);
      if (value !== undefined && protocolOf(value) !== 'https:') {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'must use https:// when NODE_ENV is staging or production',
        });
      }
    }
    const redis = readString(data, 'UPSTASH_REDIS_URL');
    if (redis !== undefined && protocolOf(redis) !== 'rediss:') {
      ctx.addIssue({
        code: 'custom',
        path: ['UPSTASH_REDIS_URL'],
        message: 'must use rediss:// when NODE_ENV is staging or production',
      });
    }
  }

  const azure =
    readString(data, 'STT_SECONDARY') === 'azure' || readString(data, 'TTS_PROVIDER') === 'azure';
  if (azure) {
    for (const key of ['AZURE_SPEECH_KEY', 'AZURE_SPEECH_REGION'] as const) {
      if (readString(data, key) === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'required when STT_SECONDARY or TTS_PROVIDER is azure',
        });
      }
    }
  }

  const storeSet = STORE_BILLING_KEYS.filter((key) => readString(data, key) !== undefined);
  if (storeSet.length > 0 && storeSet.length < STORE_BILLING_KEYS.length) {
    for (const key of STORE_BILLING_KEYS) {
      if (readString(data, key) === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'required when any store-billing variable is set',
        });
      }
    }
  }
}

function protocolOf(value: string): string | undefined {
  try {
    return new URL(value).protocol;
  } catch {
    return undefined;
  }
}

function urlWithProtocols(message: string, protocols: readonly string[]) {
  return z.string().superRefine((value, ctx) => {
    const protocol = protocolOf(value);
    if (protocol === undefined || !protocols.includes(protocol)) {
      ctx.addIssue({ code: 'custom', message });
    }
  });
}

function readString(data: object, key: string): string | undefined {
  const value = (data as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
}

function uniqueIssues(issues: readonly EnvIssue[]): EnvIssue[] {
  const seen = new Set<string>();
  const unique: EnvIssue[] = [];
  for (const issue of issues) {
    const id = `${issue.path}\0${issue.message}`;
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    unique.push(issue);
  }
  unique.sort(
    (left, right) =>
      left.path.localeCompare(right.path) || left.message.localeCompare(right.message),
  );
  return unique;
}

function formatEnvError(service: ServiceName, issues: readonly EnvIssue[]): string {
  const lines = issues.map((issue) => `- ${issue.path}: ${issue.message}`);
  return [
    `Invalid environment for the ${service}.`,
    ...lines,
    '',
    'The process environment wins over .env. .env is read only when NODE_ENV is development or unset.',
    'Staging and production take variables from the platform secret store.',
  ].join('\n');
}
