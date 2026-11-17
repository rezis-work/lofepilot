import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { rememberRawBody } from './raw-body.js';

/**
 * Keep the exact JSON bytes QStash signed. Re-stringifying a parsed body can
 * change the signature input. Call this after `app.init()`, which is when Nest
 * registers its own JSON parser. B4.2 should keep this for every `/jobs` route.
 */
export function installRawBodyParser(app: NestFastifyApplication): void {
  const fastify = app.getHttpAdapter().getInstance();
  fastify.removeContentTypeParser('application/json');
  fastify.addContentTypeParser('application/json', { parseAs: 'buffer' }, (request, body, done) => {
    const raw = Buffer.isBuffer(body) ? body.toString('utf8') : String(body);
    rememberRawBody(request, raw);
    if (raw.trim().length === 0) {
      done(null, undefined);
      return;
    }
    try {
      done(null, JSON.parse(raw) as unknown);
    } catch {
      // A SyntaxError message quotes the payload. Keep that text off the wire.
      const error = new Error('The request body is not valid JSON.') as Error & {
        statusCode: number;
        code: string;
      };
      error.statusCode = 400;
      error.code = 'LIFEPILOT_INVALID_JSON';
      done(error, undefined);
    }
  });
}
