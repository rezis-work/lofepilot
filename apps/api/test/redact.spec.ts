import { describe, expect, it } from 'vitest';
import { redact, redactString } from '../src/observability/redact.js';

describe('redaction', () => {
  it('removes secrets from objects and leaves the request fields', () => {
    const redacted = redact({
      method: 'POST',
      path: '/health/ready',
      statusCode: 200,
      requestId: 'req-1',
      traceId: '0123456789abcdef0123456789abcdef',
      authorization: 'Bearer super-secret',
      cookie: 'session=abc',
      'Upstash-Signature': 'sig-value',
      password: 'hunter2',
      access_token: 'token-value',
      email: 'ada@example.com',
      phone: '+995 555 123 456',
      body: { password: 'nested-secret', note: 'ada@example.com' },
      nested: {
        'set-cookie': 'sid=1',
        apiKey: 'key-value',
        detail: 'mail ada@example.com or call 555-123-4567',
        database: 'postgres://lifepilot:s3cret@localhost:5432/lifepilot',
      },
    });

    expect(redacted).toMatchObject({
      method: 'POST',
      path: '/health/ready',
      statusCode: 200,
      requestId: 'req-1',
      traceId: '0123456789abcdef0123456789abcdef',
      authorization: '[Redacted]',
      cookie: '[Redacted]',
      'Upstash-Signature': '[Redacted]',
      password: '[Redacted]',
      access_token: '[Redacted]',
      email: '[Redacted]',
      phone: '[Redacted]',
      body: '[Redacted]',
    });
    const text = JSON.stringify(redacted);
    expect(text).not.toContain('super-secret');
    expect(text).not.toContain('session=abc');
    expect(text).not.toContain('sig-value');
    expect(text).not.toContain('hunter2');
    expect(text).not.toContain('token-value');
    expect(text).not.toContain('ada@example.com');
    expect(text).not.toContain('995');
    expect(text).not.toContain('nested-secret');
    expect(text).not.toContain('sid=1');
    expect(text).not.toContain('key-value');
    expect(text).not.toContain('555-123-4567');
    expect(text).not.toContain('s3cret');
    expect(text).toContain('[Redacted]');
  });

  it('redacts secrets inside free text', () => {
    const text = redactString(
      'Authorization: Bearer abc.def user ada@example.com phone +1 555 123 4567 postgres://u:pw@db/app',
    );
    expect(text).not.toContain('abc.def');
    expect(text).not.toContain('ada@example.com');
    expect(text).not.toContain('555');
    expect(text).not.toContain('postgres://');
  });
});
