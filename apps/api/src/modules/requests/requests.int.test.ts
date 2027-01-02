/** Account requests (C6, specs/features/member-requests.md). A numbers are its scenarios. */
import {
  accountRequest,
  appUser,
  auditLog,
  membership,
  orgUnit,
  person,
  personConsent,
} from '@iwapp/db';
import { TEST_USERS } from '@iwapp/seed';
import type {
  AccountRequest,
  AccountRequestListResponse,
  ApplicantState,
  ApproveAccountRequestResponse,
  MeResponse,
} from '@iwapp/shared';
import { PRIVACY_NOTICE_VERSION } from '@iwapp/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from '../../../test/app.ts';
import { newPerson, unitIdOf } from '../../../test/people.ts';
import { applyAs, signIn, withSession, type CookieJar } from '../../../test/session.ts';

let ctx: Awaited<ReturnType<typeof seededApp>>;
let admin: CookieJar;
let preacher: CookieJar;
let leader: CookieJar; // leads Dwarka
let otherLeader: CookieJar; // leads Srirangam, in Circle 2
let circleLeader: CookieJar; // leads Circle 1, above Dwarka
let dwarka: string;
beforeAll(async () => {
  ctx = await seededApp();
  admin = await signIn(ctx.app, TEST_USERS.admin.email);
  preacher = await signIn(ctx.app, TEST_USERS.preacher.email);
  leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
  otherLeader = await signIn(ctx.app, TEST_USERS.otherLeader.email);
  circleLeader = await signIn(ctx.app, TEST_USERS.circleLeader.email);
  dwarka = await unitIdOf(ctx.database, 'Dwarka Bhakti Vriksha');
});
afterAll(async () => {
  await ctx.close();
});

async function call(
  jar: CookieJar,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  payload?: object,
) {
  return ctx.app.inject({
    method,
    url: `/api/v1${path}`,
    ...(payload ? { payload } : {}),
    ...withSession(jar),
  });
}

let n = 0;
const newEmail = () => `newcomer-${String(++n)}@example.com`;
const form = (over: object = {}) => ({ name: 'Nitya', locality: 'Hoodi', agreed: true, ...over });
const stateOf = async (jar: CookieJar) =>
  (await call(jar, 'GET', '/account-request')).json<ApplicantState>();
const rowsFor = (email: string) =>
  ctx.database.db.select().from(accountRequest).where(eq(accountRequest.email, email));
const loginOf = async (email: string) =>
  (await ctx.database.db.select().from(appUser).where(eq(appUser.email, email)))[0];
const auditOf = (entityId: string) =>
  ctx.database.db.select().from(auditLog).where(eq(auditLog.entityId, entityId));

/** Someone asks for access; returns them and their request's id. */
async function asked(over: object = {}) {
  const email = newEmail();
  const jar = await applyAs(ctx.app, email);
  const res = await call(jar, 'POST', '/account-request', form(over));
  expect(res.statusCode, res.body).toBe(204);
  return { email, jar, id: (await rowsFor(email))[0]?.id ?? '' };
}
async function visibleTo(jar: CookieJar): Promise<AccountRequest[]> {
  const res = await call(jar, 'GET', '/account-requests?limit=100');
  return res.json<AccountRequestListResponse>().items;
}

describe('asking for access', () => {
  it('A1: a request waits, with the notice they agreed to; the audit log has no name', async () => {
    const { email, jar, id } = await asked({ unitId: dwarka });
    const [row] = await rowsFor(email);
    expect(row).toMatchObject({ name: 'Nitya', noticeVersion: PRIVACY_NOTICE_VERSION });
    expect(await stateOf(jar)).toMatchObject({ email, status: 'pending' });
    const audit = await auditOf(id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'accountRequest.create', actorId: null });
    expect(JSON.stringify(audit)).not.toMatch(/Nitya|newcomer/);
  });

  it('A2, A3: refuses without agreement, name or locality, and stores nothing', async () => {
    const email = newEmail();
    const jar = await applyAs(ctx.app, email);
    const bad = [{ agreed: false }, { agreed: undefined }, { name: ' ' }, { locality: undefined }];
    for (const over of bad) {
      const res = await call(jar, 'POST', '/account-request', form(over));
      expect(res.statusCode, JSON.stringify(over)).toBe(400);
    }
    expect(await rowsFor(email)).toEqual([]);
    expect(await stateOf(jar)).toMatchObject({ status: 'none' });
  });

  it('A6: one open request at a time, even when sent twice at once', async () => {
    const email = newEmail();
    const jar = await applyAs(ctx.app, email);
    const both = await Promise.all([1, 2].map(() => call(jar, 'POST', '/account-request', form())));
    expect(both.map((r) => r.statusCode).sort()).toEqual([204, 409]);
    expect(both.find((r) => r.statusCode === 409)?.json()).toMatchObject({
      code: 'REQUEST_PENDING',
    });
  });

  it('A14: withdrawing deletes it, and they can ask again', async () => {
    const { email, jar, id } = await asked();
    expect((await call(jar, 'DELETE', '/account-request')).statusCode).toBe(204);
    expect(await rowsFor(email)).toEqual([]);
    expect((await auditOf(id)).map((a) => a.action)).toContain('accountRequest.withdraw');
    expect((await call(jar, 'DELETE', '/account-request')).statusCode).toBe(404);
    expect((await call(jar, 'POST', '/account-request', form())).statusCode).toBe(204);
  });

  it('accepts only an active Bhakti Vriksha', async () => {
    const jar = await applyAs(ctx.app, newEmail());
    const sector = await unitIdOf(ctx.database, 'Sector 1.1');
    const res = await call(jar, 'POST', '/account-request', form({ unitId: sector }));
    expect(res.json()).toMatchObject({ status: 404, code: 'UNIT_NOT_FOUND' });
    const { bhaktiVrikshas } = await stateOf(jar);
    expect(bhaktiVrikshas).toHaveLength(36);
    expect(Object.keys(bhaktiVrikshas[0] ?? {}).sort()).toEqual(['id', 'name']);
  });
});

describe('the applicant cookie', () => {
  it('opens the request form and nothing else', async () => {
    const jar = await applyAs(ctx.app, newEmail());
    for (const path of ['/me', '/units', '/members', '/account-requests']) {
      expect((await call(jar, 'GET', path)).statusCode, path).toBe(401);
    }
    // Nor does it work in the access token's place, or an access token in its place.
    expect((await call({ access: jar.applicant }, 'GET', '/me')).statusCode).toBe(401);
    const swapped = { applicant: admin.access };
    expect((await call(swapped, 'GET', '/account-request')).statusCode).toBe(401);
  });

  it('needs the CSRF header to submit, like every other change', async () => {
    const jar = await applyAs(ctx.app, newEmail());
    const res = await call({ applicant: jar.applicant }, 'POST', '/account-request', form());
    expect(res.json()).toMatchObject({ status: 403, code: 'CSRF_FAILED' });
  });

  it('is not given to someone whose login is disabled', async () => {
    const { email } = await newPerson(ctx.database, { login: 'disabled' });
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/test-login',
      payload: { email },
    });
    expect(res.json()).toMatchObject({ code: 'ACCOUNT_DISABLED' });
    expect(res.cookies).toEqual([]);
  });
});

describe('who sees a request', () => {
  it('A5: with a BV, its leaders, those above, the posts and admins; not leaders elsewhere', async () => {
    const { id, email } = await asked({ unitId: dwarka });
    for (const jar of [leader, circleLeader, preacher, admin]) {
      expect((await visibleTo(jar)).find((r) => r.id === id)).toMatchObject({
        name: 'Nitya',
        email,
        bhaktiVriksha: { id: dwarka, name: 'Dwarka Bhakti Vriksha' },
      });
    }
    expect((await visibleTo(otherLeader)).map((r) => r.id)).not.toContain(id);
    expect((await call(otherLeader, 'POST', `/account-requests/${id}/decline`)).statusCode).toBe(
      403,
    );
  });

  it('A4: with no BV, only admins and the two posts', async () => {
    const { id } = await asked();
    for (const jar of [preacher, admin]) {
      expect((await visibleTo(jar)).map((r) => r.id)).toContain(id);
    }
    for (const jar of [leader, circleLeader]) {
      expect((await visibleTo(jar)).map((r) => r.id)).not.toContain(id);
      expect((await call(jar, 'POST', `/account-requests/${id}/approve`, {})).statusCode).toBe(403);
    }
    // A post holder can add someone to no BV this way.
    expect((await call(preacher, 'POST', `/account-requests/${id}/approve`, {})).statusCode).toBe(
      200,
    );
  });

  it('treats an archived BV as none chosen', async () => {
    const db = ctx.database.db;
    const unitId = await db.transaction(async (tx) => {
      const sectorId = await unitIdOf(ctx.database, 'Sector 1.1');
      const [bv] = await tx
        .insert(orgUnit)
        .values({ kind: 'bhakti_vriksha', name: 'Soon archived', parentId: sectorId })
        .returning({ id: orgUnit.id });
      const { personId } = await newPerson(ctx.database);
      await tx
        .insert(membership)
        .values({ personId, unitId: bv?.id ?? '', unitKind: 'bhakti_vriksha', role: 'leader' });
      return bv?.id ?? '';
    });
    const { id } = await asked({ unitId });
    expect((await visibleTo(circleLeader)).map((r) => r.id)).toContain(id);
    await db.update(orgUnit).set({ active: false }).where(eq(orgUnit.id, unitId));
    expect((await visibleTo(circleLeader)).map((r) => r.id)).not.toContain(id);
    expect((await visibleTo(admin)).find((r) => r.id === id)?.bhaktiVriksha).toBeNull();
    const res = await call(admin, 'POST', `/account-requests/${id}/approve`, {});
    const { personId } = res.json<ApproveAccountRequestResponse>();
    expect(await db.select().from(membership).where(eq(membership.personId, personId))).toEqual([]);
  });

  it('pages through them, with the total for the menu', async () => {
    await asked();
    await asked();
    const first = (
      await call(admin, 'GET', '/account-requests?limit=1')
    ).json<AccountRequestListResponse>();
    expect(first.items).toHaveLength(1);
    expect(first.total).toBe((await visibleTo(admin)).length);
    const second = (
      await call(admin, 'GET', `/account-requests?limit=1&cursor=${first.nextCursor ?? ''}`)
    ).json<AccountRequestListResponse>();
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
  });

  it('shows the Requests page to leaders, the posts and admins only', async () => {
    const can = async (jar: CookieJar) =>
      (await call(jar, 'GET', '/me')).json<MeResponse>().capabilities.includes('requests.answer');
    expect(await Promise.all([leader, preacher, admin].map(can))).toEqual([true, true, true]);
    expect(await can(await signIn(ctx.app, TEST_USERS.member.email))).toBe(false);
  });
});

describe('answering', () => {
  const approve = (jar: CookieJar, id: string, personId?: string) =>
    call(jar, 'POST', `/account-requests/${id}/approve`, personId ? { personId } : {});
  const consentsOf = (personId: string) =>
    ctx.database.db.select().from(personConsent).where(eq(personConsent.personId, personId));

  it('A8: a leader approves with a new member, who joins the BV, has consented, and can sign in', async () => {
    const { id, email, jar } = await asked({ unitId: dwarka, name: 'Brand New' });
    const res = await approve(leader, id);
    expect(res.statusCode, res.body).toBe(200);
    const { personId, userId } = res.json<ApproveAccountRequestResponse>();
    const db = ctx.database.db;
    const [p] = await db.select().from(person).where(eq(person.id, personId));
    expect(p).toMatchObject({
      legalName: 'Brand New',
      displayName: 'Brand New',
      locality: 'Hoodi',
    });
    expect(
      await db.select().from(membership).where(eq(membership.personId, personId)),
    ).toMatchObject([{ unitId: dwarka, role: 'member', endDate: null }]);
    expect(await consentsOf(personId)).toMatchObject([
      { method: 'self', noticeVersion: PRIVACY_NOTICE_VERSION, recordedBy: userId },
    ]);
    expect(await loginOf(email)).toMatchObject({ id: userId, isAdmin: false, status: 'invited' });

    expect(await rowsFor(email)).toEqual([]);
    expect(await stateOf(jar)).toMatchObject({ status: 'has_login' });
    expect((await call(jar, 'POST', '/account-request', form())).json()).toMatchObject({
      code: 'HAS_LOGIN',
    });
    const me = (await call(await signIn(ctx.app, email), 'GET', '/me')).json<MeResponse>();
    expect(me.person.id).toBe(personId);
    expect(me.capabilities).not.toContain('requests.answer');
    expect((await auditOf(id)).map((a) => a.action)).toContain('accountRequest.approve');
  });

  it('A7: linking uses the existing member: no second person, and their BV stays', async () => {
    const existing = await newPerson(ctx.database, { login: 'none', bv: dwarka });
    const { id, email } = await asked({ unitId: dwarka });
    const before = await ctx.database.db.$count(person);
    const res = await approve(leader, id, existing.personId);
    expect(res.statusCode, res.body).toBe(200);
    expect(await ctx.database.db.$count(person)).toBe(before);
    expect((await loginOf(email))?.personId).toBe(existing.personId);
    expect(await consentsOf(existing.personId)).toHaveLength(1);
  });

  it('A9: a leader can link only to a member they can open; nothing changes', async () => {
    const puri = await unitIdOf(ctx.database, 'Puri Bhakti Vriksha');
    const outside = await newPerson(ctx.database, { login: 'none', bv: puri });
    const { id, email } = await asked({ unitId: dwarka });
    expect((await approve(leader, id, outside.personId)).statusCode).toBe(403);
    expect(await loginOf(email)).toBeUndefined();
    expect(await rowsFor(email)).toHaveLength(1);
  });

  it('refuses a member who has a login, or is archived; the request stays', async () => {
    const { id, email } = await asked({ unitId: dwarka });
    const has = await newPerson(ctx.database, { bv: dwarka });
    expect((await approve(admin, id, has.personId)).json()).toMatchObject({
      status: 409,
      code: 'PERSON_HAS_ACCOUNT',
    });
    const gone = await newPerson(ctx.database, { login: 'none', bv: dwarka });
    await ctx.database.db
      .update(person)
      .set({ status: 'archived' })
      .where(eq(person.id, gone.personId));
    expect((await approve(admin, id, gone.personId)).json()).toMatchObject({
      status: 409,
      code: 'MEMBER_ARCHIVED',
    });
    expect(await rowsFor(email)).toHaveLength(1);
  });

  it('does not record a consent for a minor: their guardian gives it', async () => {
    const child = await newPerson(ctx.database, { login: 'none', bv: dwarka });
    await ctx.database.db
      .update(person)
      .set({ birthYear: new Date().getFullYear() - 10 })
      .where(eq(person.id, child.personId));
    const { id } = await asked({ unitId: dwarka });
    expect((await approve(leader, id, child.personId)).statusCode).toBe(200);
    expect(await consentsOf(child.personId)).toEqual([]);
  });

  it('A13: declining forgets everything; the person sees the empty form again', async () => {
    const { id, email, jar } = await asked({ unitId: dwarka });
    expect((await call(leader, 'POST', `/account-requests/${id}/decline`)).statusCode).toBe(204);
    expect(await rowsFor(email)).toEqual([]);
    expect(await stateOf(jar)).toMatchObject({ status: 'none' });
    const audit = await auditOf(id);
    expect(audit.map((a) => a.action)).toContain('accountRequest.decline');
    expect(JSON.stringify(audit)).not.toMatch(/Nitya|newcomer/);
  });

  it('two leaders answer at the same moment: one wins, one person is created', async () => {
    const { id } = await asked({ unitId: dwarka });
    const before = await ctx.database.db.$count(person);
    const both = await Promise.all([approve(leader, id), approve(admin, id)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 404]);
    expect(await ctx.database.db.$count(person)).toBe(before + 1);
  });
});
