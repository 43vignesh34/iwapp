import type { Db } from '@iwapp/db';
import {
  PRIVACY_NOTICE_VERSION,
  type AddChildBody,
  type ChildListResponse,
  type MemberDetail,
} from '@iwapp/shared';
import { AppError } from '../../errors.ts';
import { leadersOf } from '../hierarchy/index.ts';
import { addNotices } from '../notices/index.ts';
import { assertAllowed } from '../policy/index.ts';
import { isMinor } from './domain/minor.ts';
import * as repo from './repo.ts';
import { addPerson, auditPrivacy, notAChild, resourceOf, toDetail, today } from './service.ts';
import type { Ctx } from './service.ts';

/** The under-18s the actor is the guardian of (ADR 0031). */
export async function listChildren(db: Db, ctx: Ctx): Promise<ChildListResponse> {
  assertAllowed(ctx.actor, 'child.own');
  const rows = await repo.wardsOf(db, ctx.actor.personId);
  return {
    items: rows
      .filter((r) => isMinor(r.dob, r.birthYear, today()))
      .map(({ id, displayName, bhaktiVriksha }) => ({ id, displayName, bhaktiVriksha })),
  };
}

/**
 * A parent adds their own child (ADR 0031), with no approval: into the parent's BV, with the
 * parent as guardian and the parent's consent. The BV's leaders are told. It all commits together.
 */
export async function addChild(db: Db, ctx: Ctx, body: AddChildBody): Promise<MemberDetail> {
  const { actor } = ctx;
  assertAllowed(actor, 'child.own');
  const { name, dob } = body;
  if (dob > today()) {
    throw new AppError('invalid', 'DOB_IN_FUTURE', 'The date of birth is in the future.');
  }
  if (!isMinor(dob, null, today())) throw notAChild();

  const parent = await repo.findPerson(db, actor.personId);
  if (!parent || isMinor(parent.dob, parent.birthYear, today())) {
    throw new AppError('invalid', 'GUARDIAN_INVALID', 'Only an adult can add a child.');
  }
  const bv = (await repo.unitsOf(db, parent.id)).find(
    (u) => u.kind === 'bhakti_vriksha' && u.role === 'member',
  );
  const birthYear = Number(dob.slice(0, 4));
  if (!body.addAnyway) {
    const guardianId = parent.id;
    const like = await repo.findSimilarChild(db, { name, birthYear, guardianId, unitId: bv?.id });
    if (like) {
      // Names and BVs only, which every signed-in user may see (ADR 0015).
      const where = like.bhaktiVriksha ? ` in ${like.bhaktiVriksha}` : '';
      throw new AppError(
        'conflict',
        'CHILD_MAY_EXIST',
        `${like.displayName} is already here${where}. Is this the same child?`,
      );
    }
  }

  const row = await db.transaction(async (tx) => {
    const child = await addPerson(
      tx,
      ctx,
      {
        legalName: name,
        displayName: name,
        locality: parent.locality,
        dob,
        birthYear,
        guardianPersonId: parent.id,
      },
      bv,
    );
    const consent = { method: 'guardian', noticeVersion: PRIVACY_NOTICE_VERSION } as const;
    await repo.insertConsent(tx, { personId: child.id, ...consent, by: actor.userId });
    await auditPrivacy(tx, ctx, child.id, 'consent.give', { consent: { old: null, new: consent } });
    if (bv) {
      const leaders = (await leadersOf(tx, bv.id)).map((l) => l.personId);
      await addNotices(tx, {
        recipientIds: leaders.filter((id) => id !== parent.id),
        personId: child.id,
        toUnitId: bv.id,
        by: actor.userId,
      });
    }
    return child;
  });
  return toDetail(db, ctx, row, resourceOf(row, bv ? [bv.id] : []));
}
