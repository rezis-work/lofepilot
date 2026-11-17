import { trace } from '@opentelemetry/api';
import * as Sentry from '@sentry/node';

const INVALID_TRACE_ID = '00000000000000000000000000000000';
let started = false;

export function sentryEnabled(): boolean {
  return started;
}

export function attachTraceContext<T extends { contexts?: Record<string, unknown> | undefined }>(
  event: T,
): T {
  const spanContext = trace.getActiveSpan()?.spanContext();
  if (!spanContext || spanContext.traceId === INVALID_TRACE_ID) {
    return event;
  }
  return {
    ...event,
    contexts: {
      ...event.contexts,
      trace: {
        trace_id: spanContext.traceId,
        span_id: spanContext.spanId,
      },
    },
  };
}

/**
 * A missing or unusable DSN does nothing. main.ts still rejects a malformed
 * DSN before Nest starts; this function must not throw ahead of that.
 */
export function initSentry(): void {
  if (started) {
    return;
  }
  const dsn = process.env['SENTRY_DSN'];
  if (!dsn || !isHttpUrl(dsn)) {
    return;
  }
  try {
    Sentry.init({
      dsn,
      enableOpenTelemetrySetup: false,
      beforeSend(event) {
        return attachTraceContext(event);
      },
    });
    started = true;
  } catch {
    started = false;
  }
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
