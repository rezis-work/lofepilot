import { describe, expect, it } from 'vitest';
import { requestInstance, resolveRequestId } from '../src/request-id.js';

describe('resolveRequestId', () => {
  it('keeps a safe caller-supplied id', () => {
    expect(resolveRequestId('client-123')).toBe('client-123');
    expect(resolveRequestId(['req_1', 'ignored'])).toBe('req_1');
  });

  it('replaces a missing or unsafe id', () => {
    expect(resolveRequestId(undefined, () => 'generated')).toBe('generated');
    expect(resolveRequestId('bad id', () => 'generated')).toBe('generated');
    expect(resolveRequestId('line\nbreak', () => 'generated')).toBe('generated');
    expect(resolveRequestId('../etc/passwd', () => 'generated')).toBe('generated');
    expect(resolveRequestId('a'.repeat(129), () => 'generated')).toBe('generated');
  });
});

describe('requestInstance', () => {
  it('drops the query string', () => {
    expect(requestInstance('/missing?token=secret')).toBe('/missing');
    expect(requestInstance(undefined)).toBeUndefined();
  });
});
