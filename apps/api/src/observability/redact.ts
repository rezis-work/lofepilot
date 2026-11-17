const REDACTED = '[Redacted]';

const EXACT_KEYS = new Set([
  'authorization',
  'cookie',
  'setcookie',
  'upstashsignature',
  'password',
  'passwd',
  'token',
  'accesstoken',
  'refreshtoken',
  'apikey',
  'secret',
  'email',
  'phone',
  'telephone',
  'mobile',
]);

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE =
  /(?<![A-Za-z0-9])(?:\+\d[\d\s().-]{7,}\d|\d{3}[\s().-]\d{3}[\s().-]\d{4})(?![A-Za-z0-9])/g;
const SECRET_URL = /\b(?:postgres(?:ql)?|redis|rediss):\/\/[^\s'"]+/gi;
const BEARER = /\bBearer\s+\S+/gi;

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[_-]/g, '');
}

function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  if (normalized === 'body' || EXACT_KEYS.has(normalized)) {
    return true;
  }
  return (
    normalized.includes('password') ||
    normalized.includes('token') ||
    normalized.includes('secret') ||
    normalized.includes('authorization') ||
    normalized.includes('cookie') ||
    normalized.includes('apikey') ||
    normalized.endsWith('email') ||
    normalized.endsWith('phone')
  );
}

export function redactString(value: string): string {
  return value
    .replace(SECRET_URL, REDACTED)
    .replace(BEARER, REDACTED)
    .replace(EMAIL, REDACTED)
    .replace(PHONE, REDACTED);
}

export function redact(value: unknown): unknown {
  return redactValue(value, undefined);
}

function redactValue(value: unknown, key: string | undefined): unknown {
  if (key !== undefined && isSensitiveKey(key)) {
    return REDACTED;
  }
  if (typeof value === 'string') {
    return redactString(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, undefined));
  }
  if (typeof value === 'object' && value !== null) {
    const output: Record<string, unknown> = {};
    for (const [childKey, child] of Object.entries(value)) {
      output[childKey] = redactValue(child, childKey);
    }
    return output;
  }
  return value;
}
