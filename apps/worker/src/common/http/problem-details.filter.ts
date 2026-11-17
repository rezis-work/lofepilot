import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import {
  type ProblemContext,
  type ProblemDetails,
  type ProblemResponse,
  httpProblem,
  internalProblem,
  invalidJsonProblem,
  isInvalidJsonError,
  looksLikeInvalidJson,
  requestInstance,
  writeProblem,
} from '@lifepilot/shared';
import { correlationIds, redactString, rememberTraceId } from '@lifepilot/api/observability';

interface ProblemRequest {
  headers?: Record<string, string | string[] | undefined>;
  url?: string;
}

/**
 * Job delivery errors use the same problem document as the public API.
 * The body and the Upstash signature stay off the response.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<ProblemRequest>();
    const ids = correlationIds(request.headers?.['x-request-id']);
    rememberTraceId(request, ids.traceId);
    const problem = describeException(exception, {
      traceId: ids.traceId,
      instance: requestInstance(request.url),
    });
    if (problem.status >= 500) {
      this.logger.error(loggedCause(exception));
    }
    writeProblem(http.getResponse<ProblemResponse>(), problem, ids.requestId);
  }
}

function describeException(exception: unknown, context: ProblemContext): ProblemDetails {
  if (
    isInvalidJsonError(exception) ||
    (exception instanceof HttpException && looksLikeInvalidJson(exception.getResponse()))
  ) {
    return invalidJsonProblem(context);
  }
  if (exception instanceof HttpException) {
    return httpProblem({
      ...context,
      status: exception.getStatus(),
      detail: httpExceptionDetail(exception),
    });
  }
  return internalProblem(context);
}

function httpExceptionDetail(exception: HttpException): string | undefined {
  const response = exception.getResponse();
  if (typeof response === 'string') {
    return response;
  }
  if (typeof response !== 'object' || response === null || !('message' in response)) {
    return undefined;
  }
  const message = (response as { message?: unknown }).message;
  if (typeof message === 'string') {
    return message;
  }
  if (Array.isArray(message) && message.every((item) => typeof item === 'string')) {
    return message.join('; ');
  }
  return undefined;
}

function loggedCause(exception: unknown): string {
  if (exception instanceof Error) {
    return redactString(exception.stack ?? exception.message);
  }
  return 'Non-error exception';
}
