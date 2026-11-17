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
  issuesFromZodError,
  looksLikeInvalidJson,
  requestInstance,
  validationProblem,
  writeProblem,
} from '@lifepilot/shared';
import { ZodError } from 'zod';
import { redactString } from '../../observability/redact.js';
import { correlationIds, rememberTraceId } from '../../observability/trace.js';
import { RequestValidationException } from './zod-validation.pipe.js';

interface ProblemRequest {
  headers?: Record<string, string | string[] | undefined>;
  url?: string;
}

/**
 * Every HTTP error leaves as `application/problem+json`.
 * Unknown failures keep their detail off the wire. The log line is the place
 * for the stack, and it does not include the request body.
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

export function describeException(exception: unknown, context: ProblemContext): ProblemDetails {
  if (exception instanceof RequestValidationException) {
    return validationProblem(context, exception.errors);
  }
  if (exception instanceof ZodError) {
    return validationProblem(context, issuesFromZodError(exception));
  }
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
