import { trace } from '@opentelemetry/api';
import { resolveRequestId } from '@lifepilot/shared';

const INVALID_TRACE_ID = '00000000000000000000000000000000';
const remembered = new WeakMap<object, string>();

export function activeTraceId(): string | undefined {
  const traceId = trace.getActiveSpan()?.spanContext().traceId;
  if (!traceId || traceId === INVALID_TRACE_ID) {
    return undefined;
  }
  return traceId;
}

export function correlationIds(header: string | string[] | undefined): {
  requestId: string;
  traceId: string;
} {
  const requestId = resolveRequestId(header);
  return { requestId, traceId: activeTraceId() ?? requestId };
}

export function rememberTraceId(request: object, traceId: string): void {
  remembered.set(request, traceId);
}

export function rememberedTraceId(request: object): string | undefined {
  return remembered.get(request);
}
