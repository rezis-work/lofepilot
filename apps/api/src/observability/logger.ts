import { Writable } from 'node:stream';
import pino, { type DestinationStream, type Logger } from 'pino';
import { redact } from './redact.js';

export interface RequestLogFields {
  requestId: string;
  traceId: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
}

let destination: DestinationStream | undefined;
let logger = buildLogger();

function defaultLevel(): 'silent' | 'info' {
  return process.env['NODE_ENV'] === 'test' && destination === undefined ? 'silent' : 'info';
}

function buildLogger(): Logger {
  return pino(
    { level: defaultLevel(), base: null },
    destination ?? pino.destination({ sync: true }),
  );
}

export function setRequestLogDestination(stream: DestinationStream | undefined): void {
  destination = stream;
  logger = buildLogger();
}

export function logRequest(fields: RequestLogFields): void {
  const safe = redact(fields);
  logger.info(typeof safe === 'object' && safe !== null ? safe : { message: safe }, 'request');
}

export function captureRequestLogs(): { lines: () => string[]; stop: () => void } {
  let buffer = '';
  const stream = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      buffer += chunk.toString();
      callback();
    },
  });
  setRequestLogDestination(stream);
  return {
    lines: () => buffer.split('\n').filter((line) => line.length > 0),
    stop: () => {
      setRequestLogDestination(undefined);
    },
  };
}
