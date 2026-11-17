import { trace } from '@opentelemetry/api';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { IORedisInstrumentation } from '@opentelemetry/instrumentation-ioredis';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { startNodeSdk } from '@opentelemetry/sdk-node';
import {
  BatchSpanProcessor,
  SimpleSpanProcessor,
  type SpanExporter,
} from '@opentelemetry/sdk-trace';

const TELEMETRY = Symbol.for('lifepilot.telemetry');

export interface TelemetryOptions {
  defaultServiceName: string;
  traceExporter?: SpanExporter;
}

interface TelemetryState {
  sdk: ReturnType<typeof startNodeSdk>;
}

interface GlobalWithTelemetry {
  [TELEMETRY]?: TelemetryState;
}

export function startTelemetry(options: TelemetryOptions): void {
  const globals = globalThis as GlobalWithTelemetry;
  if (globals[TELEMETRY]) {
    return;
  }

  const endpoint = otlpEndpoint();
  const exporter =
    options.traceExporter ??
    (endpoint ? new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }) : undefined);
  if (!exporter) {
    return;
  }

  const serviceName = process.env['OTEL_SERVICE_NAME'] || options.defaultServiceName;
  const processor = options.traceExporter
    ? new SimpleSpanProcessor({ exporter })
    : new BatchSpanProcessor({ exporter });

  globals[TELEMETRY] = {
    sdk: startNodeSdk({
      logLevel: process.env['NODE_ENV'] === 'test' ? 'none' : 'error',
      resourceAttributes: { 'service.name': serviceName },
      spanProcessors: [processor],
      metricReaders: [],
      logRecordProcessors: [],
      instrumentations: [
        new HttpInstrumentation({
          requireParentforOutgoingSpans: true,
          ignoreOutgoingRequestHook: (request) => isCollectorHost(requestHost(request)),
        }),
        new PgInstrumentation({ enhancedDatabaseReporting: false }),
        new IORedisInstrumentation({
          dbStatementSerializer: (commandName) => commandName,
        }),
        new UndiciInstrumentation({
          requireParentforSpans: true,
          ignoreRequestHook: (request) => isCollectorHost(originHost(request.origin)),
        }),
      ],
    }),
  };
}

export async function shutdownTelemetry(): Promise<void> {
  const globals = globalThis as GlobalWithTelemetry;
  const current = globals[TELEMETRY];
  if (!current) {
    return;
  }
  delete globals[TELEMETRY];
  await current.sdk.shutdown();
  trace.disable();
}

function otlpEndpoint(): string | undefined {
  const raw = process.env['OTEL_EXPORTER_OTLP_ENDPOINT'];
  if (!raw) {
    return undefined;
  }
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return undefined;
    }
    return raw.replace(/\/$/, '');
  } catch {
    return undefined;
  }
}

function isCollectorHost(host: string | undefined): boolean {
  const endpoint = otlpEndpoint();
  if (!endpoint || !host) {
    return false;
  }
  try {
    return new URL(endpoint).host === host;
  } catch {
    return false;
  }
}

function requestHost(request: object): string | undefined {
  const record = request as { host?: unknown; hostname?: unknown };
  if (typeof record.host === 'string' && record.host.length > 0) {
    return record.host;
  }
  return typeof record.hostname === 'string' ? record.hostname : undefined;
}

function originHost(origin: string): string | undefined {
  try {
    return new URL(origin).host;
  } catch {
    return undefined;
  }
}
