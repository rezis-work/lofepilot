import { describe, expect, it } from 'vitest';
import {
  DEPLOYED_ENV_KEYS,
  ENV_KEYS,
  EnvValidationError,
  OPTIONAL_ENV_KEYS,
  OPTIONAL_UNTIL,
  RUNTIME_ENV_KEYS,
  parseServiceEnv,
  type ServiceName,
} from '../src/env.js';

const SECRET = 'super-secret-do-not-leak';

function productionEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'production',
    PUBLIC_API_URL: 'https://api.example.com',
    DATABASE_URL: 'postgres://lifepilot:local@db.internal:5432/lifepilot',
    UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'test-redis-token',
    UPSTASH_REDIS_URL: 'rediss://default:test-redis-token@example.upstash.io:6379',
    QSTASH_TOKEN: 'test-qstash-token',
    QSTASH_CURRENT_SIGNING_KEY: 'test-current-signing-key',
    QSTASH_NEXT_SIGNING_KEY: 'test-next-signing-key',
    JOBS_BASE_URL: 'https://worker.example.com/jobs',
    UPSTASH_VECTOR_REST_URL: 'https://vector.example.upstash.io',
    UPSTASH_VECTOR_REST_TOKEN: 'test-vector-token',
    ...overrides,
  };
}

function parse(service: ServiceName, source: NodeJS.ProcessEnv) {
  return parseServiceEnv(service, source);
}

function failure(service: ServiceName, source: NodeJS.ProcessEnv): EnvValidationError {
  try {
    parse(service, source);
  } catch (error) {
    expect(error).toBeInstanceOf(EnvValidationError);
    return error as EnvValidationError;
  }
  throw new Error('expected EnvValidationError');
}

describe('env schema', () => {
  it('covers every documented variable exactly once', () => {
    const keys = new Set<string>(ENV_KEYS);
    expect(keys.size).toBe(ENV_KEYS.length);
    expect(new Set([...RUNTIME_ENV_KEYS, ...DEPLOYED_ENV_KEYS, ...OPTIONAL_ENV_KEYS])).toEqual(
      keys,
    );
    expect(Object.keys(OPTIONAL_UNTIL).sort()).toEqual([...OPTIONAL_ENV_KEYS].sort());
  });

  it('boots development and test with no credentials', () => {
    for (const service of ['api', 'worker'] as const) {
      const env = parse(service, {});
      expect(env.NODE_ENV).toBe('development');
      expect(env.HOST).toBe('0.0.0.0');
      expect(env.PORT).toBe(service === 'api' ? 3000 : 3001);
      expect(env.KIMI_BASE_URL).toBe('https://api.moonshot.ai/v1');
      expect(env.OPENAI_BASE_URL).toBe('https://api.openai.com/v1');
      expect(env.BOG_API_BASE_URL).toBe('https://api.bog.ge/payments/v1');
      expect(env.DATABASE_URL).toBeUndefined();
      expect(env.OPENAI_API_KEY).toBeUndefined();
      expect(parse(service, { NODE_ENV: 'test' }).NODE_ENV).toBe('test');
    }
  });

  it('accepts a complete production environment without optional credentials', () => {
    const env = parse('api', productionEnv());
    for (const key of [...RUNTIME_ENV_KEYS, ...DEPLOYED_ENV_KEYS]) {
      expect(env[key], key).toBeDefined();
    }
    expect(env.PORT).toBe(3000);
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.BOG_CLIENT_SECRET).toBeUndefined();
  });

  it('names every missing deployed variable when staging or production', () => {
    for (const nodeEnv of ['staging', 'production'] as const) {
      const error = failure('worker', { NODE_ENV: nodeEnv, PORT: '3001' });
      for (const key of DEPLOYED_ENV_KEYS) {
        expect(error.message).toContain(
          `- ${key}: required when NODE_ENV is staging or production`,
        );
      }
      expect(error.message).toContain('Invalid environment for the worker.');
      expect(error.message).toContain('platform secret store');
      expect(error.issues).toHaveLength(DEPLOYED_ENV_KEYS.length);
    }
  });

  it('reports a malformed port without booting', () => {
    const error = failure('api', { PORT: 'abc' });
    expect(error.message).toContain('- PORT: must be an integer from 1 to 65535');
    expect(failure('api', { PORT: '0' }).message).toContain('PORT:');
    expect(failure('api', { PORT: '65536' }).message).toContain('PORT:');
  });

  it('treats blank and whitespace values as unset', () => {
    const env = parse('api', { PORT: '  ', DATABASE_URL: '   ', HOST: '\t' });
    expect(env.PORT).toBe(3000);
    expect(env.HOST).toBe('0.0.0.0');
    expect(env.DATABASE_URL).toBeUndefined();
  });

  it('honors an explicit port and host', () => {
    const env = parse('worker', { PORT: ' 8081 ', HOST: '127.0.0.1' });
    expect(env.PORT).toBe(8081);
    expect(env.HOST).toBe('127.0.0.1');
  });

  it('rejects a malformed database URL without echoing the secret', () => {
    const error = failure('api', {
      DATABASE_URL: `not a url ${SECRET}`,
    });
    expect(error.message).toContain('- DATABASE_URL: must be a postgres:// or postgresql:// URL');
    expect(error.message).not.toContain(SECRET);
  });

  it('accepts postgres and postgresql URLs in development', () => {
    expect(
      parse('api', { DATABASE_URL: 'postgres://u:p@localhost:5432/lifepilot' }).DATABASE_URL,
    ).toBe('postgres://u:p@localhost:5432/lifepilot');
    expect(
      parse('api', { DATABASE_URL: 'postgresql://u:p@localhost:5432/lifepilot' }).DATABASE_URL,
    ).toContain('postgresql://');
  });

  it('requires https and rediss only in deployed environments', () => {
    expect(
      parse('api', {
        PUBLIC_API_URL: 'http://localhost:3000',
        JOBS_BASE_URL: 'http://127.0.0.1:3001/jobs',
        UPSTASH_REDIS_URL: 'redis://localhost:6379',
        UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:8079',
        OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318',
      }),
    ).toMatchObject({
      PUBLIC_API_URL: 'http://localhost:3000',
      UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:8079',
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318',
    });

    const error = failure(
      'api',
      productionEnv({
        PUBLIC_API_URL: 'http://api.example.com',
        UPSTASH_REDIS_URL: 'redis://default:token@example.upstash.io:6379',
        UPSTASH_REDIS_REST_URL: 'http://example.upstash.io',
      }),
    );
    expect(error.message).toContain('- PUBLIC_API_URL: must use https://');
    expect(error.message).toContain('- UPSTASH_REDIS_URL: must use rediss://');
    expect(error.message).toContain('- UPSTASH_REDIS_REST_URL: must use https://');
    expect(error.message).not.toContain('token@');
    expect(
      parse('api', productionEnv({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://otel-collector:4318' }))
        .OTEL_EXPORTER_OTLP_ENDPOINT,
    ).toBe('http://otel-collector:4318');
  });

  it('defaults the service name and leaves the collector unset', () => {
    expect(parse('api', {}).OTEL_SERVICE_NAME).toBe('lifepilot-api');
    expect(parse('worker', {}).OTEL_SERVICE_NAME).toBe('lifepilot-worker');
    expect(parse('api', {}).OTEL_EXPORTER_OTLP_ENDPOINT).toBeUndefined();
    expect(parse('api', { OTEL_SERVICE_NAME: 'api-a' }).OTEL_SERVICE_NAME).toBe('api-a');
  });

  it('rejects an unknown NODE_ENV', () => {
    const error = failure('api', { NODE_ENV: 'prod' });
    expect(error.message).toContain('must be one of development, test, staging, production');
  });

  it('checks optional secrets when they are present', () => {
    const error = failure('api', { JWT_SIGNING_KEY: SECRET });
    expect(SECRET.length).toBeLessThan(32);
    expect(error.message).toContain('- JWT_SIGNING_KEY: must be at least 32 characters');
    expect(error.message).not.toContain(SECRET);

    const key = 'x'.repeat(32);
    expect(parse('api', { JWT_SIGNING_KEY: key }).JWT_SIGNING_KEY).toBe(key);
  });

  it('validates JSON overrides and store-billing JSON', () => {
    expect(
      parse('api', { LLM_ROUTES_OVERRIDE: '{"router":"kimi"}' }).LLM_ROUTES_OVERRIDE,
    ).toContain('kimi');
    expect(failure('api', { LLM_ROUTES_OVERRIDE: '{' }).message).toContain(
      'LLM_ROUTES_OVERRIDE: must be a JSON object',
    );
    expect(failure('api', { LLM_ROUTES_OVERRIDE: '[]' }).message).toContain('JSON object');
    expect(failure('api', { GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: '[]' }).message).toContain(
      'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON',
    );
  });

  it('requires Azure speech settings only when Azure is selected', () => {
    expect(parse('api', { TTS_PROVIDER: 'openai-realtime' }).AZURE_SPEECH_KEY).toBeUndefined();
    const error = failure('api', { STT_SECONDARY: 'azure' });
    expect(error.message).toContain(
      '- AZURE_SPEECH_KEY: required when STT_SECONDARY or TTS_PROVIDER is azure',
    );
    expect(error.message).toContain(
      '- AZURE_SPEECH_REGION: required when STT_SECONDARY or TTS_PROVIDER is azure',
    );
    const env = parse('api', {
      TTS_PROVIDER: 'azure',
      AZURE_SPEECH_KEY: 'azure-key',
      AZURE_SPEECH_REGION: 'westeurope',
    });
    expect(env.TTS_PROVIDER).toBe('azure');
    expect(env.AZURE_SPEECH_REGION).toBe('westeurope');
  });

  it('requires store-billing variables all together or not at all', () => {
    const partial = failure('api', { APPLE_IAP_ISSUER_ID: 'issuer' });
    expect(partial.message).toContain(
      '- APPLE_IAP_KEY_ID: required when any store-billing variable is set',
    );
    expect(partial.message).toContain(
      '- GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: required when any store-billing variable is set',
    );
    const env = parse('api', {
      APPLE_IAP_ISSUER_ID: 'issuer',
      APPLE_IAP_KEY_ID: 'key',
      GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: '{"type":"service_account"}',
    });
    expect(env.APPLE_IAP_ISSUER_ID).toBe('issuer');
  });

  it('rejects a PEM public key that is not a public key', () => {
    const error = failure('api', { BOG_CALLBACK_PUBLIC_KEY: `not-a-key ${SECRET}` });
    expect(error.message).toContain('- BOG_CALLBACK_PUBLIC_KEY: must be a PEM public key');
    expect(error.message).not.toContain(SECRET);
    expect(
      parse('api', {
        BOG_CALLBACK_PUBLIC_KEY: '-----BEGIN PUBLIC KEY-----\nnot-real\n-----END PUBLIC KEY-----',
      }).BOG_CALLBACK_PUBLIC_KEY,
    ).toContain('BEGIN PUBLIC KEY');
  });

  it('ignores unknown variables such as PATH', () => {
    expect(parse('api', { PATH: '/usr/bin', NOT_A_LIFEPILOT_VAR: 'x' }).NODE_ENV).toBe(
      'development',
    );
  });
});
