import { context, trace } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  StackContextManager,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { afterEach, describe, expect, it } from 'vitest';
import { attachTraceContext, initSentry, sentryEnabled } from '../src/observability/sentry.js';

describe('Sentry trace context', () => {
  afterEach(() => {
    trace.disable();
    context.disable();
  });

  it('does nothing when SENTRY_DSN is unset', () => {
    delete process.env['SENTRY_DSN'];
    initSentry();
    expect(sentryEnabled()).toBe(false);
  });

  it('copies the active span trace id onto the event', async () => {
    const manager = new StackContextManager().enable();
    const provider = new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter: new InMemorySpanExporter() })],
    });
    expect(context.setGlobalContextManager(manager)).toBe(true);
    expect(trace.setGlobalTracerProvider(provider)).toBe(true);
    trace.getTracer('sentry').startActiveSpan('probe', (span) => {
      const event = attachTraceContext({
        message: 'boom',
        contexts: { os: { name: 'linux' } },
      });
      const contexts = event.contexts as Record<string, unknown>;
      expect(contexts['trace']).toEqual({
        trace_id: span.spanContext().traceId,
        span_id: span.spanContext().spanId,
      });
      expect(contexts['os']).toEqual({ name: 'linux' });
      span.end();
    });
    await provider.shutdown();
  });
});
