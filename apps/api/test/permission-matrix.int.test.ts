/**
 * THE PERMISSION MATRIX (spec §10): every /api/v1 endpoint × every role → the expected status.
 * It must pass on every PR. A new endpoint without rows here fails the coverage test at the
 * bottom, so access rules can't be forgotten (CLAUDE.md: "Every new endpoint adds rows").
 *
 * Personas (all seeded, see packages/seed/src/catalog.ts):
 *   anonymous         no session
 *   member            member@         a member of Dwarka BV; leads nothing
 *   leaderInScope     leader@         leads Dwarka BV, so Dwarka's members are in scope
 *   leaderOutOfScope  other-leader@   leads Srirangam BV (Circle 2), so Dwarka is out of scope
 *   postHolder        preacher@       the Supervising Preacher (ADR 0013): a leader over the whole tree
 *   admin             admin@
 */
import { accountRequest, appUser, membership, orgUnit, person, personConsent } from '@iwapp/db';
import { TEST_USERS } from '@iwapp/seed';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from './app.ts';
import { newPerson } from './people.ts';
import { signIn, withSession, type CookieJar } from './session.ts';

type Persona =
  'anonymous' | 'member' | 'leaderInScope' | 'leaderOutOfScope' | 'postHolder' | 'admin';
const PERSONAS: Persona[] = [
  'anonymous',
  'member',
  'leaderInScope',
  'leaderOutOfScope',
  'postHolder',
  'admin',
];
const EMAIL: Record<Exclude<Persona, 'anonymous'>, string> = {
  member: TEST_USERS.member.email,
  leaderInScope: TEST_USERS.bvLeader.email,
  leaderOutOfScope: TEST_USERS.otherLeader.email,
  postHolder: TEST_USERS.preacher.email,
  admin: TEST_USERS.admin.email,
};

/** Things rows can refer to, found in the seeded database. */
interface Fixtures {
  /** The person behind member@ (in Dwarka): the "target" for member endpoints from S7 on. */
  dwarkaMemberId: string;
  /** Dwarka Bhakti Vriksha's unit id. */
  dwarkaUnitId: string;
  /** The sector Dwarka is in. */
  dwarkaSectorId: string;
  /** member@'s app_user id (a login, not a person). */
  memberUserId: string;
  /** Returns a different Dwarka member without a login each call (for adding logins). */
  nextDwarkaPersonWithoutLogin: () => string;
  /** A fresh Dwarka login, a different one each call, so every persona starts from the same state. */
  nextDwarkaLogin: (status: 'invited' | 'disabled') => string;
  /** A fresh Dwarka person (no login, leads nothing), one per call: to archive (active) or
   *  unarchive (archived). Still at version 1. */
  nextDwarkaPersonToArchive: (status: 'active' | 'archived') => string;
  /** A fresh Dwarka person for a privacy row, one per call (`withdraw` ones have consent). */
  nextDwarkaPersonFor: (pool: 'consent' | 'withdraw' | 'visibility') => string;
  /** A fresh person who may lead a unit, one per call (ADR 0026). */
  nextLeaderId: () => string;
  /** A fresh circle at version 1, one per call, for rows that change a unit. */
  nextCircleId: () => string;
  /** An extra leader of Dwarka, a different one each call: to remove or hand over from. */
  nextDwarkaLeaderId: () => string;
  /** An open account request for Dwarka, a different one each call. */
  nextRequestId: () => string;
  /** The unit's current version, for If-Match. */
  unitVersion: (unitId: string) => Promise<number>;
  /** The person's current version, for If-Match (it changes as rows succeed). */
  versionOf: (personId: string) => Promise<number>;
}

interface MatrixRow {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** The route pattern, exactly as in the OpenAPI document (for the coverage check). */
  route: string;
  url: (fx: Fixtures) => string;
  body?: (fx: Fixtures) => object;
  headers?: (fx: Fixtures) => Promise<Record<string, string>>;
  expect: Record<Persona, number>;
}

const ALL_SIGNED_IN = (status: number, anonymous = 401): Record<Persona, number> => ({
  anonymous,
  member: status,
  leaderInScope: status,
  leaderOutOfScope: status,
  postHolder: status,
  admin: status,
});

/** Managing units: admins and the two posts only, even for a unit the leader leads (ADR 0026). */
const MANAGERS = (status: number): Record<Persona, number> => ({
  ...ALL_SIGNED_IN(403),
  postHolder: status,
  admin: status,
});

export const MATRIX: MatrixRow[] = [
  { method: 'GET', route: '/api/v1/me', url: () => '/api/v1/me', expect: ALL_SIGNED_IN(200) },
  {
    method: 'POST',
    route: '/api/v1/auth/refresh',
    url: () => '/api/v1/auth/refresh',
    // Public, but still CSRF-protected because it changes server state. A caller with no
    // cookies at all fails the CSRF check first (403). A real browser whose access token expired
    // still holds the 14-day iw_csrf cookie, so it gets past CSRF to the refresh logic.
    expect: ALL_SIGNED_IN(204, 403),
  },
  {
    method: 'POST',
    route: '/api/v1/auth/logout',
    url: () => '/api/v1/auth/logout',
    expect: ALL_SIGNED_IN(204),
  },
  {
    method: 'POST',
    route: '/api/v1/users',
    url: () => '/api/v1/users',
    // A Dwarka person with no login: in scope for Dwarka's leader and the Supervising Preacher.
    body: (fx) => ({
      email: `invite-${crypto.randomUUID()}@example.com`,
      personId: fx.nextDwarkaPersonWithoutLogin(),
    }),
    expect: { ...ALL_SIGNED_IN(201), member: 403, leaderOutOfScope: 403 },
  },
  {
    method: 'GET',
    route: '/api/v1/members/{id}/login',
    url: (fx) => `/api/v1/members/${fx.dwarkaMemberId}/login`,
    // member@'s login, in Dwarka. Members never see logins, not even their own.
    expect: { ...ALL_SIGNED_IN(200), member: 403, leaderOutOfScope: 403 },
  },
  ...(['disable', 'enable'] as const).map((action): MatrixRow => ({
    method: 'POST',
    route: `/api/v1/users/{id}/${action}`,
    url: (fx) =>
      `/api/v1/users/${fx.nextDwarkaLogin(action === 'disable' ? 'invited' : 'disabled')}/${action}`,
    // Every fixture login is new, so it is still at version 1.
    headers: () => Promise.resolve({ 'if-match': '"1"' }),
    // Same scope as adding a login (ADR 0018).
    expect: { ...ALL_SIGNED_IN(200), member: 403, leaderOutOfScope: 403 },
  })),
  {
    method: 'GET',
    route: '/api/v1/members',
    url: () => '/api/v1/members',
    // Leaders list their own scope (out-of-scope leaders still get 200, with their own members).
    expect: {
      anonymous: 401,
      member: 403,
      leaderInScope: 200,
      leaderOutOfScope: 200,
      postHolder: 200,
      admin: 200,
    },
  },
  {
    method: 'GET',
    route: '/api/v1/members/duplicates',
    url: () => '/api/v1/members/duplicates?legalName=Test%20Member',
    // Whoever may add members (ADR 0022). Names and BVs only, so no scope filter.
    expect: { ...ALL_SIGNED_IN(200), member: 403 },
  },
  {
    method: 'POST',
    route: '/api/v1/members',
    url: () => '/api/v1/members',
    // Into Dwarka: in scope for Dwarka's leader and the Supervising Preacher (ADR 0021).
    body: (fx) => ({
      legalName: 'Matrix New',
      displayName: 'New',
      locality: 'Hoodi',
      unitId: fx.dwarkaUnitId,
    }),
    expect: { ...ALL_SIGNED_IN(201), member: 403, leaderOutOfScope: 403 },
  },
  ...(['archive', 'unarchive'] as const).map((action): MatrixRow => ({
    method: 'POST',
    route: `/api/v1/members/{id}/${action}`,
    url: (fx) =>
      `/api/v1/members/${fx.nextDwarkaPersonToArchive(action === 'archive' ? 'active' : 'archived')}/${action}`,
    headers: () => Promise.resolve({ 'if-match': '"1"' }),
    // Leaders in scope, like editing every field (ADR 0021).
    expect: { ...ALL_SIGNED_IN(200), member: 403, leaderOutOfScope: 403 },
  })),
  {
    method: 'POST',
    route: '/api/v1/members/{id}/consent',
    url: (fx) => `/api/v1/members/${fx.nextDwarkaPersonFor('consent')}/consent`,
    // Consent given on paper: leaders in scope and admins record it (ADR 0023).
    body: () => ({ method: 'paper' }),
    expect: { ...ALL_SIGNED_IN(200), member: 403, leaderOutOfScope: 403 },
  },
  {
    method: 'POST',
    route: '/api/v1/members/{id}/consent/withdraw',
    url: (fx) => `/api/v1/members/${fx.nextDwarkaPersonFor('withdraw')}/consent/withdraw`,
    expect: { ...ALL_SIGNED_IN(200), member: 403, leaderOutOfScope: 403 },
  },
  {
    method: 'PUT',
    route: '/api/v1/members/{id}/visibility',
    url: (fx) => `/api/v1/members/${fx.nextDwarkaPersonFor('visibility')}/visibility`,
    body: () => ({ contact: 'admins' }),
    // The member's own choice; admins may set it for them. Leaders never (ADR 0023).
    expect: {
      anonymous: 401,
      member: 403,
      leaderInScope: 403,
      leaderOutOfScope: 403,
      postHolder: 403,
      admin: 200,
    },
  },
  {
    method: 'GET',
    route: '/api/v1/members/{id}',
    url: (fx) => `/api/v1/members/${fx.dwarkaMemberId}`,
    // The Supervising Preacher's scope is the whole tree, so Dwarka is in it.
    expect: {
      anonymous: 401,
      member: 200,
      leaderInScope: 200,
      leaderOutOfScope: 403,
      postHolder: 200,
      admin: 200,
    },
  },
  {
    method: 'PATCH',
    route: '/api/v1/members/{id}',
    url: (fx) => `/api/v1/members/${fx.dwarkaMemberId}`,
    body: () => ({ locality: `Matrix ${crypto.randomUUID().slice(0, 8)}` }),
    headers: async (fx) => ({ 'if-match': `"${String(await fx.versionOf(fx.dwarkaMemberId))}"` }),
    // Self, leaders in scope (Q2, ADR 0015) and admins. A post holder's scope is the whole
    // tree, so the Supervising Preacher may edit Dwarka's member too.
    expect: {
      anonymous: 401,
      member: 200,
      leaderInScope: 200,
      leaderOutOfScope: 403,
      postHolder: 200,
      admin: 200,
    },
  },
  {
    method: 'GET',
    route: '/api/v1/children',
    url: () => '/api/v1/children',
    // Everyone gets their own children only (ADR 0031).
    expect: ALL_SIGNED_IN(200),
  },
  {
    method: 'POST',
    route: '/api/v1/children',
    url: () => '/api/v1/children',
    // Any adult member, for their own child: the API makes them the guardian.
    body: () => ({
      name: `Matrix ${crypto.randomUUID()}`,
      dob: `${String(new Date().getFullYear() - 8)}-01-01`,
      agreed: true,
      addAnyway: true,
    }),
    expect: ALL_SIGNED_IN(201),
  },
  {
    method: 'GET',
    route: '/api/v1/audit',
    url: () => '/api/v1/audit',
    // Readable only by admins (spec §6), post holders included in the refusal.
    expect: {
      anonymous: 401,
      member: 403,
      leaderInScope: 403,
      leaderOutOfScope: 403,
      postHolder: 403,
      admin: 200,
    },
  },
  {
    method: 'GET',
    route: '/api/v1/units',
    url: () => '/api/v1/units',
    // Everyone signed in sees the whole tree (ADR 0015).
    expect: ALL_SIGNED_IN(200),
  },
  {
    method: 'POST',
    route: '/api/v1/units',
    url: () => '/api/v1/units',
    body: (fx) => ({
      kind: 'circle',
      name: `Matrix ${crypto.randomUUID()}`,
      leaderId: fx.nextLeaderId(),
    }),
    expect: MANAGERS(201),
  },
  {
    method: 'GET',
    route: '/api/v1/units/{id}',
    url: (fx) => `/api/v1/units/${fx.dwarkaUnitId}`,
    expect: ALL_SIGNED_IN(200),
  },
  {
    method: 'PATCH',
    route: '/api/v1/units/{id}',
    url: (fx) => `/api/v1/units/${fx.nextCircleId()}`,
    body: () => ({ name: `Matrix ${crypto.randomUUID()}` }),
    headers: () => Promise.resolve({ 'if-match': '"1"' }),
    expect: MANAGERS(200),
  },
  {
    method: 'GET',
    route: '/api/v1/members/leader-candidates',
    url: () => '/api/v1/members/leader-candidates?kind=sector&q=Leader',
    // Whoever may appoint leaders. Names and BVs only, from any BV (ADR 0026).
    expect: { ...ALL_SIGNED_IN(200), member: 403 },
  },
  {
    method: 'POST',
    route: '/api/v1/units/{id}/leaders',
    url: (fx) => `/api/v1/units/${fx.dwarkaUnitId}/leaders`,
    body: (fx) => ({ personId: fx.nextLeaderId() }),
    headers: async (fx) => ({ 'if-match': `"${String(await fx.unitVersion(fx.dwarkaUnitId))}"` }),
    // Dwarka's own leader too (ADR 0026).
    expect: { ...ALL_SIGNED_IN(200), member: 403, leaderOutOfScope: 403 },
  },
  {
    method: 'DELETE',
    route: '/api/v1/units/{id}/leaders/{personId}',
    url: (fx) => `/api/v1/units/${fx.dwarkaUnitId}/leaders/${fx.nextDwarkaLeaderId()}`,
    headers: async (fx) => ({ 'if-match': `"${String(await fx.unitVersion(fx.dwarkaUnitId))}"` }),
    expect: { ...ALL_SIGNED_IN(200), member: 403, leaderOutOfScope: 403 },
  },
  {
    method: 'POST',
    route: '/api/v1/units/{id}/handover',
    url: (fx) => `/api/v1/units/${fx.dwarkaUnitId}/handover`,
    body: (fx) => ({ fromPersonId: fx.nextDwarkaLeaderId(), toPersonId: fx.nextLeaderId() }),
    headers: async (fx) => ({ 'if-match': `"${String(await fx.unitVersion(fx.dwarkaUnitId))}"` }),
    expect: MANAGERS(200),
  },
  {
    method: 'POST',
    route: '/api/v1/units/{id}/move',
    url: (fx) => `/api/v1/units/${fx.dwarkaUnitId}/move`,
    // To the sector it is already in: allowed, and changes nothing for the next persona.
    body: (fx) => ({ parentId: fx.dwarkaSectorId }),
    headers: async (fx) => ({ 'if-match': `"${String(await fx.unitVersion(fx.dwarkaUnitId))}"` }),
    expect: MANAGERS(200),
  },
  {
    method: 'POST',
    route: '/api/v1/units/{id}/archive',
    url: (fx) => `/api/v1/units/${fx.nextCircleId()}/archive`,
    body: () => ({}),
    headers: () => Promise.resolve({ 'if-match': '"1"' }),
    expect: MANAGERS(200),
  },
  // For someone without a login, known only by the applicant cookie. No session opens these, not
  // even an admin's; requests.int.test.ts covers them with the cookie.
  ...(['GET', 'POST', 'DELETE'] as const).map((method): MatrixRow => ({
    method,
    route: '/api/v1/account-request',
    url: () => '/api/v1/account-request',
    expect: ALL_SIGNED_IN(401),
  })),
  {
    method: 'GET',
    route: '/api/v1/account-requests',
    url: () => '/api/v1/account-requests',
    // Out-of-scope leaders get their own list (ADR 0025).
    expect: { ...ALL_SIGNED_IN(200), member: 403 },
  },
  {
    method: 'POST',
    route: '/api/v1/account-requests/{id}/approve',
    url: (fx) => `/api/v1/account-requests/${fx.nextRequestId()}/approve`,
    body: () => ({}),
    expect: { ...ALL_SIGNED_IN(200), member: 403, leaderOutOfScope: 403 },
  },
  {
    method: 'POST',
    route: '/api/v1/account-requests/{id}/decline',
    url: (fx) => `/api/v1/account-requests/${fx.nextRequestId()}/decline`,
    expect: { ...ALL_SIGNED_IN(204), member: 403, leaderOutOfScope: 403 },
  },
  {
    method: 'GET',
    route: '/api/v1/notices',
    url: () => '/api/v1/notices',
    // Everyone gets their own list, which is empty for anyone who leads nothing (ADR 0026).
    expect: ALL_SIGNED_IN(200),
  },
  {
    method: 'POST',
    route: '/api/v1/notices/{id}/read',
    url: () => '/api/v1/notices/00000000-0000-7000-8000-000000000000/read',
    // Nobody but its recipient can tell a notice exists: notices.int.test.ts checks the 204.
    expect: ALL_SIGNED_IN(404),
  },
  {
    method: 'GET',
    route: '/api/v1/units/{id}/members',
    url: (fx) => `/api/v1/units/${fx.dwarkaUnitId}/members`,
    // Everyone signed in, even a leader of another BV: basic details only (ADR 0015).
    expect: ALL_SIGNED_IN(200),
  },
];

/** Sign-in endpoints have no "signed-in persona" to test; they have their own suites. */
const NOT_IN_MATRIX = new Set(['POST /api/v1/auth/test-login', 'POST /api/v1/auth/google']);

let ctx: Awaited<ReturnType<typeof seededApp>>;
let fx: Fixtures;
beforeAll(async () => {
  ctx = await seededApp();
  const [member] = await ctx.database.db
    .select()
    .from(appUser)
    .where(eq(appUser.email, TEST_USERS.member.email));
  const [dwarka] = await ctx.database.db
    .select({ id: orgUnit.id, parentId: orgUnit.parentId })
    .from(orgUnit)
    .where(eq(orgUnit.name, 'Dwarka Bhakti Vriksha'));
  if (!dwarka) throw new Error('fixture missing: Dwarka');
  // Fresh Dwarka members without logins, one per persona: the random seed might not put enough
  // people in Dwarka, and each successful add uses one up.
  const spare = await ctx.database.db
    .insert(person)
    .values(
      PERSONAS.map((p) => ({ legalName: `Matrix ${p}`, displayName: p, locality: 'Whitefield' })),
    )
    .returning({ id: person.id });
  await ctx.database.db.insert(membership).values(
    spare.map((s) => ({
      personId: s.id,
      unitId: dwarka.id,
      unitKind: 'bhakti_vriksha' as const,
      role: 'member' as const,
    })),
  );
  // Dwarka logins to disable (invited) and to enable (disabled), one per persona each.
  const logins = { invited: [] as string[], disabled: [] as string[] };
  for (const status of ['invited', 'disabled'] as const) {
    const people = await ctx.database.db
      .insert(person)
      .values(
        PERSONAS.map((p) => ({
          legalName: `Login ${status} ${p}`,
          displayName: p,
          locality: 'Whitefield',
        })),
      )
      .returning({ id: person.id });
    await ctx.database.db.insert(membership).values(
      people.map((s) => ({
        personId: s.id,
        unitId: dwarka.id,
        unitKind: 'bhakti_vriksha' as const,
        role: 'member' as const,
      })),
    );
    const rows = await ctx.database.db
      .insert(appUser)
      .values(
        people.map((s) => ({ personId: s.id, email: `${status}-${s.id}@example.com`, status })),
      )
      .returning({ id: appUser.id });
    logins[status] = rows.map((r) => r.id);
  }
  // Dwarka people to archive (active) and to unarchive (archived), one per persona each.
  const toArchive = { active: [] as string[], archived: [] as string[] };
  for (const status of ['active', 'archived'] as const) {
    const people = await ctx.database.db
      .insert(person)
      .values(
        PERSONAS.map((p) => ({
          legalName: `Archive ${status} ${p}`,
          displayName: p,
          locality: 'Whitefield',
          status,
        })),
      )
      .returning({ id: person.id });
    await ctx.database.db.insert(membership).values(
      people.map((s) => ({
        personId: s.id,
        unitId: dwarka.id,
        unitKind: 'bhakti_vriksha' as const,
        role: 'member' as const,
      })),
    );
    toArchive[status] = people.map((r) => r.id);
  }
  const nextToArchive = { active: 0, archived: 0 };
  const privacyPools = {
    consent: [] as string[],
    withdraw: [] as string[],
    visibility: [] as string[],
  };
  for (const pool of ['consent', 'withdraw', 'visibility'] as const) {
    const people = await ctx.database.db
      .insert(person)
      .values(
        PERSONAS.map((p) => ({
          legalName: `Privacy ${pool} ${p}`,
          displayName: p,
          locality: 'Hoodi',
        })),
      )
      .returning({ id: person.id });
    await ctx.database.db.insert(membership).values(
      people.map((s) => ({
        personId: s.id,
        unitId: dwarka.id,
        unitKind: 'bhakti_vriksha' as const,
        role: 'member' as const,
      })),
    );
    if (pool === 'withdraw') {
      await ctx.database.db.insert(personConsent).values(
        people.map((s) => ({
          personId: s.id,
          noticeVersion: 'test',
          method: 'paper' as const,
          recordedBy: member?.id ?? s.id,
        })),
      );
    }
    privacyPools[pool] = people.map((r) => r.id);
  }
  const nextPrivacy = { consent: 0, withdraw: 0, visibility: 0 };
  // Enough of each for every row and persona.
  const leaderIds: string[] = [];
  const circleIds: string[] = [];
  for (let i = 0; i < 24; i++) {
    leaderIds.push((await newPerson(ctx.database, { name: `Leader ${String(i)}` })).personId);
    const { personId } = await newPerson(ctx.database);
    circleIds.push(
      await ctx.database.db.transaction(async (tx) => {
        const [circle] = await tx
          .insert(orgUnit)
          .values({ kind: 'circle', name: `Fixture circle ${String(i)}` })
          .returning({ id: orgUnit.id });
        if (!circle) throw new Error('insert failed');
        await tx
          .insert(membership)
          .values({ personId, unitId: circle.id, unitKind: 'circle', role: 'leader' });
        return circle.id;
      }),
    );
  }
  const dwarkaLeaderIds: string[] = [];
  for (let i = 0; i < 12; i++) {
    const { personId } = await newPerson(ctx.database, { bv: dwarka.id });
    await ctx.database.db
      .insert(membership)
      .values({ personId, unitId: dwarka.id, unitKind: 'bhakti_vriksha', role: 'leader' });
    dwarkaLeaderIds.push(personId);
  }
  const requestIds = (
    await ctx.database.db
      .insert(accountRequest)
      .values(
        Array.from({ length: 12 }, (_, i) => ({
          email: `applicant-${String(i)}@example.com`,
          name: `Applicant ${String(i)}`,
          locality: 'Hoodi',
          unitId: dwarka.id,
          noticeVersion: 'test',
        })),
      )
      .returning({ id: accountRequest.id })
  ).map((r) => r.id);
  let next = 0;
  const nextLogin = { invited: 0, disabled: 0 };
  fx = {
    nextDwarkaPersonFor: (pool) => privacyPools[pool][nextPrivacy[pool]++] ?? '',
    nextDwarkaPersonToArchive: (status) => toArchive[status][nextToArchive[status]++] ?? '',
    nextDwarkaLogin: (status) => logins[status][nextLogin[status]++] ?? '',
    nextLeaderId: () => leaderIds.pop() ?? '',
    nextDwarkaLeaderId: () => dwarkaLeaderIds.pop() ?? '',
    nextRequestId: () => requestIds.pop() ?? '',
    unitVersion: async (unitId) => {
      const [row] = await ctx.database.db
        .select({ v: orgUnit.version })
        .from(orgUnit)
        .where(eq(orgUnit.id, unitId));
      return row?.v ?? 0;
    },
    nextCircleId: () => circleIds.pop() ?? '',
    dwarkaMemberId: member?.personId ?? '',
    dwarkaUnitId: dwarka.id,
    dwarkaSectorId: dwarka.parentId ?? '',
    memberUserId: member?.id ?? '',
    nextDwarkaPersonWithoutLogin: () => spare[next++]?.id ?? '',
    versionOf: async (personId) => {
      const [row] = await ctx.database.db
        .select({ v: person.version })
        .from(person)
        .where(eq(person.id, personId));
      return row?.v ?? 0;
    },
  };
});
afterAll(async () => {
  await ctx.close();
});

async function sessionFor(persona: Persona): Promise<CookieJar> {
  // A fresh sign-in per check: logout rows revoke sessions, so nothing may be shared.
  return persona === 'anonymous' ? {} : signIn(ctx.app, EMAIL[persona]);
}

describe.each(MATRIX)('$method $route', (row) => {
  it.each(PERSONAS)('%s', async (persona) => {
    const jar = await sessionFor(persona);
    const session = withSession(jar);
    const res = await ctx.app.inject({
      method: row.method,
      url: row.url(fx),
      ...(row.body ? { payload: row.body(fx) } : {}),
      cookies: session.cookies,
      headers: { ...session.headers, ...(row.headers ? await row.headers(fx) : {}) },
    });
    expect(res.statusCode, res.body).toBe(row.expect[persona]);
  });
});

describe('matrix coverage', () => {
  it('has rows for every /api/v1 endpoint in the OpenAPI document', async () => {
    const doc = (await ctx.app.inject({ method: 'GET', url: '/docs/json' })).json<{
      paths: Record<string, Record<string, unknown>>;
    }>();
    const endpoints = Object.entries(doc.paths).flatMap(([path, ops]) =>
      Object.keys(ops).map((m) => `${m.toUpperCase()} ${path}`),
    );
    const covered = new Set(MATRIX.map((r) => `${r.method} ${r.route}`));
    const missing = endpoints.filter(
      (e) => e.includes(' /api/v1/') && !covered.has(e) && !NOT_IN_MATRIX.has(e),
    );
    expect(missing, 'endpoints with no permission-matrix rows').toEqual([]);
  });
});
