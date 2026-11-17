import { z } from 'zod';

/**
 * RFC 9457 problem documents. `type` is a URN so the contract does not depend
 * on a public host. `traceId` and `errors` are extension members.
 */
export const PROBLEM_TYPE_BASE = 'urn:lifepilot:problem:';

export const PROBLEM_CONTENT_TYPE = 'application/problem+json; charset=utf-8';

const STATUS_SLUGS: Record<number, string> = {
  400: 'bad-request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not-found',
  405: 'method-not-allowed',
  409: 'conflict',
  415: 'unsupported-media-type',
  422: 'unprocessable-content',
  429: 'too-many-requests',
  500: 'internal-error',
  501: 'not-implemented',
  502: 'bad-gateway',
  503: 'service-unavailable',
  504: 'gateway-timeout',
};

const STATUS_TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
};

const INVALID_JSON_CODES = new Set(['FST_ERR_CTP_INVALID_JSON_BODY', 'LIFEPILOT_INVALID_JSON']);

export const problemIssueSchema = z
  .object({
    path: z.string().describe('Dot path of the invalid field. "(body)" means the whole payload.'),
    code: z.string().describe('Machine-readable validation code.'),
    message: z.string().describe('What failed. The rejected value is not included.'),
  })
  .describe('One validation failure.');

export type ProblemIssue = z.infer<typeof problemIssueSchema>;

export const problemDetailsSchema = z
  .object({
    type: z.string().min(1).describe('URI identifying the problem type.'),
    title: z.string().min(1).describe('Short, stable summary of the problem.'),
    status: z.number().int().min(400).max(599).describe('HTTP status code.'),
    traceId: z
      .string()
      .min(1)
      .describe('Correlation id. This is the X-Request-Id until distributed tracing is enabled.'),
    detail: z.string().min(1).optional().describe('Human-readable explanation of this occurrence.'),
    instance: z.string().min(1).optional().describe('Request path this problem refers to.'),
    errors: z
      .array(problemIssueSchema)
      .min(1)
      .optional()
      .describe('Field failures. Present for validation problems.'),
  })
  .describe('RFC 9457 problem details.');

export type ProblemDetails = z.infer<typeof problemDetailsSchema>;

export interface ProblemContext {
  traceId: string;
  instance?: string;
}

export interface ProblemDraft extends ProblemContext {
  status: number;
  detail?: string;
  type?: string;
  title?: string;
  errors?: readonly ProblemIssue[];
}

export function problemType(slug: string): string {
  return `${PROBLEM_TYPE_BASE}${slug}`;
}

export function problemTypeForStatus(status: number): string {
  return problemType(STATUS_SLUGS[status] ?? 'http-error');
}

export function problemTitleForStatus(status: number): string {
  return STATUS_TITLES[status] ?? 'Error';
}

export function toProblemDetails(draft: ProblemDraft): ProblemDetails {
  const status = draft.status >= 400 && draft.status <= 599 ? draft.status : 500;
  const detail = nonEmpty(draft.detail);
  const instance = nonEmpty(draft.instance);
  return problemDetailsSchema.parse({
    type: draft.type ?? problemTypeForStatus(status),
    title: draft.title ?? problemTitleForStatus(status),
    status,
    traceId: draft.traceId,
    ...(detail ? { detail } : {}),
    ...(instance ? { instance } : {}),
    ...(draft.errors && draft.errors.length > 0 ? { errors: [...draft.errors] } : {}),
  });
}

export function httpProblem(
  input: ProblemContext & { status: number; detail?: string },
): ProblemDetails {
  return toProblemDetails(input);
}

export function validationProblem(
  context: ProblemContext,
  errors: readonly ProblemIssue[],
): ProblemDetails {
  return toProblemDetails({
    ...context,
    status: 400,
    type: problemType('validation-error'),
    title: 'Validation failed',
    detail: 'The request failed validation.',
    errors,
  });
}

export function invalidJsonProblem(context: ProblemContext): ProblemDetails {
  return toProblemDetails({
    ...context,
    status: 400,
    type: problemType('invalid-json'),
    title: 'Invalid JSON',
    detail: 'The request body is not valid JSON.',
  });
}

export function internalProblem(context: ProblemContext): ProblemDetails {
  return httpProblem({ ...context, status: 500 });
}

export function isInvalidJsonError(error: unknown): boolean {
  if (error instanceof SyntaxError) {
    return true;
  }
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && INVALID_JSON_CODES.has(code);
}

export function issuesFromZodError(error: z.ZodError): ProblemIssue[] {
  return error.issues.slice(0, 20).map((issue) => ({
    path: formatPath(issue.path),
    code: issue.code,
    message: publicIssueMessage(issue),
  }));
}

export interface ProblemResponse {
  header(name: string, value: string): unknown;
  type(contentType: string): unknown;
  status(code: number): unknown;
  send(body: ProblemDetails): unknown;
}

export function writeProblem(
  reply: ProblemResponse,
  problem: ProblemDetails,
  requestId: string = problem.traceId,
): void {
  reply.header('x-request-id', requestId);
  reply.type(PROBLEM_CONTENT_TYPE);
  reply.status(problem.status);
  reply.send(problem);
}

function publicIssueMessage(issue: { message: string; input?: unknown }): string {
  const input = issue.input;
  if (typeof input === 'string' && input.length > 0 && issue.message.includes(input)) {
    return 'Invalid value.';
  }
  return issue.message.length > 0 ? issue.message : 'Invalid value.';
}

function formatPath(path: readonly PropertyKey[]): string {
  if (path.length === 0) {
    return '(body)';
  }
  return path
    .map((segment) =>
      typeof segment === 'symbol' ? segment.description || 'symbol' : String(segment),
    )
    .join('.');
}

function nonEmpty(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const stripped = value.replace(/\?[A-Za-z0-9_=&%+.,:-]+/g, '').trim();
  if (!stripped) {
    return undefined;
  }
  return stripped.length > 500 ? stripped.slice(0, 500) : stripped;
}

/** Fastify and Nest both surface a JSON parse failure, sometimes wrapped. */
export function looksLikeInvalidJson(value: unknown): boolean {
  if (isInvalidJsonError(value)) {
    return true;
  }
  if (typeof value === 'string') {
    return /json/i.test(value) && /(not valid|invalid|unexpected|parse)/i.test(value);
  }
  if (typeof value === 'object' && value !== null && 'message' in value) {
    return looksLikeInvalidJson((value as { message?: unknown }).message);
  }
  return false;
}
