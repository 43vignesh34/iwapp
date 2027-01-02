import type { Db, DbOrTx } from '@iwapp/db';
import type {
  InviteUserBody,
  MemberLoginResponse,
  UserDetail,
  UserListQuery,
  UserListResponse,
} from '@iwapp/shared';
import { uniqueViolation } from '../../db-errors.ts';
import { AppError } from '../../errors.ts';
import { recordAudit } from '../audit/index.ts';
import { revokeAllForUser, type Actor } from '../auth/index.ts';
import { activeUnitIdsOf, endLeaderships } from '../hierarchy/index.ts';
import { decodeCursor, encodeCursor } from '../members/index.ts';
import { assertAllowed, type PersonResource } from '../policy/index.ts';
import { classifySearch } from '../members/index.ts';
import * as repo from './repo.ts';

interface Ctx {
  actor: Actor;
  requestId: string;
}

type Row = Awaited<ReturnType<typeof repo.listUsers>>[number];
const toSummary = (row: Row) => ({
  id: row.id,
  personId: row.personId,
  displayName: row.displayName,
  email: row.email,
  isAdmin: row.isAdmin,
  status: row.status,
  lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
});

async function personResource(db: DbOrTx, personId: string): Promise<PersonResource> {
  return { type: 'person', id: personId, unitIds: await activeUnitIdsOf(db, personId) };
}

async function loadRow(db: DbOrTx, userId: string) {
  const row = await repo.getUserById(db, userId);
  if (!row) throw new AppError('not_found', 'USER_NOT_FOUND', 'No such user.');
  return row;
}

async function loadDetail(db: DbOrTx, userId: string): Promise<UserDetail> {
  const row = await loadRow(db, userId);
  return {
    ...toSummary(row),
    createdAt: row.createdAt.toISOString(),
    locality: row.locality,
    version: row.version,
  };
}

const versionMismatch = () =>
  new AppError(
    'precondition_failed',
    'VERSION_MISMATCH',
    'Someone else changed this login. Reload and try again.',
  );

/** Logins in the actor's scope (all of them, for admins), one page at a time (ADR 0017). */
export async function listUsers(db: Db, ctx: Ctx, query: UserListQuery): Promise<UserListResponse> {
  assertAllowed(ctx.actor, 'user.list');
  const rows = await repo.listUsers(db, {
    scopeUnitIds: ctx.actor.isAdmin ? null : [...ctx.actor.scopeUnitIds],
    search: query.q ? classifySearch(query.q) : undefined,
    limit: query.limit,
    after: query.cursor ? decodeCursor(query.cursor) : undefined,
  });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map(toSummary),
    nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null,
  };
}

/** One login, for its detail page. Admins: any. Leaders: logins of people in their scope. */
export async function getUser(db: Db, ctx: Ctx, userId: string): Promise<UserDetail> {
  // Members can't use the Users screen at all: refuse before revealing whether the id exists.
  assertAllowed(ctx.actor, 'user.list');
  const detail = await loadDetail(db, userId);
  // Out of scope → 403, not 404, as for members (ADR 0012).
  assertAllowed(ctx.actor, 'user.view', await personResource(db, detail.personId));
  return detail;
}

/** A member's login, for their profile; null if they have none (ADR 0030). Same scope as above. */
export async function getMemberLogin(
  db: Db,
  ctx: Ctx,
  personId: string,
): Promise<MemberLoginResponse> {
  assertAllowed(ctx.actor, 'user.list');
  if (!(await repo.personExists(db, personId))) {
    throw new AppError('not_found', 'PERSON_NOT_FOUND', 'No such person.');
  }
  assertAllowed(ctx.actor, 'user.view', await personResource(db, personId));
  const id = await repo.findLoginId(db, personId);
  return { login: id ? await loadDetail(db, id) : null };
}

/**
 * Adds a login for an existing member (ADR 0003, 0017): an `invited` app_user, activated by their
 * first Google sign-in with this email. Leaders may add logins for people in their scope; only
 * admins may make the login an admin.
 */
export async function inviteUser(db: Db, ctx: Ctx, body: InviteUserBody): Promise<UserDetail> {
  assertAllowed(ctx.actor, 'user.list');
  return db.transaction(async (tx) => {
    if (!(await repo.personExists(tx, body.personId))) {
      throw new AppError('not_found', 'PERSON_NOT_FOUND', 'No such person.');
    }
    assertAllowed(ctx.actor, 'user.invite', await personResource(tx, body.personId));
    if (body.isAdmin) assertAllowed(ctx.actor, 'user.grantAdmin');
    return loadDetail(tx, await addLogin(tx, ctx, body));
  });
}

/**
 * Adds the `invited` login and its audit row, and returns its id. No permission check: the caller
 * has decided that this actor may (inviting above, or approving an account request, ADR 0025).
 */
export async function addLogin(tx: DbOrTx, ctx: Ctx, body: InviteUserBody): Promise<string> {
  let row;
  try {
    row = await repo.insertInvite(tx, { ...body, createdBy: ctx.actor.userId });
  } catch (error) {
    // Let the database's unique indexes be the source of truth (no check-then-insert race).
    const constraint = uniqueViolation(error);
    if (constraint === 'app_user_email_key') {
      throw new AppError('conflict', 'EMAIL_TAKEN', 'Someone already has this email.');
    }
    if (constraint === 'app_user_person_id_key') {
      throw new AppError('conflict', 'PERSON_HAS_ACCOUNT', 'This person already has a login.');
    }
    throw error;
  }
  await recordAudit(tx, {
    actorId: ctx.actor.userId,
    action: 'user.invite',
    entity: 'app_user',
    entityId: row.id,
    changes: { email: { old: null, new: body.email }, isAdmin: { old: null, new: body.isAdmin } },
    requestId: ctx.requestId,
  });
  return row.id;
}

/**
 * Switches a login off or on again (ADR 0018). Same scope as adding one; an admin's login needs
 * an admin; nobody changes their own. Disabling also signs the user out everywhere, and ends what
 * they lead; a unit's only leader can't be disabled (ADR 0026). It all commits together or not at
 * all.
 */
async function changeStatus(
  db: Db,
  ctx: Ctx,
  userId: string,
  expectedVersion: number,
  to: 'disable' | 'enable',
): Promise<UserDetail> {
  // Members can't use the Users screen at all: refuse before revealing whether the id exists.
  assertAllowed(ctx.actor, 'user.list');
  return db.transaction(async (tx) => {
    const before = await loadRow(tx, userId);
    assertAllowed(ctx.actor, 'user.disable', await personResource(tx, before.personId));
    if (before.isAdmin) assertAllowed(ctx.actor, 'user.grantAdmin');
    // A business rule, not a permission, so it binds admins too: the last admin can't lock
    // everyone out.
    if (before.id === ctx.actor.userId) {
      throw new AppError('conflict', 'CANNOT_DISABLE_SELF', 'You cannot change your own login.');
    }
    if (before.version !== expectedVersion) throw versionMismatch();
    if (to === 'disable' && before.status === 'disabled') {
      throw new AppError('conflict', 'USER_ALREADY_DISABLED', 'This login is already disabled.');
    }
    if (to === 'enable' && before.status !== 'disabled') {
      throw new AppError('conflict', 'USER_NOT_DISABLED', 'This login is not disabled.');
    }

    if (to === 'disable') await endLeaderships(tx, ctx, before.personId);

    const status = to === 'disable' ? 'disabled' : before.hasSignedIn ? 'active' : 'invited';
    // The WHERE version check makes two simultaneous clicks give one 200 and one 412.
    const updated = await repo.setStatusIfVersion(tx, {
      id: userId,
      expectedVersion,
      status,
      updatedBy: ctx.actor.userId,
    });
    if (!updated) throw versionMismatch();
    if (to === 'disable') await revokeAllForUser(tx, userId);
    await recordAudit(tx, {
      actorId: ctx.actor.userId,
      action: `user.${to}`,
      entity: 'app_user',
      entityId: userId,
      changes: { status: { old: before.status, new: status } },
      requestId: ctx.requestId,
    });
    return loadDetail(tx, userId);
  });
}

export const disableUser = (db: Db, ctx: Ctx, userId: string, expectedVersion: number) =>
  changeStatus(db, ctx, userId, expectedVersion, 'disable');

export const enableUser = (db: Db, ctx: Ctx, userId: string, expectedVersion: number) =>
  changeStatus(db, ctx, userId, expectedVersion, 'enable');
