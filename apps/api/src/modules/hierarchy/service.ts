import type { Db } from '@iwapp/db';
import type { UnitListResponse, UnitMembersResponse } from '@iwapp/shared';
import { AppError } from '../../errors.ts';
import type { Actor } from '../auth/index.ts';
import { assertAllowed } from '../policy/index.ts';
import { decodeCursor, encodeCursor } from './cursor.ts';
import * as repo from './repo.ts';

export interface Ctx {
  actor: Actor;
  requestId: string;
}

/** Every active unit. Any signed-in user may see the whole tree (ADR 0015). */
export async function listUnits(db: Db, ctx: Ctx): Promise<UnitListResponse> {
  assertAllowed(ctx.actor, 'unit.list');
  return { items: await repo.listUnits(db) };
}

/** A unit and one page of its members, basic details only (ADR 0015). */
export async function listUnitMembers(
  db: Db,
  ctx: Ctx,
  unitId: string,
  query: { limit: number; cursor?: string },
): Promise<UnitMembersResponse> {
  assertAllowed(ctx.actor, 'unit.members');
  const [unit] = await repo.listUnits(db, unitId);
  if (!unit) throw new AppError('not_found', 'UNIT_NOT_FOUND', 'No such unit.');

  const rows = await repo.listUnitMembers(
    db,
    unitId,
    query.limit,
    query.cursor ? decodeCursor(query.cursor) : undefined,
  );
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    unit,
    // Drop the sort-only `rank`; the schema would strip it anyway, but be explicit.
    items: page.map(({ personId, displayName, role }) => ({ personId, displayName, role })),
    nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null,
  };
}
