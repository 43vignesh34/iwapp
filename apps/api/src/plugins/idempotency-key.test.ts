import { describe, expect, it } from 'vitest';
import { isValidKey, requestHash } from './idempotency-key.ts';

describe('isValidKey', () => {
  it('accepts a UUID and other printable keys', () => {
    expect(isValidKey('0193b2c4-7d1e-7a00-9c3f-2b8e5f0a1d77')).toBe(true);
    expect(isValidKey('retry_42:abc')).toBe(true);
  });

  it('refuses empty, too long, spaces and non-ASCII', () => {
    expect(isValidKey('')).toBe(false);
    expect(isValidKey('x'.repeat(256))).toBe(false);
    expect(isValidKey('has space')).toBe(false);
    expect(isValidKey('कृष्ण')).toBe(false);
  });
});

describe('requestHash', () => {
  const body = { personId: 'p1', email: 'a@b.c', isAdmin: false };

  it('is the same for the same body in any key order', () => {
    const reordered = { isAdmin: false, email: 'a@b.c', personId: 'p1' };
    expect(requestHash('POST', '/api/v1/users', body)).toBe(
      requestHash('POST', '/api/v1/users', reordered),
    );
  });

  it('differs when the body, path or method differs', () => {
    const base = requestHash('POST', '/api/v1/users', body);
    expect(requestHash('POST', '/api/v1/users', { ...body, email: 'x@b.c' })).not.toBe(base);
    expect(requestHash('POST', '/api/v1/members', body)).not.toBe(base);
    expect(requestHash('PUT', '/api/v1/users', body)).not.toBe(base);
  });

  it('handles nested objects and a missing body', () => {
    expect(requestHash('POST', '/x', { a: { b: 1, c: 2 } })).toBe(
      requestHash('POST', '/x', { a: { c: 2, b: 1 } }),
    );
    expect(requestHash('POST', '/x', undefined)).toBe(requestHash('POST', '/x', null));
  });
});
