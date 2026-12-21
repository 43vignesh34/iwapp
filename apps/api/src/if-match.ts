import { AppError } from './errors.ts';

/**
 * `If-Match: "7"` (or `7`, or `W/"7"`) → 7. Writes must say which version they're changing
 * (spec §7, ADR 0012). Missing → 428; not a version number → 400.
 */
export function expectedVersion(header: string | undefined): number {
  if (!header) {
    throw new AppError(
      'precondition_required',
      'IF_MATCH_REQUIRED',
      'Send If-Match with the version you are editing.',
    );
  }
  const match = /^(?:W\/)?"?(\d+)"?$/.exec(header.trim());
  if (!match?.[1])
    throw new AppError('invalid', 'INVALID_IF_MATCH', 'If-Match must be a version number.');
  return Number(match[1]);
}

/** The ETag for a row at this version, the value a later If-Match sends back. */
export const etagOf = (version: number) => `"${String(version)}"`;
