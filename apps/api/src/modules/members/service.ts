import type { Db, DbOrTx } from '@iwapp/db';
import { PRIVACY_NOTICE_VERSION, type SetVisibilityBody } from '@iwapp/shared';
import type {
  ConsentMethod,
  CreateMemberBody,
  DuplicateQuery,
  DuplicatesResponse,
  LeaderCandidatesQuery,
  LeaderCandidatesResponse,
  MemberDetail,
  MemberListResponse,
  MemberLoginFilter,
  UpdateMemberBody,
} from '@iwapp/shared';
import { AppError } from '../../errors.ts';
import { diffFields, recordAudit } from '../audit/index.ts';
import type { Actor } from '../auth/index.ts';
import { activeUnitIdsOf, addUnitMember, findUnit, leadsAnything } from '../hierarchy/index.ts';
import { assertAllowed, authorize, type PersonResource } from '../policy/index.ts';
import { decodeCursor, encodeCursor } from './cursor.ts';
import { normalizePhone } from './domain/phone.ts';
import { classifySearch } from './domain/search.ts';
import { leaderOnlyFieldsIn, resolveBirth, type BirthProblem } from './domain/profile.ts';
import { isMinor } from './domain/minor.ts';
import { hiddenFor, hiddenInputs, mask, type Viewer } from './domain/visibility.ts';
import * as repo from './repo.ts';

type PersonRow = NonNullable<Awaited<ReturnType<typeof repo.findPerson>>>;

export interface Ctx {
  actor: Actor;
  requestId: string;
}

/** Members in the actor's scope (everyone, for admins), one page at a time. */
export async function listMembers(
  db: Db,
  ctx: Ctx,
  query: {
    q?: string;
    limit: number;
    cursor?: string;
    includeArchived?: boolean;
    login?: MemberLoginFilter;
  },
): Promise<MemberListResponse> {
  assertAllowed(ctx.actor, 'member.list');
  const rows = await repo.listMembers(db, {
    scopeUnitIds: ctx.actor.isAdmin ? null : [...ctx.actor.scopeUnitIds],
    search: query.q ? classifySearch(query.q) : undefined,
    includeArchived: query.includeArchived,
    login: query.login,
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

/** The person as the policy sees them. Their guardian counts only while they are under 18. */
export function resourceOf(
  row: Pick<PersonRow, 'id' | 'dob' | 'birthYear' | 'guardianPersonId'>,
  unitIds: readonly string[],
): PersonResource {
  return {
    type: 'person',
    id: row.id,
    unitIds,
    ...(row.guardianPersonId && isMinor(row.dob, row.birthYear, today())
      ? { guardianId: row.guardianPersonId }
      : {}),
  };
}

async function loadPersonResource(db: DbOrTx, id: string) {
  const row = await repo.findPerson(db, id);
  if (!row) throw new AppError('not_found', 'MEMBER_NOT_FOUND', 'No such member.');
  return { row, resource: resourceOf(row, await activeUnitIdsOf(db, id)) };
}

/** What this actor may change on this profile, from the same rules the API enforces. */
function editableBy(ctx: Ctx, resource: PersonResource): MemberDetail['editable'] {
  if (authorize(ctx.actor, 'member.updateAll', resource)) return 'all';
  if (authorize(ctx.actor, 'member.update', resource)) return 'own';
  return 'none';
}

/**
 * Self first (a leader looking at themselves sees everything), then admin, then leader. A guardian
 * sees their child's profile as the child would (ADR 0031).
 */
function viewerOf(ctx: Ctx, resource: PersonResource): Viewer {
  if ([resource.id, resource.guardianId].includes(ctx.actor.personId)) return 'self';
  return ctx.actor.isAdmin ? 'admin' : 'leader';
}

export const today = () => new Date().toISOString().slice(0, 10);

async function privacyFor(
  db: Db,
  ctx: Ctx,
  resource: PersonResource,
  row: { dob: string | null; birthYear: number | null },
) {
  const [consent, visibility] = await Promise.all([
    repo.consentOf(db, resource.id),
    repo.visibilityOf(db, resource.id),
  ]);
  const minor = isMinor(row.dob, row.birthYear, today());
  return {
    consent,
    visibility,
    minor,
    hidden: hiddenFor(viewerOf(ctx, resource), visibility, consent.status, minor),
  };
}

export async function toDetail(db: Db, ctx: Ctx, row: PersonRow, resource: PersonResource) {
  const privacy = await privacyFor(db, ctx, resource, row);
  const guardian = row.guardianPersonId
    ? await repo.findPerson(db, row.guardianPersonId)
    : undefined;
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
    consent: privacy.consent,
    visibility: privacy.visibility,
    hidden: privacy.hidden,
    isMinor: privacy.minor,
    guardian: guardian ? { id: guardian.id, displayName: guardian.displayName } : null,
    version: row.version,
  };
  // Masking happens here, in ONE place, so no route can forget it (ADR 0023).
  return mask(detail, privacy.hidden);
}

const BIRTH_MESSAGES: Record<BirthProblem, string> = {
  DOB_IN_FUTURE: 'The date of birth is in the future.',
  YEAR_IN_FUTURE: 'That year is in the future.',
  BIRTH_YEAR_MISMATCH: 'The birth year does not match the date of birth.',
};

/**
 * The body's fields as database changes: copied, phones normalised to E.164, date of birth and
 * birth year reconciled (ADR 0020 #2). Throws a 400 with a field-specific code if one is wrong.
 */
function toPersonChanges(
  body: UpdateMemberBody | CreateMemberBody,
  saved: { dob: string | null; birthYear: number | null },
): repo.PersonChanges {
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
    'guardianPersonId',
  ] as const;
  for (const key of copied) {
    if (body[key] !== undefined) Object.assign(changes, { [key]: body[key] });
  }
  if (body.phone !== undefined) changes.phoneE164 = phoneOrThrow(body.phone, 'INVALID_PHONE');
  if (body.whatsapp !== undefined) {
    changes.whatsappE164 = phoneOrThrow(body.whatsapp, 'INVALID_WHATSAPP');
  }
  const birth = resolveBirth(body, saved, new Date().toISOString().slice(0, 10));
  if ('problem' in birth) {
    throw new AppError('invalid', birth.problem, BIRTH_MESSAGES[birth.problem]);
  }
  Object.assign(changes, birth.changes);
  return changes;
}

/** A guardian is another, adult member (ADR 0024). */
async function assertValidGuardian(db: Db, personId: string, guardianId: string) {
  const guardian = guardianId === personId ? undefined : await repo.findPerson(db, guardianId);
  if (!guardian || isMinor(guardian.dob, guardian.birthYear, today())) {
    throw new AppError('invalid', 'GUARDIAN_INVALID', 'The guardian must be another adult member.');
  }
}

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
  // Nobody changes a field they aren't allowed to see (ADR 0023).
  const { hidden } = await privacyFor(db, ctx, resource, before);
  const blind = hiddenInputs(body, hidden);
  if (blind.length > 0) {
    throw new AppError('forbidden', 'FIELD_HIDDEN', `The member has hidden: ${blind.join(', ')}.`);
  }

  const changes = toPersonChanges(body, before);
  // A guardian can't make their child an adult: that would show leaders the contact details, and
  // end the guardian's own access. A leader corrects a wrong profile.
  const after18 = { ...before, ...changes };
  if (
    resource.guardianId === ctx.actor.personId &&
    !isMinor(after18.dob, after18.birthYear, today())
  ) {
    throw notAChild();
  }
  if (body.guardianPersonId) await assertValidGuardian(db, id, body.guardianPersonId);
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

export const notAChild = () =>
  new AppError('invalid', 'NOT_A_CHILD', 'The date of birth must be of someone under 18.');

const versionMismatch = () =>
  new AppError(
    'precondition_failed',
    'VERSION_MISMATCH',
    'Someone else changed this member. Reload and try again.',
  );

/**
 * The Bhakti Vriksha a new member joins (ADR 0021 #2): the one asked for, which must be an active
 * BV; or, when none is asked for, the only BV a leader's scope holds. Admins may add someone to
 * no unit at all.
 */
async function unitForNewMember(db: Db, ctx: Ctx, unitId: string | undefined) {
  if (unitId) {
    const unit = await findUnit(db, unitId);
    if (!unit?.active) throw new AppError('not_found', 'UNIT_NOT_FOUND', 'No such unit.');
    if (unit.kind !== 'bhakti_vriksha') {
      throw new AppError('invalid', 'UNIT_NOT_A_BV', 'New members join a Bhakti Vriksha.');
    }
    return unit;
  }
  if (ctx.actor.isAdmin) return undefined;
  const bvs = await repo.activeBvIdsAmong(db, [...ctx.actor.scopeUnitIds]);
  const [only] = bvs;
  if (bvs.length !== 1 || !only) {
    throw new AppError('invalid', 'UNIT_REQUIRED', 'Pick the Bhakti Vriksha they join.');
  }
  return { id: only, kind: 'bhakti_vriksha' as const, active: true };
}

/**
 * Adds a member (spec §6 "Create a member", ADR 0021). Admins anywhere; leaders into a Bhakti
 * Vriksha in their scope. The person, their membership and the audit row commit together.
 */
export async function createMember(
  db: Db,
  ctx: Ctx,
  body: CreateMemberBody,
): Promise<MemberDetail> {
  assertAllowed(ctx.actor, 'member.list'); // members can't add people at all
  const unit = await unitForNewMember(db, ctx, body.unitId);
  const resource: PersonResource = { type: 'person', id: '', unitIds: unit ? [unit.id] : [] };
  assertAllowed(ctx.actor, 'member.create', resource);
  const changes = toPersonChanges(body, { dob: null, birthYear: null });

  const { legalName, displayName, locality } = body;
  const row = await db.transaction((tx) =>
    addPerson(tx, ctx, { ...changes, legalName, displayName, locality }, unit),
  );
  return toDetail(db, ctx, row, { ...resource, id: row.id });
}

/**
 * Adds the person, their BV membership and the audit row. No permission check: the caller has
 * decided that this actor may (adding a member above, or approving an account request, ADR 0025).
 */
export async function addPerson(
  tx: DbOrTx,
  ctx: Ctx,
  values: Parameters<typeof repo.insertPerson>[1],
  unit: { id: string; kind: 'circle' | 'sector' | 'bhakti_vriksha' } | undefined,
) {
  const by = ctx.actor.userId;
  const created = await repo.insertPerson(tx, values, by);
  if (unit) {
    await addUnitMember(tx, { personId: created.id, unitId: unit.id, unitKind: unit.kind, by });
  }
  await recordAudit(tx, {
    actorId: by,
    action: 'member.create',
    entity: 'person',
    entityId: created.id,
    changes: diffFields({}, { ...values, ...(unit ? { unitId: unit.id } : {}) }),
    requestId: ctx.requestId,
  });
  return created;
}

/**
 * Refuses a member who can't be given a login from an account request: one this actor can't open
 * (ADR 0022), or an archived one.
 */
export async function assertLinkable(tx: DbOrTx, ctx: Ctx, personId: string): Promise<void> {
  const { row, resource } = await loadPersonResource(tx, personId);
  assertAllowed(ctx.actor, 'member.read', resource);
  if (row.status === 'archived') {
    throw new AppError(
      'conflict',
      'MEMBER_ARCHIVED',
      'This member is archived: unarchive them first.',
    );
  }
}

/**
 * Records the agreement someone gave with their account request as their own consent (ADR 0025).
 * Skipped if they already have one in force, or may be under 18: a guardian consents for them.
 */
export async function recordRequestConsent(
  tx: DbOrTx,
  ctx: Ctx,
  given: { personId: string; noticeVersion: string; agreedAt: Date; userId: string },
): Promise<void> {
  const { personId, noticeVersion, agreedAt, userId } = given;
  const { row } = await loadPersonResource(tx, personId);
  if (isMinor(row.dob, row.birthYear, today())) return;
  if ((await repo.consentOf(tx, personId)).status === 'given') return;
  await repo.insertConsent(tx, {
    personId,
    noticeVersion,
    method: 'self',
    by: userId,
    grantedAt: agreedAt,
  });
  await auditPrivacy(tx, ctx, personId, 'consent.give', {
    consent: { old: null, new: { method: 'self', noticeVersion } },
  });
}

/**
 * Archives a member, or brings them back (ADR 0021). Archived people leave every list, but keep
 * their history and memberships, so unarchiving restores them as they were. Refused while they
 * lead something (hand over first) or can still sign in (disable the login first).
 */
async function setArchived(
  db: Db,
  ctx: Ctx,
  id: string,
  expectedVersion: number,
  archive: boolean,
): Promise<MemberDetail> {
  const { row: before, resource } = await loadPersonResource(db, id);
  assertAllowed(ctx.actor, 'member.archive', resource);
  if (before.version !== expectedVersion) throw versionMismatch();
  if (archive) {
    if (before.status === 'archived') {
      throw new AppError('conflict', 'MEMBER_ALREADY_ARCHIVED', 'This member is already archived.');
    }
    if (await leadsAnything(db, id)) {
      throw new AppError(
        'conflict',
        'MEMBER_LEADS',
        'They lead a unit or hold a post: hand it over first.',
      );
    }
    if (await repo.hasUsableLogin(db, id)) {
      throw new AppError(
        'conflict',
        'MEMBER_HAS_LOGIN',
        'They can still sign in: disable their login first.',
      );
    }
  } else if (before.status !== 'archived') {
    throw new AppError('conflict', 'MEMBER_NOT_ARCHIVED', 'This member is not archived.');
  }

  const status = archive ? 'archived' : 'active';
  const after = await db.transaction(async (tx) => {
    const updated = await repo.setStatusIfVersion(
      tx,
      id,
      expectedVersion,
      status,
      ctx.actor.userId,
    );
    if (!updated) throw versionMismatch();
    await recordAudit(tx, {
      actorId: ctx.actor.userId,
      action: archive ? 'member.archive' : 'member.unarchive',
      entity: 'person',
      entityId: id,
      changes: { status: { old: before.status, new: status } },
      requestId: ctx.requestId,
    });
    return updated;
  });
  return toDetail(db, ctx, after, resource);
}

export const archiveMember = (db: Db, ctx: Ctx, id: string, expectedVersion: number) =>
  setArchived(db, ctx, id, expectedVersion, true);

export const unarchiveMember = (db: Db, ctx: Ctx, id: string, expectedVersion: number) =>
  setArchived(db, ctx, id, expectedVersion, false);

/**
 * Likely duplicates of someone about to be added (ADR 0022). For whoever may add members. Looks
 * across everyone, because the duplicate is often in another BV, but answers with names and BVs
 * only, which every signed-in user may see anyway (ADR 0015).
 */
export async function findDuplicates(
  db: Db,
  ctx: Ctx,
  query: DuplicateQuery,
): Promise<DuplicatesResponse> {
  assertAllowed(ctx.actor, 'member.list');
  const phoneE164 = query.phone ? (normalizePhone(query.phone) ?? undefined) : undefined;
  const rows = await repo.findDuplicates(db, {
    legalName: query.legalName,
    phoneE164,
    email: query.email,
  });
  return {
    items: rows.map(({ unitIds, ...row }) => ({
      ...row,
      canOpen: authorize(ctx.actor, 'member.read', { type: 'person', id: row.id, unitIds }),
    })),
  };
}

/** Who can be made a leader. For leaders and admins, who appoint them; names and BVs only. */
export async function findLeaderCandidates(
  db: Db,
  ctx: Ctx,
  query: LeaderCandidatesQuery,
): Promise<LeaderCandidatesResponse> {
  assertAllowed(ctx.actor, 'member.list');
  return { items: await repo.findLeaderCandidates(db, { text: query.q, kind: query.kind }) };
}

/** Uniqueness of the consent in force (the partial unique index) → 409, not 500. */
function isUniqueViolation(error: unknown): boolean {
  return (error as { cause?: { code?: string } }).cause?.code === '23505';
}

export async function auditPrivacy(
  db: DbOrTx,
  ctx: Ctx,
  personId: string,
  action: string,
  changes: Record<string, { old: unknown; new: unknown }>,
) {
  await recordAudit(db, {
    actorId: ctx.actor.userId,
    action,
    entity: 'person',
    entityId: personId,
    changes,
    requestId: ctx.requestId,
  });
}

/**
 * Records consent to the current privacy notice (spec §6, ADR 0023). The member themselves
 * (`self`), or a leader in scope or an admin for consent given on paper or in person.
 */
export async function recordConsent(
  db: Db,
  ctx: Ctx,
  id: string,
  method: ConsentMethod,
): Promise<MemberDetail> {
  const { row, resource } = await loadPersonResource(db, id);
  assertAllowed(ctx.actor, 'member.consent', resource);
  const isSelf = id === ctx.actor.personId;
  // A minor's consent is their guardian's (spec §6): given online by the guardian (ADR 0031), or
  // recorded on paper or by a leader. Never by the minor, and only once a guardian is linked
  // (ADR 0024).
  if (isMinor(row.dob, row.birthYear, today())) {
    const isGuardian = resource.guardianId === ctx.actor.personId;
    if (isSelf || method === 'self' || isGuardian !== (method === 'guardian')) {
      throw new AppError(
        'invalid',
        'CONSENT_METHOD',
        isGuardian ? 'Give it as their guardian.' : 'A guardian gives consent for a minor.',
      );
    }
    if (!row.guardianPersonId) {
      throw new AppError('conflict', 'GUARDIAN_REQUIRED', 'Link their guardian first.');
    }
  } else if (method === 'guardian' || isSelf !== (method === 'self')) {
    throw new AppError(
      'invalid',
      'CONSENT_METHOD',
      isSelf ? 'Record your own consent as "self".' : 'Record it as "paper" or "leader".',
    );
  }
  await db.transaction(async (tx) => {
    try {
      await repo.insertConsent(tx, {
        personId: id,
        noticeVersion: PRIVACY_NOTICE_VERSION,
        method,
        by: ctx.actor.userId,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('conflict', 'CONSENT_ALREADY_GIVEN', 'Consent is already recorded.');
      }
      throw error;
    }
    await auditPrivacy(tx, ctx, id, 'consent.give', {
      consent: { old: null, new: { method, noticeVersion: PRIVACY_NOTICE_VERSION } },
    });
  });
  return toDetail(db, ctx, row, resource);
}

/** Withdraws consent (journey 6): leaders stop seeing the optional fields at once. */
export async function withdrawConsent(db: Db, ctx: Ctx, id: string): Promise<MemberDetail> {
  const { row, resource } = await loadPersonResource(db, id);
  assertAllowed(ctx.actor, 'member.consent', resource);
  await db.transaction(async (tx) => {
    if (!(await repo.withdrawConsent(tx, id, ctx.actor.userId))) {
      throw new AppError('conflict', 'NO_ACTIVE_CONSENT', 'There is no consent to withdraw.');
    }
    await auditPrivacy(tx, ctx, id, 'consent.withdraw', {
      consent: { old: 'given', new: 'withdrawn' },
    });
  });
  return toDetail(db, ctx, row, resource);
}

/** Sets who may see each field group: the member's choice (or an admin's, on their behalf). */
export async function setVisibility(
  db: Db,
  ctx: Ctx,
  id: string,
  body: SetVisibilityBody,
): Promise<MemberDetail> {
  const { row, resource } = await loadPersonResource(db, id);
  assertAllowed(ctx.actor, 'member.visibility', resource);
  const before = await repo.visibilityOf(db, id);
  const diff = diffFields(before, body);
  if (Object.keys(diff).length > 0) {
    await db.transaction(async (tx) => {
      await repo.upsertVisibility(tx, id, body, ctx.actor.userId);
      await auditPrivacy(tx, ctx, id, 'visibility.set', diff);
    });
  }
  return toDetail(db, ctx, row, resource);
}
