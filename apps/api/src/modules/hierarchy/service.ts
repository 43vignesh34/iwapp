import type { Db, DbOrTx } from '@iwapp/db';
import type {
  CreateUnitBody,
  UnitDetail,
  UnitKind,
  UnitListResponse,
  UnitMembersResponse,
} from '@iwapp/shared';
import { uniqueViolation } from '../../db-errors.ts';
import { AppError } from '../../errors.ts';
import { recordAudit } from '../audit/index.ts';
import type { Actor } from '../auth/index.ts';
import { assertAllowed, authorize } from '../policy/index.ts';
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

const unitNotFound = () => new AppError('not_found', 'UNIT_NOT_FOUND', 'No such unit.');
const versionMismatch = () =>
  new AppError(
    'precondition_failed',
    'VERSION_MISMATCH',
    'Someone else changed this unit. Reload and try again.',
  );

/** One unit, its leaders, and what this viewer may do to it. Open to all, like the lists. */
export async function getUnit(db: DbOrTx, ctx: Ctx, unitId: string): Promise<UnitDetail> {
  assertAllowed(ctx.actor, 'unit.list');
  const [summary] = await repo.listUnits(db, unitId);
  const unit = await repo.findActiveUnit(db, unitId);
  if (!summary || !unit) throw unitNotFound();
  return {
    ...summary,
    version: unit.version,
    leaders: await repo.leadersOf(db, unitId),
    can: {
      manage: authorize(ctx.actor, 'unit.manage'),
      leaders: authorize(ctx.actor, 'unit.leaders', { type: 'unit', id: unitId }),
    },
  };
}

/** Loads a unit to change it, at the version the client read. Call after lockHierarchy. */
async function unitToChange(
  tx: DbOrTx,
  unitId: string,
  expectedVersion: number,
): Promise<repo.UnitRecord> {
  const unit = await repo.findActiveUnit(tx, unitId);
  if (!unit) throw unitNotFound();
  if (unit.version !== expectedVersion) throw versionMismatch();
  return unit;
}

/** Runs a write that sets a unit's name; the unique index decides if it's taken (no race). */
async function withFreeName<T>(name: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (uniqueViolation(error) === 'org_unit_active_name_key') {
      throw new AppError('conflict', 'UNIT_NAME_TAKEN', `The name "${name}" is already taken.`);
    }
    throw error;
  }
}

/** May this person lead a unit of this kind? (ADR 0026) */
async function assertCanLead(tx: DbOrTx, personId: string, kind: UnitKind): Promise<void> {
  const found = await repo.leaderCheck(tx, personId, kind);
  if (!found) throw new AppError('not_found', 'PERSON_NOT_FOUND', 'No such person.');
  if (found.archived) {
    throw new AppError('conflict', 'LEADER_ARCHIVED', 'This member is archived.');
  }
  if (found.login === 'disabled') {
    throw new AppError('conflict', 'LEADER_LOGIN_DISABLED', 'Enable their login first.');
  }
  // `active` means they have signed in at least once; `invited` means they haven't yet.
  if (found.login !== 'active') {
    throw new AppError(
      'conflict',
      'LEADER_NEVER_SIGNED_IN',
      'A leader must have signed in to the app at least once.',
    );
  }
  if (found.leads) {
    throw new AppError('conflict', 'ALREADY_LEADS', `They already lead ${found.leads}.`);
  }
}

/**
 * Makes someone a leader of a unit. A BV's leader is also its member, and a person is in one BV at
 * a time, so leading a BV means leaving the one they were in. Its leaders can't block that.
 */
async function appoint(
  tx: DbOrTx,
  ctx: Ctx,
  unit: { id: string; kind: UnitKind },
  personId: string,
): Promise<void> {
  await assertCanLead(tx, personId, unit.kind);
  const by = ctx.actor.userId;
  if (unit.kind === 'bhakti_vriksha') {
    const left = await repo.leaveOtherBv(tx, { personId, stayIn: unit.id, by });
    if (!(await repo.isMemberOf(tx, personId, unit.id))) {
      await repo.addUnitMember(tx, { personId, unitId: unit.id, unitKind: unit.kind, by });
      // On the person, so it shows in their history: their BV changed.
      await recordAudit(tx, {
        actorId: by,
        action: 'member.changeBv',
        entity: 'person',
        entityId: personId,
        changes: { unitId: { old: left ?? null, new: unit.id } },
        requestId: ctx.requestId,
      });
    }
  }
  await repo.addLeader(tx, { personId, unitId: unit.id, unitKind: unit.kind, by });
}

const PARENT_KIND = { circle: undefined, sector: 'circle', bhakti_vriksha: 'sector' } as const;

/** The circle or sector a unit goes into: it must be active and one level up. */
async function parentFor(tx: DbOrTx, kind: UnitKind, parentId: string | undefined) {
  if (parentId === undefined) return undefined;
  const parent = await repo.findActiveUnit(tx, parentId);
  if (!parent) {
    throw new AppError('not_found', 'PARENT_NOT_FOUND', 'No such circle or sector.');
  }
  if (parent.kind !== PARENT_KIND[kind]) {
    throw new AppError(
      'invalid',
      'WRONG_PARENT_KIND',
      'A sector goes in a circle, and a Bhakti Vriksha in a sector.',
    );
  }
  return parent;
}

/** Creates a unit together with its first leader, or nothing at all (journey 1). */
export async function createUnit(db: Db, ctx: Ctx, body: CreateUnitBody): Promise<UnitDetail> {
  assertAllowed(ctx.actor, 'unit.manage');
  return db.transaction(async (tx) => {
    await repo.lockHierarchy(tx);
    const parent = await parentFor(tx, body.kind, body.parentId);
    const { id } = await withFreeName(body.name, () =>
      repo.insertUnit(tx, { kind: body.kind, name: body.name, parent, by: ctx.actor.userId }),
    );
    await appoint(tx, ctx, { id, kind: body.kind }, body.leaderId);
    await recordAudit(tx, {
      actorId: ctx.actor.userId,
      action: 'unit.create',
      entity: 'org_unit',
      entityId: id,
      changes: {
        kind: { old: null, new: body.kind },
        name: { old: null, new: body.name },
        parentId: { old: null, new: body.parentId ?? null },
        leader: { old: null, new: body.leaderId },
      },
      requestId: ctx.requestId,
    });
    return getUnit(tx, ctx, id);
  });
}

export async function renameUnit(
  db: Db,
  ctx: Ctx,
  unitId: string,
  expectedVersion: number,
  name: string,
): Promise<UnitDetail> {
  assertAllowed(ctx.actor, 'unit.manage');
  return db.transaction(async (tx) => {
    await repo.lockHierarchy(tx);
    const unit = await unitToChange(tx, unitId, expectedVersion);
    if (unit.name === name) return getUnit(tx, ctx, unitId); // nothing to change, nothing to log
    const updated = await withFreeName(name, () =>
      repo.updateUnitIfVersion(tx, unitId, expectedVersion, { name }, ctx.actor.userId),
    );
    if (!updated) throw versionMismatch();
    await recordAudit(tx, {
      actorId: ctx.actor.userId,
      action: 'unit.rename',
      entity: 'org_unit',
      entityId: unitId,
      changes: { name: { old: unit.name, new: name } },
      requestId: ctx.requestId,
    });
    return getUnit(tx, ctx, unitId);
  });
}
