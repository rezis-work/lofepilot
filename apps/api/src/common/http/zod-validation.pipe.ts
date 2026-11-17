import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import { type ProblemIssue, issuesFromZodError } from '@lifepilot/shared';
import { type ZodError, type ZodType } from 'zod';

/**
 * Turns a shared zod schema into a Nest pipe. Construct it at the parameter:
 * `@Body(new ZodValidationPipe(schema))`.
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform<unknown, unknown> {
  constructor(private readonly schema: ZodType) {}

  transform(value: unknown): unknown {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      throw new RequestValidationException(parsed.error);
    }
    return parsed.data;
  }
}

export class RequestValidationException extends BadRequestException {
  readonly errors: readonly ProblemIssue[];

  constructor(error: ZodError) {
    super('The request failed validation.');
    this.errors = issuesFromZodError(error);
  }
}
