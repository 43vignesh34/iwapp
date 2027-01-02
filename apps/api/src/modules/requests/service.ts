import type { Db, DbOrTx } from '@iwapp/db';
import {
  PRIVACY_NOTICE_VERSION,
  type AccountRequestListQuery,
  type AccountRequestListResponse,
  type ApplicantState,
  type ApproveAccountRequestBody,
  type ApproveAccountRequestResponse,
  type SubmitAccountRequestBody,
} from '@iwapp/shared';
import { uniqueViolation } from '../../db-errors.ts';
import { AppError } from '../../errors.ts';
import { recordAudit } from '../audit/index.ts';
import { findUserByEmail, type Actor } from '../auth/index.ts';
import { addPerson, assertLinkable, recordRequestConsent } from '../members/index.ts';
import { assertAllowed } from '../policy/index.ts';
import { addLogin } from '../users/index.ts';
import * as repo from './repo.ts';

interface Ctx {
  actor: Actor;
  requestId: string;
}

/** The audit row never holds the person's name or email: a request may be forgotten (ADR 0028). */
async function audit(
  tx: DbOrTx,
  entry: { actorId: string | null; verb: string; id: string; requestId: string; personId?: string },
): Promise<void> {
  await recordAudit(tx, {
    actorId: entry.actorId,
    action: `accountRequest.${entry.verb}`,
    entity: 'account_request',
    entityId: entry.id,
    ...(entry.personId ? { changes: { personId: { old: null, new: entry.personId } } } : {}),
    requestId: entry.requestId,
  });
}

/* ---- The person asking. `email` is proved by Google, and is all we know about them. ---- */

export async function applicantState(db: Db, email: string): Promise<ApplicantState> {
  const [login, pending, bhaktiVrikshas] = await Promise.all([
    findUserByEmail(db, email),
    repo.hasOpenRequest(db, email),
    repo.activeBvs(db),
  ]);
  return { email, status: login ? 'has_login' : pending ? 'pending' : 'none', bhaktiVrikshas };
}

/** Asks for access. One open request per email; the unique index decides, not a check first. */
export async function submitRequest(
  db: Db,
  email: string,
  requestId: string,
  body: SubmitAccountRequestBody,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (await findUserByEmail(tx, email)) {
      throw new AppError('conflict', 'HAS_LOGIN', 'You already have access. Sign in again.');
    }
    if (body.unitId && !(await repo.activeBvs(tx)).some((bv) => bv.id === body.unitId)) {
      throw new AppError('not_found', 'UNIT_NOT_FOUND', 'That Bhakti Vriksha no longer exists.');
    }
    let id;
    try {
      id = await repo.insertRequest(tx, {
        email,
        name: body.name,
        locality: body.locality,
        unitId: body.unitId,
        noticeVersion: PRIVACY_NOTICE_VERSION,
      });
    } catch (error) {
      if (uniqueViolation(error) === 'account_request_email_key') {
        throw new AppError('conflict', 'REQUEST_PENDING', 'Your request is already waiting.');
      }
      throw error;
    }
    await audit(tx, { actorId: null, verb: 'create', id, requestId });
  });
}

export async function withdrawRequest(db: Db, email: string, requestId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const id = await repo.deleteRequestOf(tx, email);
    if (!id) throw new AppError('not_found', 'REQUEST_NOT_FOUND', 'You have no open request.');
    await audit(tx, { actorId: null, verb: 'withdraw', id, requestId });
  });
}

/* ---- The people who answer. ---- */

/** Requests this actor may answer. Only admins and the two posts see those with no BV. */
export async function listRequests(
  db: Db,
  ctx: Ctx,
  query: AccountRequestListQuery,
): Promise<AccountRequestListResponse> {
  const { actor } = ctx;
  assertAllowed(actor, 'accountRequest.list');
  const units = actor.isAdmin || actor.holdsPost ? null : [...actor.scopeUnitIds];
  const [rows, total] = await Promise.all([
    repo.listRequests(db, { units, limit: query.limit, after: query.cursor }),
    repo.countRequests(db, units),
  ]);
  const page = rows.slice(0, query.limit);
  return {
    items: page.map((r) => ({
      id: r.id,
      name: r.name,
      locality: r.locality,
      email: r.email,
      bhaktiVriksha: r.unitId && r.unitName ? { id: r.unitId, name: r.unitName } : null,
      requestedAt: r.requestedAt.toISOString(),
    })),
    nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    total,
  };
}

/** Locks the request and checks that this actor may answer it. */
async function requestToAnswer(tx: DbOrTx, ctx: Ctx, id: string) {
  // Members can't answer any: refuse before revealing whether the id exists.
  assertAllowed(ctx.actor, 'accountRequest.list');
  const request = await repo.lockRequest(tx, id);
  if (!request) {
    throw new AppError(
      'not_found',
      'REQUEST_NOT_FOUND',
      'This request was already answered or withdrawn.',
    );
  }
  assertAllowed(
    ctx.actor,
    'accountRequest.answer',
    request.unitId ? { type: 'unit', id: request.unitId } : undefined,
  );
  return request;
}

/**
 * Approves: a login with the Member role, for an existing member or a new one, plus the consent
 * they gave with the request. The request is then deleted. All of it commits together or not at all.
 */
export async function approveRequest(
  db: Db,
  ctx: Ctx,
  id: string,
  body: ApproveAccountRequestBody,
): Promise<ApproveAccountRequestResponse> {
  return db.transaction(async (tx) => {
    const request = await requestToAnswer(tx, ctx, id);
    let { personId } = body;
    if (personId) {
      await assertLinkable(tx, ctx, personId);
    } else {
      const { name, locality, unitId } = request;
      const unit = unitId ? { id: unitId, kind: 'bhakti_vriksha' as const } : undefined;
      const values = { legalName: name, displayName: name, locality };
      personId = (await addPerson(tx, ctx, values, unit)).id;
    }
    const userId = await addLogin(tx, ctx, { personId, email: request.email, isAdmin: false });
    await recordRequestConsent(tx, ctx, {
      personId,
      userId,
      noticeVersion: request.noticeVersion,
      agreedAt: request.agreedAt,
    });
    await repo.deleteRequest(tx, id);
    await audit(tx, {
      actorId: ctx.actor.userId,
      verb: 'approve',
      id,
      requestId: ctx.requestId,
      personId,
    });
    return { personId, userId };
  });
}

/** Declines: the request is deleted, and nothing about the person is kept (ADR 0028). */
export async function declineRequest(db: Db, ctx: Ctx, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    await requestToAnswer(tx, ctx, id);
    await repo.deleteRequest(tx, id);
    await audit(tx, {
      actorId: ctx.actor.userId,
      verb: 'decline',
      id,
      requestId: ctx.requestId,
    });
  });
}
