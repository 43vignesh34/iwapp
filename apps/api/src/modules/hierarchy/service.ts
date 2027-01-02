import type { Db, DbOrTx } from '@iwapp/db';
import type {
  ArchiveUnitBody,
  ArchiveUnitResponse,
  CreateUnitBody,
  HandoverBody,
  MoveUnitBody,
  UnitDetail,
  UnitKind,
  UnitListResponse,
  UnitMembersResponse,
} from '@iwapp/shared';
import { uniqueViolation } from '../../db-errors.ts';
import { AppError } from '../../errors.ts';
import { recordAudit } from '../audit/index.ts';
import type { Actor } from '../auth/index.ts';
import { addNotices } from '../notices/index.ts';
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
 * a time, so leading a BV means leaving the one they were in. Its leaders can't block that, but
 * each of them is told.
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
    if (left !== undefined) {
      await addNotices(tx, {
        recipientIds: (await repo.leadersOf(tx, left)).map((l) => l.personId),
        personId,
        fromUnitId: left,
        toUnitId: unit.id,
        by,
      });
    }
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

interface LeaderChange {
  old: string | null;
  new: string | null;
}

/** Counts a change of leaders as a change of the unit (its version goes up), and audits it. */
async function recordLeaderChange(
  tx: DbOrTx,
  ctx: Ctx,
  unit: { id: string; version: number },
  action: 'unit.addLeader' | 'unit.removeLeader' | 'unit.handover',
  leader: LeaderChange,
): Promise<void> {
  const by = ctx.actor.userId;
  if (!(await repo.updateUnitIfVersion(tx, unit.id, unit.version, {}, by))) throw versionMismatch();
  await recordAudit(tx, {
    actorId: by,
    action,
    entity: 'org_unit',
    entityId: unit.id,
    changes: { leader },
    requestId: ctx.requestId,
  });
}

const onlyLeader = (unitName: string) =>
  new AppError(
    'conflict',
    'ONLY_LEADER',
    `They are the only leader of ${unitName}. Add another leader first.`,
  );
const notALeader = () =>
  new AppError('not_found', 'NOT_A_LEADER', 'They are not a leader of this unit.');

/** Adds a leader: admins, the two posts, and leaders for units in their scope (ADR 0026). */
export async function addLeader(
  db: Db,
  ctx: Ctx,
  unitId: string,
  expectedVersion: number,
  personId: string,
): Promise<UnitDetail> {
  assertAllowed(ctx.actor, 'unit.leaders', { type: 'unit', id: unitId });
  return db.transaction(async (tx) => {
    await repo.lockHierarchy(tx);
    const unit = await unitToChange(tx, unitId, expectedVersion);
    await appoint(tx, ctx, unit, personId);
    await recordLeaderChange(tx, ctx, unit, 'unit.addLeader', { old: null, new: personId });
    return getUnit(tx, ctx, unitId);
  });
}

/** Removes a leader, who stays a member. Never the only one: a unit always has a leader. */
export async function removeLeader(
  db: Db,
  ctx: Ctx,
  unitId: string,
  expectedVersion: number,
  personId: string,
): Promise<UnitDetail> {
  assertAllowed(ctx.actor, 'unit.leaders', { type: 'unit', id: unitId });
  return db.transaction(async (tx) => {
    await repo.lockHierarchy(tx);
    const unit = await unitToChange(tx, unitId, expectedVersion);
    const leaders = await repo.leadersOf(tx, unitId);
    if (!leaders.some((l) => l.personId === personId)) throw notALeader();
    if (leaders.length === 1) throw onlyLeader(unit.name);
    const by = ctx.actor.userId;
    await repo.endLeader(tx, { personId, unitId, reason: 'Stepped down', by });
    await recordLeaderChange(tx, ctx, unit, 'unit.removeLeader', { old: personId, new: null });
    return getUnit(tx, ctx, unitId);
  });
}

/** One leader out, another in, in a single step: no gap, even for the only leader (journey 7). */
export async function handOver(
  db: Db,
  ctx: Ctx,
  unitId: string,
  expectedVersion: number,
  body: HandoverBody,
): Promise<UnitDetail> {
  assertAllowed(ctx.actor, 'unit.manage');
  return db.transaction(async (tx) => {
    await repo.lockHierarchy(tx);
    const unit = await unitToChange(tx, unitId, expectedVersion);
    // Checked before ending anything, or handing over to yourself would look fine.
    await assertCanLead(tx, body.toPersonId, unit.kind);
    const ended = await repo.endLeader(tx, {
      personId: body.fromPersonId,
      unitId,
      reason: 'Handed over',
      by: ctx.actor.userId,
    });
    if (!ended) throw notALeader();
    await appoint(tx, ctx, unit, body.toPersonId);
    await recordLeaderChange(tx, ctx, unit, 'unit.handover', {
      old: body.fromPersonId,
      new: body.toPersonId,
    });
    return getUnit(tx, ctx, unitId);
  });
}

/**
 * Ends everything a person leads, because their login is being disabled (ADR 0026). Refused if
 * they are any unit's only leader. Runs inside the caller's transaction, and must come before it
 * changes the login: the lock makes a simultaneous appointment wait, then see it disabled.
 */
export async function endLeaderships(tx: DbOrTx, ctx: Ctx, personId: string): Promise<void> {
  await repo.lockHierarchy(tx);
  for (const unit of await repo.unitsLedBy(tx, personId)) {
    if ((await repo.leadersOf(tx, unit.id)).length === 1) throw onlyLeader(unit.name);
    await repo.endLeader(tx, {
      personId,
      unitId: unit.id,
      reason: 'Login disabled',
      by: ctx.actor.userId,
    });
    await recordLeaderChange(tx, ctx, unit, 'unit.removeLeader', { old: personId, new: null });
  }
}

/** Archives one unit: its members and leaders leave it, and its history stays. */
async function archiveOne(tx: DbOrTx, ctx: Ctx, unit: repo.UnitRecord): Promise<void> {
  const by = ctx.actor.userId;
  const people = await repo.endAllMemberships(tx, unit.id, by);
  if (!(await repo.updateUnitIfVersion(tx, unit.id, unit.version, { active: false }, by))) {
    throw versionMismatch();
  }
  await recordAudit(tx, {
    actorId: by,
    action: 'unit.archive',
    entity: 'org_unit',
    entityId: unit.id,
    changes: { active: { old: true, new: false }, people: { old: people, new: 0 } },
    requestId: ctx.requestId,
  });
}

/**
 * A change just took a unit out of `parentId`. If that left the sector with no BVs, do what the
 * user answered: keep it or archive it. Archiving it may empty the circle, so ask the same about
 * that. With no answer yet, refuse: the whole transaction rolls back, and the app asks.
 * Returns the units it archived.
 */
async function settleEmptied(
  tx: DbOrTx,
  ctx: Ctx,
  parentId: string | null,
  answers: ArchiveUnitBody,
): Promise<repo.UnitRecord[]> {
  const parent = parentId ? await repo.findActiveUnit(tx, parentId) : undefined;
  if (!parent || (await repo.activeChildren(tx, parent.id)).length > 0) return [];
  const isSector = parent.kind === 'sector';
  const answer = isSector ? answers.emptySector : answers.emptyCircle;
  if (answer === undefined) {
    throw new AppError(
      'conflict',
      isSector ? 'SECTOR_WOULD_BE_EMPTY' : 'CIRCLE_WOULD_BE_EMPTY',
      `This leaves ${parent.name} with no ${isSector ? 'Bhakti Vrikshas' : 'sectors'}. Keep it or archive it?`,
    );
  }
  if (answer === 'keep') return [];
  await archiveOne(tx, ctx, parent);
  return [parent, ...(await settleEmptied(tx, ctx, parent.parentId, answers))];
}

/** Moves a BV to another sector, with its leaders and members. */
export async function moveUnit(
  db: Db,
  ctx: Ctx,
  unitId: string,
  expectedVersion: number,
  { parentId, ...answers }: MoveUnitBody,
): Promise<UnitDetail> {
  assertAllowed(ctx.actor, 'unit.manage');
  return db.transaction(async (tx) => {
    await repo.lockHierarchy(tx);
    const unit = await unitToChange(tx, unitId, expectedVersion);
    if (unit.kind !== 'bhakti_vriksha') {
      throw new AppError('invalid', 'ONLY_BV_MOVES', 'Only a Bhakti Vriksha can be moved.');
    }
    if (unit.parentId === parentId) return getUnit(tx, ctx, unitId); // already there
    await parentFor(tx, unit.kind, parentId);
    const by = ctx.actor.userId;
    if (!(await repo.updateUnitIfVersion(tx, unitId, expectedVersion, { parentId }, by))) {
      throw versionMismatch();
    }
    await recordAudit(tx, {
      actorId: by,
      action: 'unit.move',
      entity: 'org_unit',
      entityId: unitId,
      changes: { parentId: { old: unit.parentId, new: parentId } },
      requestId: ctx.requestId,
    });
    await settleEmptied(tx, ctx, unit.parentId, answers);
    return getUnit(tx, ctx, unitId);
  });
}

/** Archives a unit. A sector takes its BVs with it; a circle must have no sectors left. */
export async function archiveUnit(
  db: Db,
  ctx: Ctx,
  unitId: string,
  expectedVersion: number,
  answers: ArchiveUnitBody,
): Promise<ArchiveUnitResponse> {
  assertAllowed(ctx.actor, 'unit.manage');
  return db.transaction(async (tx) => {
    await repo.lockHierarchy(tx);
    const unit = await unitToChange(tx, unitId, expectedVersion);
    const children = await repo.activeChildren(tx, unitId);
    if (unit.kind === 'circle' && children.length > 0) {
      throw new AppError(
        'conflict',
        'CIRCLE_HAS_SECTORS',
        `${unit.name} still has sectors. Archive them first.`,
      );
    }
    const archived = [unit, ...children];
    for (const u of archived) await archiveOne(tx, ctx, u);
    archived.push(...(await settleEmptied(tx, ctx, unit.parentId, answers)));
    return { archived: archived.map(({ id, kind, name }) => ({ id, kind, name })) };
  });
}
