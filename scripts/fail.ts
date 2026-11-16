import { EnvValidationError } from '@lifepilot/config';

export function redact(text: string): string {
  return text
    .replace(/postgres(?:ql)?:\/\/\S+/gi, 'postgres://[redacted]')
    .replace(/eyJ[A-Za-z0-9+/=_-]{20,}/g, '[redacted]')
    .replace(/sig_[A-Za-z0-9]+/g, '[redacted-signing-key]');
}

export function reportAndExit(error: unknown): never {
  if (error instanceof EnvValidationError) {
    console.error(error.message);
  } else {
    const text = error instanceof Error ? (error.stack ?? error.message) : String(error);
    console.error(redact(text));
  }
  process.exit(1);
}
