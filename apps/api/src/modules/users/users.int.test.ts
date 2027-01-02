import { appUser, auditLog, membership, orgUnit, person, userSession } from '@iwapp/db';
import { TEST_USERS } from '@iwapp/seed';
import { and, eq, isNull, notInArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from '../../../test/app.ts';
import { signIn, withSession, type CookieJar } from '../../../test/session.ts';

let ctx: Awaited<ReturnType<typeof seededApp>>;
let admin: CookieJar;
beforeAll(async () => {
  ctx = await seededApp();
  admin = await signIn(ctx.app, TEST_USERS.admin.email);
});
afterAll(async () => {
  await ctx.close();
});

async function personWithoutLogin() {
  const withLogin = ctx.database.db.select({ id: appUser.personId }).from(appUser);
  const [row] = await ctx.database.db
    .select()
    .from(person)
    .where(notInArray(person.id, withLogin))
    .limit(1);
  if (!row) throw new Error('fixture missing');
  return row;
}
const invite = (jar: CookieJar, payload: unknown) =>
  ctx.app.inject({
    method: 'POST',
    url: '/api/v1/users',
    payload: payload as object,
    ...withSession(jar),
  });

describe('POST /api/v1/users (invite)', () => {
  it('creates an invited login for an existing person, and audit-logs it', async () => {
    const p = await personWithoutLogin();
    const res = await invite(admin, { email: 'New.Volunteer@Example.com', personId: p.id });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      email: 'new.volunteer@example.com',
      status: 'invited',
      isAdmin: false,
    });
    const audits = await ctx.database.db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, 'user.invite'),
          eq(auditLog.entityId, res.json<{ id: string }>().id),
        ),
      );
    expect(audits).toHaveLength(1);
  });

  it('refuses a second login for the same email or the same person (409)', async () => {
    const p = await personWithoutLogin();
    expect(
      (await invite(admin, { email: TEST_USERS.member.email, personId: p.id })).json(),
    ).toMatchObject({
      status: 409,
      code: 'EMAIL_TAKEN',
    });
    const [memberUser] = await ctx.database.db
      .select()
      .from(appUser)
      .where(eq(appUser.email, TEST_USERS.member.email));
    expect(
      (await invite(admin, { email: 'other@example.com', personId: memberUser?.personId })).json(),
    ).toMatchObject({ status: 409, code: 'PERSON_HAS_ACCOUNT' });
  });

  it('404s for a person that does not exist', async () => {
    const res = await invite(admin, {
      email: 'x@example.com',
      personId: '00000000-0000-7000-8000-000000000000',
    });
    expect(res.json()).toMatchObject({ status: 404, code: 'PERSON_NOT_FOUND' });
  });

  it('an invited user can then sign in, which activates the login', async () => {
    const p = await personWithoutLogin();
    await invite(admin, { email: 'invitee@example.com', personId: p.id });
    const jar = await signIn(ctx.app, 'invitee@example.com');
    const me = await ctx.app.inject({ method: 'GET', url: '/api/v1/me', ...withSession(jar) });
    expect(me.json()).toMatchObject({ person: { id: p.id } });
  });
});

/** A new person in Dwarka BV, with no login: in scope for leader@, out of scope for other-leader@. */
async function newDwarkaPerson(name: string) {
  const db = ctx.database.db;
  const [dwarka] = await db
    .select({ id: orgUnit.id })
    .from(orgUnit)
    .where(eq(orgUnit.name, 'Dwarka Bhakti Vriksha'));
  const [p] = await db
    .insert(person)
    .values({ legalName: name, displayName: name, locality: 'Whitefield' })
    .returning();
  if (!dwarka || !p) throw new Error('fixture missing');
  await db
    .insert(membership)
    .values({ personId: p.id, unitId: dwarka.id, unitKind: 'bhakti_vriksha', role: 'member' });
  return p;
}
const loginOf = async (email: string) => {
  const [row] = await ctx.database.db.select().from(appUser).where(eq(appUser.email, email));
  if (!row) throw new Error('fixture missing');
  return row;
};
describe('POST /api/v1/users by a leader (ADR 0017)', () => {
  it('adds a login for someone in their own BV', async () => {
    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    const p = await newDwarkaPerson('Leader Recruit');
    const res = await invite(leader, { email: 'recruit@gmail.com', personId: p.id });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ displayName: 'Leader Recruit', status: 'invited' });
  });

  it('refuses someone outside their scope (403)', async () => {
    const other = await signIn(ctx.app, TEST_USERS.otherLeader.email);
    const p = await newDwarkaPerson('Out Of Scope');
    const res = await invite(other, { email: 'oos@example.com', personId: p.id });
    expect(res.json()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('refuses to make anyone an admin: only admins grant Admin (403)', async () => {
    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    const p = await newDwarkaPerson('Would Be Admin');
    const res = await invite(leader, { email: 'wba@example.com', personId: p.id, isAdmin: true });
    expect(res.json()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('two simultaneous adds for the same person: one 201, one clean 409', async () => {
    const p = await newDwarkaPerson('Double Click');
    const [a, b] = await Promise.all([
      invite(admin, { email: 'dc1@example.com', personId: p.id }),
      invite(admin, { email: 'dc2@example.com', personId: p.id }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
  });
});

describe('GET /api/v1/members/{id}/login (ADR 0030)', () => {
  const loginFor = (jar: CookieJar, personId: string) =>
    ctx.app.inject({
      method: 'GET',
      url: `/api/v1/members/${personId}/login`,
      ...withSession(jar),
    });

  it('returns the member’s login, with the version that disabling it needs', async () => {
    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    const row = await loginOf(TEST_USERS.member.email);
    const res = await loginFor(leader, row.personId);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      login: { id: row.id, email: TEST_USERS.member.email, version: row.version },
    });
  });

  it('says so when the member has no login, rather than 404', async () => {
    const p = await newDwarkaPerson('No Login Yet');
    const res = await loginFor(admin, p.id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ login: null });
  });

  it('refuses a leader outside the scope, and members, even for their own (403)', async () => {
    const { personId } = await loginOf(TEST_USERS.member.email);
    for (const who of [TEST_USERS.otherLeader.email, TEST_USERS.member.email]) {
      expect((await loginFor(await signIn(ctx.app, who), personId)).statusCode).toBe(403);
    }
  });

  it('404s for a member that does not exist', async () => {
    const res = await loginFor(admin, '00000000-0000-7000-8000-000000000000');
    expect(res.json()).toMatchObject({ status: 404, code: 'PERSON_NOT_FOUND' });
  });
});

describe('GET /api/v1/members by login (ADR 0030)', () => {
  const names = async (jar: CookieJar, query: string) => {
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/v1/members?limit=100&${query}`,
      ...withSession(jar),
    });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ items: { legalName: string }[] }>().items.map((m) => m.legalName);
  };

  it('filters by no login, by status and by admins', async () => {
    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    await newDwarkaPerson('Filter None');
    const logins = { invited: 'Filter Invited', active: 'Filter Active', disabled: 'Filter Off' };
    for (const [status, name] of Object.entries(logins)) {
      const p = await newDwarkaPerson(name);
      await ctx.database.db.insert(appUser).values({
        email: `filter-${status}@example.com`,
        personId: p.id,
        status: status as keyof typeof logins,
      });
    }
    const found = async (login: string) => names(leader, `q=Filter&login=${login}`);
    expect(await found('none')).toEqual(['Filter None']);
    expect(await found('invited')).toEqual(['Filter Invited']);
    expect(await found('active')).toEqual(['Filter Active']);
    expect(await found('disabled')).toEqual(['Filter Off']);
    expect(await names(admin, 'login=admin')).toContain(TEST_USERS.admin.name);
    expect(await names(admin, 'login=admin')).not.toContain(TEST_USERS.member.name);
  });

  it('finds a member by login email, but never outside the searcher’s scope', async () => {
    // No contact email on the profile, so only the login can match.
    const p = await newDwarkaPerson('Gopal Login');
    await invite(admin, { email: 'sign-in-only@example.com', personId: p.id });
    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    expect(await names(leader, 'q=SIGN-IN-only')).toEqual(['Gopal Login']);
    const other = await signIn(ctx.app, TEST_USERS.otherLeader.email);
    expect(await names(other, 'q=sign-in-only')).toEqual([]);
  });

  it('searches by part of a phone number, but never outside the searcher’s scope', async () => {
    const member = await loginOf(TEST_USERS.member.email); // Dwarka
    const other = await loginOf(TEST_USERS.otherLeader.email); // Srirangam
    for (const [row, phoneE164] of [
      [member, '+919845012345'],
      [other, '+919845012399'],
    ] as const) {
      await ctx.database.db.update(person).set({ phoneE164 }).where(eq(person.id, row.personId));
    }
    expect((await names(admin, 'q=98450%2012')).sort()).toEqual(
      [TEST_USERS.member.name, TEST_USERS.otherLeader.name].sort(),
    );
    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    expect(await names(leader, 'q=9845012')).toEqual([TEST_USERS.member.name]);
  });

  it('400s for a filter it does not know', async () => {
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/members?login=maybe',
      ...withSession(admin),
    });
    expect(res.json()).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
  });
});

describe('POST /api/v1/users/{id}/disable and /enable (ADR 0018)', () => {
  const act = (jar: CookieJar, id: string, action: 'disable' | 'enable', ifMatch?: string) => {
    const session = withSession(jar);
    return ctx.app.inject({
      method: 'POST',
      url: `/api/v1/users/${id}/${action}`,
      cookies: session.cookies,
      headers: { ...session.headers, ...(ifMatch ? { 'if-match': ifMatch } : {}) },
    });
  };
  /** A Dwarka member with a login, signed in once (so it's active), plus that session. */
  async function activeDwarkaLogin(name: string) {
    const p = await newDwarkaPerson(name);
    const email = `${name.toLowerCase().replaceAll(' ', '.')}@example.com`;
    await invite(admin, { email, personId: p.id });
    const jar = await signIn(ctx.app, email);
    return { user: await loginOf(email), jar };
  }
  const liveSessions = (userId: string) =>
    ctx.database.db
      .select()
      .from(userSession)
      .where(and(eq(userSession.userId, userId), isNull(userSession.revokedAt)));

  it('a leader disables a login in their BV: signed out at once, audit-logged', async () => {
    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    const { user, jar } = await activeDwarkaLogin('Leaving Soon');
    expect(await liveSessions(user.id)).toHaveLength(1);

    const res = await act(leader, user.id, 'disable', `"${String(user.version)}"`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ status: 'disabled', version: user.version + 1 });
    expect(res.headers.etag).toBe(`"${String(user.version + 1)}"`);

    expect(await liveSessions(user.id)).toHaveLength(0);
    const me = await ctx.app.inject({ method: 'GET', url: '/api/v1/me', ...withSession(jar) });
    expect(me.statusCode).toBe(401);
    const audits = await ctx.database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'user.disable'), eq(auditLog.entityId, user.id)));
    expect(audits.map((a) => a.changes)).toEqual([{ status: { old: 'active', new: 'disabled' } }]);
  });

  it('enable puts a login back to active if they had signed in, else to invited', async () => {
    const { user } = await activeDwarkaLogin('Came Back');
    await act(admin, user.id, 'disable', `"${String(user.version)}"`);
    const back = await act(admin, user.id, 'enable', `"${String(user.version + 1)}"`);
    expect(back.json()).toMatchObject({ status: 'active' });

    const p = await newDwarkaPerson('Never Signed');
    const invited = (await invite(admin, { email: 'never@example.com', personId: p.id })).json<{
      id: string;
    }>();
    await act(admin, invited.id, 'disable', '"1"');
    const again = await act(admin, invited.id, 'enable', '"2"');
    expect(again.json()).toMatchObject({ status: 'invited' });
  });

  it('refuses a leader outside the scope (403) and a leader disabling an admin (403)', async () => {
    const other = await signIn(ctx.app, TEST_USERS.otherLeader.email);
    const { user } = await activeDwarkaLogin('Out Of Reach');
    expect((await act(other, user.id, 'disable', '"2"')).json()).toMatchObject({ status: 403 });

    const p = await newDwarkaPerson('Dwarka Admin');
    const adminLogin = (
      await invite(admin, { email: 'dwarka.admin@example.com', personId: p.id, isAdmin: true })
    ).json<{ id: string }>();
    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    expect((await act(leader, adminLogin.id, 'disable', '"1"')).json()).toMatchObject({
      status: 403,
    });
    expect((await act(admin, adminLogin.id, 'disable', '"1"')).statusCode).toBe(200);
  });

  it('nobody disables their own login, admins included (409)', async () => {
    const self = await loginOf(TEST_USERS.admin.email);
    const res = await act(admin, self.id, 'disable', `"${String(self.version)}"`);
    expect(res.json()).toMatchObject({ status: 409, code: 'CANNOT_DISABLE_SELF' });
  });

  it('needs If-Match (428), refuses a stale one (412) and a repeat (409)', async () => {
    const { user } = await activeDwarkaLogin('Version Check');
    expect((await act(admin, user.id, 'disable')).json()).toMatchObject({
      status: 428,
      code: 'IF_MATCH_REQUIRED',
    });
    expect((await act(admin, user.id, 'disable', '"1"')).json()).toMatchObject({
      status: 412,
      code: 'VERSION_MISMATCH',
    });
    const current = `"${String(user.version)}"`;
    expect((await act(admin, user.id, 'disable', current)).statusCode).toBe(200);
    const fresh = `"${String(user.version + 1)}"`;
    expect((await act(admin, user.id, 'disable', fresh)).json()).toMatchObject({
      status: 409,
      code: 'USER_ALREADY_DISABLED',
    });
    expect((await act(admin, user.id, 'enable', fresh)).statusCode).toBe(200);
    expect(
      (await act(admin, user.id, 'enable', `"${String(user.version + 2)}"`)).json(),
    ).toMatchObject({ status: 409, code: 'USER_NOT_DISABLED' });
  });

  it('two simultaneous disables: one 200, one 412', async () => {
    const { user } = await activeDwarkaLogin('Double Disable');
    const v = `"${String(user.version)}"`;
    const [a, b] = await Promise.all([
      act(admin, user.id, 'disable', v),
      act(admin, user.id, 'disable', v),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 412]);
  });

  it('refuses members before revealing whether the login exists (403)', async () => {
    const member = await signIn(ctx.app, TEST_USERS.member.email);
    const res = await act(member, '00000000-0000-7000-8000-000000000000', 'disable', '"1"');
    expect(res.json()).toMatchObject({ status: 403 });
  });
});
