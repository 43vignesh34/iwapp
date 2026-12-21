import { createHash } from 'node:crypto';

/** 1–255 printable ASCII characters, no spaces. A UUID is the usual choice (ADR 0019). */
export const isValidKey = (key: string) => /^[\x21-\x7e]{1,255}$/.test(key);

/** JSON with object keys sorted at every level, so `{a,b}` and `{b,a}` hash the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  // No body hashes like `null` (JSON.stringify(undefined) gives undefined, not a string).
  if (value === undefined) return 'null';
  return JSON.stringify(value);
}

/**
 * What makes two requests "the same request": method, path and body. A retry hashes the same;
 * a different request sent with a reused key doesn't (→ 422).
 */
export function requestHash(method: string, url: string, body: unknown): string {
  return createHash('sha256')
    .update(`${method} ${url}\n${canonical(body)}`)
    .digest('hex');
}
