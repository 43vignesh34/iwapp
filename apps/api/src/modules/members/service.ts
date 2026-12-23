import type { Db } from '@iwapp/db';
import type { MemberDetail, MemberListResponse, UpdateMemberBody } from '@iwapp/shared';
import { AppError } from '../../errors.ts';
import { diffFields, recordAudit } from '../audit/index.ts';
import type { Actor } from '../auth/index.ts';
import { activeUnitIdsOf } from '../hierarchy/index.ts';
import { assertAllowed, authorize, type PersonResource } from '../policy/index.ts';
import { decodeCursor, encodeCursor } from './cursor.ts';
import { normalizePhone } from './domain/phone.ts';
import { leaderOnlyFieldsIn, resolveBirth, type BirthProblem } from './domain/profile.ts';
import * as repo from './repo.ts';

export interface Ctx {
  actor: Actor;
  requestId: string;
}

/** Members in the actor's scope (everyone, for admins), one page at a time. */
export async function listMembers(
  db: Db,
  ctx: Ctx,
  query: { q?: string; limit: number; cursor?: string },
): Promise<MemberListResponse> {
  assertAllowed(ctx.actor, 'member.list');
  const rows = await repo.listMembers(db, {
    scopeUnitIds: ctx.actor.isAdmin ? null : [...ctx.actor.scopeUnitIds],
    q: query.q,
    limit: query.limit,
    after: query.cursor ? decodeCursor(query.cursor) : undefined,
  });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page,
    nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null,
  };
}

async function loadPersonResource(db: Db, id: string) {
  const row = await repo.findPerson(db, id);
  if (!row) throw new AppError('not_found', 'MEMBER_NOT_FOUND', 'No such member.');
  const resource: PersonResource = { type: 'person', id, unitIds: await activeUnitIdsOf(db, id) };
  return { row, resource };
}

/** What this actor may change on this profile, from the same rules the API enforces. */
function editableBy(ctx: Ctx, resource: PersonResource): MemberDetail['editable'] {
  if (authorize(ctx.actor, 'member.updateAll', resource)) return 'all';
  if (authorize(ctx.actor, 'member.update', resource)) return 'own';
  return 'none';
}

async function toDetail(
  db: Db,
  ctx: Ctx,
  row: NonNullable<Awaited<ReturnType<typeof repo.findPerson>>>,
  resource: PersonResource,
) {
  const detail: MemberDetail = {
    id: row.id,
    legalName: row.legalName,
    displayName: row.displayName,
    locality: row.locality,
    email: row.email ?? null,
    phoneE164: row.phoneE164 ?? null,
    whatsappE164: row.whatsappE164 ?? null,
    initiatedName: row.initiatedName ?? null,
    gender: row.gender ?? null,
    dob: row.dob ?? null,
    birthYear: row.birthYear ?? null,
    hometown: row.hometown ?? null,
    workplace: row.workplace ?? null,
    kcSinceYear: row.kcSinceYear ?? null,
    notes: row.notes ?? null,
    status: row.status,
    units: await repo.unitsOf(db, row.id),
    editable: editableBy(ctx, resource),
    version: row.version,
  };
  return detail;
}

const BIRTH_MESSAGES: Record<BirthProblem, string> = {
  DOB_IN_FUTURE: 'The date of birth is in the future.',
  YEAR_IN_FUTURE: 'That year is in the future.',
  BIRTH_YEAR_MISMATCH: 'The birth year does not match the date of birth.',
};

/** Normalises a phone-like field to E.164, or refuses it with a field-specific code. */
function phoneOrThrow(input: string | null, code: string): string | null {
  if (input === null) return null;
  const e164 = normalizePhone(input);
  if (e164 === null) throw new AppError('invalid', code, 'That does not look like a phone number.');
  return e164;
}

/** One member's profile. Allowed for the member themselves, leaders in scope, and admins. */
export async function getMember(db: Db, ctx: Ctx, id: string): Promise<MemberDetail> {
  const { row, resource } = await loadPersonResource(db, id);
  // Out of scope → 403, not 404. IDs are UUIDv7 (not guessable), and a clear 403 helps leaders
  // and support. Recorded in ADR 0012; revisit if enumeration ever becomes a concern.
  assertAllowed(ctx.actor, 'member.read', resource);
  return toDetail(db, ctx, row, resource);
}

/**
 * Corrects a member's contact and personal fields (journey 5). In ONE transaction:
 * load → authorise → normalise → update-if-version → audit → commit.
 */
export async function updateMember(
  db: Db,
  ctx: Ctx,
  id: string,
  expectedVersion: number,
  body: UpdateMemberBody,
): Promise<MemberDetail> {
  const { row: before, resource } = await loadPersonResource(db, id);
  assertAllowed(ctx.actor, 'member.update', resource);
  // A member changes their own contact and personal fields; the rest needs a leader in scope.
  if (leaderOnlyFieldsIn(body).length > 0) assertAllowed(ctx.actor, 'member.updateAll', resource);

  const changes: repo.PersonChanges = {};
  const copied = [
    'legalName',
    'displayName',
    'locality',
    'email',
    'initiatedName',
    'gender',
    'hometown',
    'workplace',
    'kcSinceYear',
    'notes',
  ] as const;
  for (const key of copied) {
    if (body[key] !== undefined) Object.assign(changes, { [key]: body[key] });
  }
  if (body.phone !== undefined) changes.phoneE164 = phoneOrThrow(body.phone, 'INVALID_PHONE');
  if (body.whatsapp !== undefined) {
    changes.whatsappE164 = phoneOrThrow(body.whatsapp, 'INVALID_WHATSAPP');
  }
  const birth = resolveBirth(body, before, new Date().toISOString().slice(0, 10));
  if ('problem' in birth) {
    throw new AppError('invalid', birth.problem, BIRTH_MESSAGES[birth.problem]);
  }
  Object.assign(changes, birth.changes);

  const diff = diffFields(before, changes);
  if (Object.keys(diff).length === 0) {
    if (before.version !== expectedVersion) {
      throw new AppError(
        'precondition_failed',
        'VERSION_MISMATCH',
        'Someone else changed this member. Reload and try again.',
      );
    }
    return toDetail(db, ctx, before, resource); // nothing changed: no write, no audit, same version
  }

  const after = await db.transaction(async (tx) => {
    const updated = await repo.updatePersonIfVersion(
      tx,
      id,
      expectedVersion,
      changes,
      ctx.actor.userId,
    );
    if (!updated) {
      throw new AppError(
        'precondition_failed',
        'VERSION_MISMATCH',
        'Someone else changed this member. Reload and try again.',
      );
    }
    await recordAudit(tx, {
      actorId: ctx.actor.userId,
      action: 'member.update',
      entity: 'person',
      entityId: id,
      changes: diff,
      requestId: ctx.requestId,
    });
    return updated;
  });
  return toDetail(db, ctx, after, resource);
}
