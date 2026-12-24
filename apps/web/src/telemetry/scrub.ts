/**
 * Removes query strings and fragments from every URL in a telemetry item, at any depth, before it
 * leaves the browser (spec §6: logs never hold contact details). A search like `?q=98450…` holds a
 * phone number; paths only hold opaque UUIDs, so they stay.
 */
export function scrub<T>(value: T): T {
  if (typeof value === 'string') return stripQuery(value) as T;
  if (Array.isArray(value)) return value.map((v: unknown) => scrub(v)) as T;
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, scrub(v)]),
    ) as T;
  }
  return value;
}

const URLISH = /^(https?:\/\/|\/)[^\s]*[?#]/;

/** "https://x/members?q=98450#top" → "https://x/members". Other strings unchanged. */
export function stripQuery(text: string): string {
  return URLISH.test(text) ? (text.split(/[?#]/)[0] ?? text) : text;
}
