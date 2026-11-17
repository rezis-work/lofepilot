import { HttpAdapterHost } from '@nestjs/core';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { logRequest } from './logger.js';
import { activeTraceId, correlationIds, rememberedTraceId, rememberTraceId } from './trace.js';

interface HeaderSource {
  headers: Record<string, string | string[] | undefined>;
  method?: string;
  url?: string;
}

interface ReplySource {
  statusCode?: number;
  elapsedTime?: number;
  getHeader(name: string): unknown;
}

interface HookedApp {
  addHook(
    name: 'onRequest' | 'onResponse',
    hook: (request: HeaderSource, reply: ReplySource, done: (error?: Error) => void) => void,
  ): void;
}

/**
 * One JSON line per HTTP response. Fastify's own request log stays off.
 * The line carries the client request id and the active trace id, never headers,
 * the query string, or a body.
 */
@Injectable()
export class RequestLogRegistrar implements OnApplicationBootstrap {
  private readonly registered = new WeakSet<object>();

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  onApplicationBootstrap(): void {
    const instance = this.httpAdapterHost.httpAdapter.getInstance<HookedApp>();
    if (this.registered.has(instance)) {
      return;
    }
    this.registered.add(instance);

    instance.addHook('onRequest', (request, _reply, done) => {
      const ids = correlationIds(request.headers['x-request-id']);
      rememberTraceId(request, ids.traceId);
      done();
    });

    instance.addHook('onResponse', (request, reply, done) => {
      try {
        const requestId =
          headerValue(reply.getHeader('x-request-id')) ??
          correlationIds(request.headers['x-request-id']).requestId;
        logRequest({
          requestId,
          traceId: rememberedTraceId(request) ?? activeTraceId() ?? requestId,
          method: request.method ?? 'GET',
          path: pathOnly(request.url),
          statusCode: reply.statusCode ?? 0,
          durationMs: typeof reply.elapsedTime === 'number' ? Math.round(reply.elapsedTime) : 0,
        });
      } finally {
        done();
      }
    });
  }
}

function pathOnly(url: string | undefined): string {
  if (!url) {
    return '/';
  }
  const query = url.indexOf('?');
  return query === -1 ? url : url.slice(0, query);
}

function headerValue(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === 'string' && value[0].length > 0) {
    return value[0];
  }
  return undefined;
}
