import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { type Observable } from 'rxjs';
import { resolveRequestId } from '@lifepilot/shared';

interface HeaderRequest {
  headers: Record<string, string | string[] | undefined>;
}

interface HeaderReply {
  header(name: string, value: string): unknown;
}

/**
 * Echo `X-Request-Id` on handled routes. Unknown routes never reach an
 * interceptor; the exception filter mints the id for those responses.
 */
@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<HeaderRequest>();
    const reply = context.switchToHttp().getResponse<HeaderReply>();
    const requestId = resolveRequestId(request.headers['x-request-id']);
    request.headers['x-request-id'] = requestId;
    reply.header('x-request-id', requestId);
    return next.handle();
  }
}
