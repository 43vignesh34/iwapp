import { AppError } from '../../errors.ts';

/**
 * The unit-members cursor: base64url of the last row's sort key (role rank, display name,
 * person id). Opaque to clients, like the member-list cursor (ADR 0012).
 */
export interface UnitMembersCursor {
  rank: number;
  displayName: string;
  personId: string;
}

export function encodeCursor(row: UnitMembersCursor): string {
  return Buffer.from(JSON.stringify([row.rank, row.displayName, row.personId])).toString(
    'base64url',
  );
}

export function decodeCursor(cursor: string): UnitMembersCursor {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === 3 &&
      Number.isInteger(parsed[0]) &&
      typeof parsed[1] === 'string' &&
      typeof parsed[2] === 'string' &&
      /^[0-9a-f-]{36}$/.test(parsed[2])
    ) {
      return { rank: parsed[0] as number, displayName: parsed[1], personId: parsed[2] };
    }
  } catch {
    // fall through
  }
  throw new AppError('invalid', 'INVALID_CURSOR', 'Invalid cursor.');
}
