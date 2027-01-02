/** A parent adds and looks after their own children (ADR 0031). */
import { auditLog, person } from '@iwapp/db';
import { TEST_USERS } from '@iwapp/seed';
import type { ChildListResponse, LeaderNoticeListResponse, MemberDetail } from '@iwapp/shared';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from '../../../test/app.ts';
import { newPerson, unitIdOf } from '../../../test/people.ts';
import { signIn, withSession, type CookieJar } from '../../../test/session.ts';

let ctx: Awaited<ReturnType<typeof seededApp>>;
let admin: CookieJar;
let leader: CookieJar; // leads Dwarka
let dwarka: string;
beforeAll(async () => {
  ctx = await seededApp();
  admin = await signIn(ctx.app, TEST_USERS.admin.email);
  leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
  dwarka = await unitIdOf(ctx.database, 'Dwarka Bhakti Vriksha');
});
afterAll(async () => {
  await ctx.close();
});

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
async function call(
  jar: CookieJar,
  method: Method,
  path: string,
  payload?: object,
  headers: Record<string, string> = {},
) {
  const s = withSession(jar);
  return ctx.app.inject({
    method,
    url: `/api/v1${path}`,
    ...(payload ? { payload } : {}),
    cookies: s.cookies,
    headers: { ...s.headers, ...headers },
  });
}
/** Someone with a login, signed in. */
async function parentIn(name: string, bv?: string) {
  const p = await newPerson(ctx.database, { name, ...(bv ? { bv } : {}) });
  return { ...p, jar: await signIn(ctx.app, p.email) };
}
const yearsAgo = (years: number) => `${String(new Date().getFullYear() - years)}-01-01`;
const add = (jar: CookieJar, body: object) =>
  call(jar, 'POST', '/children', { dob: yearsAgo(8), agreed: true, ...body });
const childrenOf = async (jar: CookieJar) =>
  (await call(jar, 'GET', '/children')).json<ChildListResponse>().items;

describe('POST /api/v1/children', () => {
  it('adds the child to the parent’s BV, with the parent as guardian and their consent', async () => {
    const radha = await parentIn('Radha Parent', dwarka);
    const res = await add(radha.jar, { name: 'Gopal Child' });
    expect(res.statusCode, res.body).toBe(201);
    const child = res.json<MemberDetail>();
    expect(child).toMatchObject({
      displayName: 'Gopal Child',
      isMinor: true,
      guardian: { id: radha.personId },
      units: [{ id: dwarka, role: 'member' }],
      consent: { status: 'given', method: 'guardian' },
      editable: 'own',
    });
    const [parent] = await ctx.database.db
      .select()
      .from(person)
      .where(eq(person.id, radha.personId));
    expect(child.locality).toBe(parent?.locality);
    expect(await childrenOf(radha.jar)).toEqual([
      { id: child.id, displayName: 'Gopal Child', bhaktiVriksha: 'Dwarka Bhakti Vriksha' },
    ]);
    for (const action of ['member.create', 'consent.give']) {
      const rows = await ctx.database.db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, action), eq(auditLog.entityId, child.id)));
      expect(rows, action).toHaveLength(1);
    }
  });

  it('tells the BV’s leaders, who added whom', async () => {
    const parent = await parentIn('Notice Parent', dwarka);
    const child = (await add(parent.jar, { name: 'Notice Child' })).json<MemberDetail>();
    const { items } = (await call(leader, 'GET', '/notices')).json<LeaderNoticeListResponse>();
    expect(items.find((n) => n.person.id === child.id)).toMatchObject({
      person: { displayName: 'Notice Child' },
      from: null,
      to: { id: dwarka },
      guardian: { id: parent.personId, displayName: 'Notice Parent' },
    });
    const own = (await call(parent.jar, 'GET', '/notices')).json<LeaderNoticeListResponse>();
    expect(own.items).toEqual([]);
  });

  it('does not notify a leader about their own child', async () => {
    const child = (await add(leader, { name: 'Leaders Own' })).json<MemberDetail>();
    const { items } = (await call(leader, 'GET', '/notices')).json<LeaderNoticeListResponse>();
    expect(items.map((n) => n.person.id)).not.toContain(child.id);
  });

  it('a parent in no BV adds a child in no BV', async () => {
    const parent = await parentIn('No Bv Parent');
    const child = (await add(parent.jar, { name: 'No Bv Child' })).json<MemberDetail>();
    expect(child.units).toEqual([]);
  });

  it('refuses without consent, and someone who is 18 or not born yet; nothing is stored', async () => {
    const parent = await parentIn('Strict Parent', dwarka);
    expect((await add(parent.jar, { name: 'X', agreed: false })).statusCode).toBe(400);
    expect((await add(parent.jar, { name: 'X', dob: yearsAgo(18) })).json()).toMatchObject({
      status: 400,
      code: 'NOT_A_CHILD',
    });
    expect((await add(parent.jar, { name: 'X', dob: yearsAgo(-1) })).json()).toMatchObject({
      status: 400,
      code: 'DOB_IN_FUTURE',
    });
    expect(await childrenOf(parent.jar)).toEqual([]);
  });

  it('refuses a parent who is under 18 themselves', async () => {
    const teen = await parentIn('Teen', dwarka);
    await ctx.database.db
      .update(person)
      .set({ birthYear: new Date().getFullYear() - 15 })
      .where(eq(person.id, teen.personId));
    expect((await add(teen.jar, { name: 'Little One' })).json()).toMatchObject({
      status: 400,
      code: 'GUARDIAN_INVALID',
    });
  });

  it('warns when the other parent already added them, and adds anyway if told to', async () => {
    const mother = await parentIn('Mother', dwarka);
    const father = await parentIn('Father', dwarka);
    await add(mother.jar, { name: 'Lalita Sundari' });
    const again = await add(father.jar, { name: 'Lalitha Sundari' });
    expect(again.json()).toMatchObject({ status: 409, code: 'CHILD_MAY_EXIST' });
    expect(again.body).toContain('Lalita Sundari');
    // A much older child with a similar name is someone else.
    expect((await add(father.jar, { name: 'Lalita Sundari', dob: yearsAgo(15) })).statusCode).toBe(
      201,
    );
    expect((await add(father.jar, { name: 'Lalitha Sundari', addAnyway: true })).statusCode).toBe(
      201,
    );
  });
});

describe('a child’s profile, for their guardian', () => {
  async function family() {
    const parent = await parentIn(`Parent ${crypto.randomUUID()}`, dwarka);
    const res = await add(parent.jar, { name: `Child ${crypto.randomUUID()}`, addAnyway: true });
    return { parent, child: res.json<MemberDetail>() };
  }
  const v = (n: number) => ({ 'if-match': `"${String(n)}"` });

  it('the guardian sees and corrects it, but not the fields only leaders change', async () => {
    const { parent, child } = await family();
    const path = `/members/${child.id}`;
    const saved = await call(parent.jar, 'PATCH', path, { phone: '98765 43210' }, v(1));
    expect(saved.json()).toMatchObject({ phoneE164: '+919876543210', version: 2 });
    // ...which the BV's leaders don't see (ADR 0024).
    expect((await call(leader, 'GET', path)).json<MemberDetail>().phoneE164).toBeNull();
    const notes = await call(parent.jar, 'PATCH', path, { notes: 'x' }, v(2));
    expect(notes.statusCode).toBe(403);
  });

  it('other members can’t open it', async () => {
    const { child } = await family();
    const stranger = await parentIn('Stranger', dwarka);
    expect((await call(stranger.jar, 'GET', `/members/${child.id}`)).statusCode).toBe(403);
  });

  it('the guardian can’t change the date of birth so that they stop being a child', async () => {
    const { parent, child } = await family();
    const path = `/members/${child.id}`;
    for (const body of [{ dob: yearsAgo(30) }, { dob: null, birthYear: null }]) {
      expect((await call(parent.jar, 'PATCH', path, body, v(1))).json()).toMatchObject({
        status: 400,
        code: 'NOT_A_CHILD',
      });
    }
    const fixed = await call(parent.jar, 'PATCH', path, { dob: yearsAgo(9) }, v(1));
    expect(fixed.statusCode, fixed.body).toBe(200);
  });

  it('the guardian withdraws consent, gives it again, and chooses who sees what', async () => {
    const { parent, child } = await family();
    const path = `/members/${child.id}`;
    const withdrawn = await call(parent.jar, 'POST', `${path}/consent/withdraw`);
    expect(withdrawn.json()).toMatchObject({ consent: { status: 'withdrawn' } });
    const self = await call(parent.jar, 'POST', `${path}/consent`, { method: 'self' });
    expect(self.json()).toMatchObject({ code: 'CONSENT_METHOD' });
    const paper = await call(parent.jar, 'POST', `${path}/consent`, { method: 'paper' });
    expect(paper.json()).toMatchObject({ code: 'CONSENT_METHOD' });
    const given = await call(parent.jar, 'POST', `${path}/consent`, { method: 'guardian' });
    expect(given.json()).toMatchObject({ consent: { status: 'given', method: 'guardian' } });
    const seen = await call(parent.jar, 'PUT', `${path}/visibility`, { personal: 'admins' });
    expect(seen.json()).toMatchObject({ visibility: { personal: 'admins' } });
  });

  it('only the guardian gives consent as "guardian", and never for an adult', async () => {
    const { parent, child } = await family();
    await call(parent.jar, 'POST', `/members/${child.id}/consent/withdraw`);
    for (const [jar, id] of [
      [leader, child.id],
      [admin, parent.personId],
    ] as const) {
      const res = await call(jar, 'POST', `/members/${id}/consent`, { method: 'guardian' });
      expect(res.json()).toMatchObject({ status: 400, code: 'CONSENT_METHOD' });
    }
  });

  it('ends when they turn 18: the profile is theirs', async () => {
    const { parent, child } = await family();
    await ctx.database.db
      .update(person)
      .set({ dob: yearsAgo(18), birthYear: new Date().getFullYear() - 18 })
      .where(eq(person.id, child.id));
    expect((await call(parent.jar, 'GET', `/members/${child.id}`)).statusCode).toBe(403);
    expect(await childrenOf(parent.jar)).toEqual([]);
  });

  it('an archived child leaves the list', async () => {
    const { parent, child } = await family();
    const res = await call(leader, 'POST', `/members/${child.id}/archive`, undefined, v(1));
    expect(res.statusCode, res.body).toBe(200);
    expect(await childrenOf(parent.jar)).toEqual([]);
  });
});
