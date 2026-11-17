import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { type Observable } from 'rxjs';
import { correlationIds, rememberTraceId } from '@lifepilot/api/observability';

interface HeaderRequest {
  headers: Record<string, string | string[] | undefined>;
}

interface HeaderReply {
  header(name: string, value: string): unknown;
}

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<HeaderRequest>();
    const reply = context.switchToHttp().getResponse<HeaderReply>();
    const ids = correlationIds(request.headers['x-request-id']);
    request.headers['x-request-id'] = ids.requestId;
    rememberTraceId(request, ids.traceId);
    reply.header('x-request-id', ids.requestId);
    return next.handle();
  }
}
