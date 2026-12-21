import type { Db, DbOrTx } from '@iwapp/db';
import type { InviteUserBody, UserDetail, UserListQuery, UserListResponse } from '@iwapp/shared';
import { AppError } from '../../errors.ts';
import { recordAudit } from '../audit/index.ts';
import type { Actor } from '../auth/index.ts';
import { activeUnitIdsOf } from '../hierarchy/index.ts';
import { decodeCursor, encodeCursor } from '../members/index.ts';
import { assertAllowed, type PersonResource } from '../policy/index.ts';
import { classifySearch } from './domain/search.ts';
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

async function loadDetail(db: DbOrTx, userId: string): Promise<UserDetail> {
  const row = await repo.getUserById(db, userId);
  if (!row) throw new AppError('not_found', 'USER_NOT_FOUND', 'No such user.');
  return { ...toSummary(row), createdAt: row.createdAt.toISOString(), locality: row.locality };
}

/** Postgres unique_violation, and which constraint fired. */
function uniqueViolation(error: unknown): string | undefined {
  const cause = (error as { cause?: { code?: string; constraint?: string } }).cause;
  return cause?.code === '23505' ? cause.constraint : undefined;
}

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
    return loadDetail(tx, row.id);
  });
}
