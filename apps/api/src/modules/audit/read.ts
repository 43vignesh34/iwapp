import type { Db } from '@iwapp/db';
import type { AuditListQuery, AuditListResponse } from '@iwapp/shared';
import { AppError } from '../../errors.ts';
import type { Actor } from '../auth/index.ts';
import { assertAllowed } from '../policy/index.ts';
import * as repo from './repo.ts';

const encode = (row: { at: Date; id: string }) =>
  Buffer.from(JSON.stringify([row.at.toISOString(), row.id])).toString('base64url');

function decode(cursor: string): { at: string; id: string } {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      typeof parsed[0] === 'string' &&
      !Number.isNaN(Date.parse(parsed[0])) &&
      typeof parsed[1] === 'string' &&
      /^[0-9a-f-]{36}$/.test(parsed[1])
    ) {
      return { at: parsed[0], id: parsed[1] };
    }
  } catch {
    // fall through
  }
  throw new AppError('invalid', 'INVALID_CURSOR', 'Invalid cursor.');
}

/** The audit log, for admins only (spec §6: "readable only by admins"). */
export async function listAuditEntries(
  db: Db,
  ctx: { actor: Actor },
  query: AuditListQuery,
): Promise<AuditListResponse> {
  assertAllowed(ctx.actor, 'audit.list');
  const rows = await repo.listAudit(db, {
    entityId: query.entityId,
    limit: query.limit,
    before: query.cursor ? decode(query.cursor) : undefined,
  });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map((r) => ({
      id: r.id,
      at: r.at.toISOString(),
      actor: r.actorId ? { userId: r.actorId, displayName: r.actorName ?? 'Unknown' } : null,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      changes: r.changes ?? null,
      requestId: r.requestId,
    })),
    nextCursor: rows.length > query.limit && last ? encode(last) : null,
  };
}
