import { appUser, auditLog, membership, orgUnit, person } from '@iwapp/db';
import { TEST_USERS } from '@iwapp/seed';
import type { MemberDetail, MemberListResponse } from '@iwapp/shared';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from '../../../test/app.ts';
import { signIn, withSession, type CookieJar } from '../../../test/session.ts';

let ctx: Awaited<ReturnType<typeof seededApp>>;
const jars: Record<string, CookieJar> = {};
let memberId: string;

beforeAll(async () => {
  ctx = await seededApp();
  for (const [key, u] of Object.entries(TEST_USERS)) jars[key] = await signIn(ctx.app, u.email);
  const [row] = await ctx.database.db
    .select()
    .from(appUser)
    .where(eq(appUser.email, TEST_USERS.member.email));
  memberId = row?.personId ?? '';
});
afterAll(async () => {
  await ctx.close();
});

const get = (who: string, url: string) =>
  ctx.app.inject({ method: 'GET', url, ...withSession(jars[who] ?? {}) });
const patch = (who: string, body: object, ifMatch?: string) => {
  const s = withSession(jars[who] ?? {});
  return ctx.app.inject({
    method: 'PATCH',
    url: `/api/v1/members/${memberId}`,
    payload: body,
    cookies: s.cookies,
    headers: { ...s.headers, ...(ifMatch === undefined ? {} : { 'if-match': ifMatch }) },
  });
};
async function allPages(who: string, limit: number) {
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const res = await get(
      who,
      `/api/v1/members?limit=${String(limit)}${cursor ? `&cursor=${cursor}` : ''}`,
    );
    const body = res.json<MemberListResponse>();
    ids.push(...body.items.map((m) => m.id));
    cursor = body.nextCursor;
  } while (cursor);
  return ids;
}

describe('GET /api/v1/members', () => {
  it('an admin pages through all 300 people, with no duplicates or gaps', async () => {
    const ids = await allPages('admin', 70);
    expect(ids).toHaveLength(300);
    expect(new Set(ids).size).toBe(300);
  });

  it("a BV leader sees exactly their BV's people, filtered in SQL", async () => {
    const items = (await get('bvLeader', '/api/v1/members?limit=100')).json<MemberListResponse>()
      .items;
    expect(items.length).toBeGreaterThan(2);
    expect(new Set(items.map((m) => m.bhaktiVriksha))).toEqual(new Set(['Dwarka Bhakti Vriksha']));
  });

  it("a circle leader sees the members of every BV in their circle's sectors", async () => {
    const ids = await allPages('circleLeader', 100);
    const items = (
      await get('admin', '/api/v1/members?limit=100&q=Test')
    ).json<MemberListResponse>();
    expect(ids.length).toBeGreaterThan(items.items.length);
  });

  it('shows what a leader leads, even when they are in no BV', async () => {
    const [circleLeader] = (
      await get('admin', '/api/v1/members?q=Test%20Circle%20Leader')
    ).json<MemberListResponse>().items;
    expect(circleLeader).toMatchObject({
      bhaktiVriksha: null,
      leads: { name: 'Circle 1', kind: 'circle', role: 'leader' },
    });
    const [bvLeader] = (
      await get('admin', '/api/v1/members?q=Test%20BV%20Leader')
    ).json<MemberListResponse>().items;
    expect(bvLeader).toMatchObject({
      bhaktiVriksha: 'Dwarka Bhakti Vriksha',
      leads: { name: 'Dwarka Bhakti Vriksha', kind: 'bhakti_vriksha', role: 'leader' },
    });
    const [plain] = (
      await get('admin', '/api/v1/members?q=Test%20Member')
    ).json<MemberListResponse>().items;
    expect(plain?.leads).toBeNull();
  });

  it('list rows carry no contact details (data minimisation)', async () => {
    const body = (await get('admin', '/api/v1/members?limit=5')).body;
    expect(body).not.toMatch(/phone|email|@example\.com|\+91/);
  });

  it('searches names case-insensitively, and treats % literally', async () => {
    const hits = (await get('admin', '/api/v1/members?q=test%20bv')).json<MemberListResponse>()
      .items;
    expect(hits.map((m) => m.legalName)).toEqual(['Test BV Leader']);
    const none = (await get('admin', '/api/v1/members?q=%25')).json<MemberListResponse>().items;
    expect(none).toEqual([]);
  });

  it('rejects a tampered cursor with 400', async () => {
    const res = await get('admin', '/api/v1/members?cursor=not-a-cursor');
    expect(res.json()).toMatchObject({ status: 400, code: 'INVALID_CURSOR' });
  });
});

describe('GET /api/v1/members/{id}', () => {
  it('returns the profile with an ETag equal to its version', async () => {
    const res = await get('member', `/api/v1/members/${memberId}`);
    const body = res.json<MemberDetail>();
    expect(res.headers.etag).toBe(`"${String(body.version)}"`);
    expect(body.units).toContainEqual(
      expect.objectContaining({
        name: 'Dwarka Bhakti Vriksha',
        kind: 'bhakti_vriksha',
        role: 'member',
      }),
    );
  });

  it('404s for an unknown id', async () => {
    const res = await get('admin', '/api/v1/members/00000000-0000-7000-8000-000000000000');
    expect(res.json()).toMatchObject({ status: 404, code: 'MEMBER_NOT_FOUND' });
  });
});

describe('PATCH /api/v1/members/{id} (journey 5: a member corrects their own phone)', () => {
  it('normalises the phone, bumps the version, and writes an audit row with the diff', async () => {
    const before = (await get('member', `/api/v1/members/${memberId}`)).json<MemberDetail>();
    const res = await patch('member', { phone: '98765 43210' }, `"${String(before.version)}"`);
    expect(res.statusCode).toBe(200);
    const after = res.json<MemberDetail>();
    expect(after.phoneE164).toBe('+919876543210');
    expect(after.version).toBe(before.version + 1);
    expect(res.headers.etag).toBe(`"${String(after.version)}"`);

    const [audit] = await ctx.database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, 'member.update'), eq(auditLog.entityId, memberId)));
    expect(audit?.changes).toEqual({ phoneE164: { old: before.phoneE164, new: '+919876543210' } });
    expect(audit?.requestId).toBe(res.headers['x-request-id']);
  });

  it('412 when someone else saved first: the stale write changes nothing', async () => {
    const current = (await get('member', `/api/v1/members/${memberId}`)).json<MemberDetail>();
    const stale = `"${String(current.version - 1)}"`;
    const res = await patch('member', { locality: 'Varthur' }, stale);
    expect(res.json()).toMatchObject({ status: 412, code: 'VERSION_MISMATCH' });
    const [row] = await ctx.database.db.select().from(person).where(eq(person.id, memberId));
    expect(row?.locality).toBe(current.locality);
  });

  it('428 without If-Match', async () => {
    expect((await patch('member', { locality: 'Hoodi' })).json()).toMatchObject({
      status: 428,
      code: 'IF_MATCH_REQUIRED',
    });
  });

  it('400 for a phone number it cannot read, and for an empty body', async () => {
    const v = (await get('member', `/api/v1/members/${memberId}`)).json<MemberDetail>().version;
    // Long enough to pass the schema (shape), but not a number the domain rule can read.
    expect((await patch('member', { phone: '1234567' }, `"${String(v)}"`)).json()).toMatchObject({
      code: 'INVALID_PHONE',
    });
    // Too short even for the schema: rejected at the edge, before the service runs.
    expect((await patch('member', { phone: '12345' }, `"${String(v)}"`)).json()).toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    expect((await patch('member', {}, `"${String(v)}"`)).json()).toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });

  it('a save that changes nothing writes nothing and keeps the version', async () => {
    const current = (await get('member', `/api/v1/members/${memberId}`)).json<MemberDetail>();
    const res = await patch(
      'member',
      { locality: current.locality },
      `"${String(current.version)}"`,
    );
    expect(res.json<MemberDetail>().version).toBe(current.version);
  });
});

describe('Full profile fields (M1 B1, ADR 0020)', () => {
  const current = async () =>
    (await get('member', `/api/v1/members/${memberId}`)).json<MemberDetail>();
  const v = (d: MemberDetail) => `"${String(d.version)}"`;

  it('a member sets their own contact and personal fields; dob sets the birth year', async () => {
    const before = await current();
    expect(before.editable).toBe('own');
    const res = await patch(
      'member',
      { whatsapp: '98450 11111', gender: 'female', dob: '1992-03-14', hometown: 'Udupi' },
      v(before),
    );
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      whatsappE164: '+919845011111',
      gender: 'female',
      dob: '1992-03-14',
      birthYear: 1992,
      hometown: 'Udupi',
    });
  });

  it('a member cannot change leader-only fields, even alongside their own (403)', async () => {
    const before = await current();
    for (const body of [
      { notes: 'x' },
      { legalName: 'New Name' },
      { workplace: 'X', phone: null },
    ]) {
      expect((await patch('member', body, v(before))).statusCode).toBe(403);
    }
    expect((await current()).version).toBe(before.version);
  });

  it('a leader in scope changes every field, and sees editable "all"', async () => {
    const before = (await get('bvLeader', `/api/v1/members/${memberId}`)).json<MemberDetail>();
    expect(before.editable).toBe('all');
    const res = await patch(
      'bvLeader',
      {
        initiatedName: 'Radha Devi Dasi',
        workplace: 'Infosys',
        kcSinceYear: 2015,
        notes: 'Kirtan',
      },
      v(before),
    );
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ initiatedName: 'Radha Devi Dasi', kcSinceYear: 2015 });
    // The member can read the notes about them (right of access), not change them.
    expect((await current()).notes).toBe('Kirtan');
  });

  it('refuses a birth year that disagrees with the date of birth, and future dates (400)', async () => {
    const before = await current();
    expect((await patch('member', { birthYear: 1990 }, v(before))).json()).toMatchObject({
      status: 400,
      code: 'BIRTH_YEAR_MISMATCH',
    });
    expect((await patch('member', { dob: '2099-01-01' }, v(before))).json()).toMatchObject({
      status: 400,
      code: 'DOB_IN_FUTURE',
    });
  });

  it('refuses a WhatsApp number it cannot read (400)', async () => {
    const before = await current();
    expect((await patch('member', { whatsapp: 'call me' }, v(before))).json()).toMatchObject({
      status: 400,
      code: 'INVALID_WHATSAPP',
    });
  });

  it('audit-logs the new fields like any other change', async () => {
    const before = await current();
    await patch('member', { hometown: 'Mysuru' }, v(before));
    const rows = await ctx.database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, memberId), eq(auditLog.action, 'member.update')));
    expect(rows.at(-1)?.changes).toEqual({ hometown: { old: 'Udupi', new: 'Mysuru' } });
  });
});

describe('Adding and archiving members (M1 B2, ADR 0021)', () => {
  const unitId = async (name: string) => {
    const [row] = await ctx.database.db.select().from(orgUnit).where(eq(orgUnit.name, name));
    if (!row) throw new Error(`fixture missing: ${name}`);
    return row.id;
  };
  const create = (who: string, body: object, key?: string) => {
    const s = withSession(jars[who] ?? {});
    return ctx.app.inject({
      method: 'POST',
      url: '/api/v1/members',
      payload: body,
      cookies: s.cookies,
      headers: { ...s.headers, ...(key ? { 'idempotency-key': key } : {}) },
    });
  };
  const act = (who: string, id: string, action: 'archive' | 'unarchive', version: number) => {
    const s = withSession(jars[who] ?? {});
    return ctx.app.inject({
      method: 'POST',
      url: `/api/v1/members/${id}/${action}`,
      cookies: s.cookies,
      headers: { ...s.headers, 'if-match': `"${String(version)}"` },
    });
  };
  const basics = (name: string) => ({ legalName: name, displayName: name, locality: 'Hoodi' });

  it('a BV leader adds someone without naming a unit: they join the leader’s BV', async () => {
    const res = await create('bvLeader', { ...basics('Newcomer One'), phone: '98450 22222' });
    expect(res.statusCode, res.body).toBe(201);
    const created = res.json<MemberDetail>();
    expect(created).toMatchObject({ phoneE164: '+919845022222', editable: 'all', version: 1 });
    expect(created.units).toEqual([
      expect.objectContaining({ name: 'Dwarka Bhakti Vriksha', role: 'member' }),
    ]);
    const audits = await ctx.database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, created.id), eq(auditLog.action, 'member.create')));
    expect(audits).toHaveLength(1);
  });

  it('a leader over several BVs must pick one; it must be a BV in their scope', async () => {
    expect((await create('preacher', basics('No Unit'))).json()).toMatchObject({
      status: 400,
      code: 'UNIT_REQUIRED',
    });
    const dwarka = await unitId('Dwarka Bhakti Vriksha');
    expect((await create('preacher', { ...basics('Picked'), unitId: dwarka })).statusCode).toBe(
      201,
    );
    expect(
      (await create('otherLeader', { ...basics('Not Mine'), unitId: dwarka })).statusCode,
    ).toBe(403);
    const sector = await unitId('Sector 1.1');
    expect(
      (await create('admin', { ...basics('In Sector'), unitId: sector })).json(),
    ).toMatchObject({ status: 400, code: 'UNIT_NOT_A_BV' });
  });

  it('an admin may add someone to no unit; a member may not add anyone', async () => {
    const res = await create('admin', basics('Unattached'));
    expect(res.statusCode).toBe(201);
    expect(res.json<MemberDetail>().units).toEqual([]);
    expect((await create('member', basics('Nope'))).statusCode).toBe(403);
  });

  it('a retried add with the same Idempotency-Key creates one person', async () => {
    const key = crypto.randomUUID();
    const a = await create('bvLeader', basics('Retry Person'), key);
    const b = await create('bvLeader', basics('Retry Person'), key);
    expect(b.headers['idempotent-replayed']).toBe('true');
    expect(b.json<MemberDetail>().id).toBe(a.json<MemberDetail>().id);
    const rows = await ctx.database.db
      .select()
      .from(person)
      .where(eq(person.legalName, 'Retry Person'));
    expect(rows).toHaveLength(1);
  });

  it('archiving hides someone from lists; unarchiving brings them back', async () => {
    const created = (await create('bvLeader', basics('Moving Away'))).json<MemberDetail>();
    const archived = await act('bvLeader', created.id, 'archive', 1);
    expect(archived.json()).toMatchObject({ status: 'archived', version: 2 });

    const names = async (query: string) =>
      (await get('bvLeader', `/api/v1/members?limit=100${query}`))
        .json<MemberListResponse>()
        .items.map((m) => m.displayName);
    expect(await names('')).not.toContain('Moving Away');
    expect(await names('&includeArchived=true')).toContain('Moving Away');
    const dwarka = await unitId('Dwarka Bhakti Vriksha');
    const unitList = await get('bvLeader', `/api/v1/units/${dwarka}/members?limit=100`);
    expect(unitList.body).not.toContain('Moving Away');

    expect((await act('bvLeader', created.id, 'unarchive', 2)).json()).toMatchObject({
      status: 'active',
    });
    expect(await names('')).toContain('Moving Away');
  });

  it('refuses to archive someone who leads, or who can still sign in (409)', async () => {
    const leaderPerson = (await get('bvLeader', '/api/v1/me')).json<{ person: { id: string } }>()
      .person.id;
    const leaderRow = (await get('admin', `/api/v1/members/${leaderPerson}`)).json<MemberDetail>();
    expect((await act('admin', leaderPerson, 'archive', leaderRow.version)).json()).toMatchObject({
      status: 409,
      code: 'MEMBER_LEADS',
    });
    const memberRow = (await get('admin', `/api/v1/members/${memberId}`)).json<MemberDetail>();
    expect((await act('admin', memberId, 'archive', memberRow.version)).json()).toMatchObject({
      status: 409,
      code: 'MEMBER_HAS_LOGIN',
    });
  });

  it('a stale version is refused (412), and so is archiving twice (409)', async () => {
    const created = (await create('bvLeader', basics('Twice'))).json<MemberDetail>();
    expect((await act('bvLeader', created.id, 'archive', 9)).statusCode).toBe(412);
    expect((await act('bvLeader', created.id, 'archive', 1)).statusCode).toBe(200);
    expect((await act('bvLeader', created.id, 'archive', 2)).json()).toMatchObject({
      status: 409,
      code: 'MEMBER_ALREADY_ARCHIVED',
    });
  });
});

describe('Typo-tolerant search and the duplicate check (M1 B3, ADR 0022)', () => {
  let radhikaId: string;
  beforeAll(async () => {
    const db = ctx.database.db;
    const [dwarka] = await db
      .select()
      .from(orgUnit)
      .where(eq(orgUnit.name, 'Dwarka Bhakti Vriksha'));
    const [srirangam] = await db
      .select()
      .from(orgUnit)
      .where(eq(orgUnit.name, 'Srirangam Bhakti Vriksha'));
    if (!dwarka || !srirangam) throw new Error('fixture missing');
    const [radhika, faraway] = await db
      .insert(person)
      .values([
        {
          legalName: 'Radhika Sharma',
          displayName: 'Radhika',
          locality: 'Hoodi',
          phoneE164: '+919900011122',
          email: 'radhika.s@example.com',
        },
        { legalName: 'Radhika Sharma', displayName: 'Radhika S', locality: 'Varthur' },
      ])
      .returning();
    if (!radhika || !faraway) throw new Error('insert failed');
    radhikaId = radhika.id;
    await db.insert(membership).values([
      { personId: radhika.id, unitId: dwarka.id, unitKind: 'bhakti_vriksha', role: 'member' },
      { personId: faraway.id, unitId: srirangam.id, unitKind: 'bhakti_vriksha', role: 'member' },
    ]);
  });

  const names = async (who: string, q: string) =>
    (await get(who, `/api/v1/members?limit=100&q=${encodeURIComponent(q)}`))
      .json<MemberListResponse>()
      .items.map((m) => m.displayName);

  it('finds "Radhika" when you type "Radika", but only inside your scope', async () => {
    expect(await names('bvLeader', 'Radika')).toEqual(['Radhika']); // not Srirangam's
    expect((await names('admin', 'Radika')).sort()).toEqual(['Radhika', 'Radhika S']);
  });

  it('searches by email and by part of a phone number', async () => {
    expect(await names('bvLeader', 'radhika.s@')).toEqual(['Radhika']);
    expect(await names('bvLeader', '99000 111')).toEqual(['Radhika']);
  });

  const dupes = (who: string, query: string) => get(who, `/api/v1/members/duplicates?${query}`);
  interface Dupe {
    id: string;
    displayName: string;
    reason: string;
    canOpen: boolean;
    bhaktiVriksha: string | null;
  }

  it('flags the same phone (any format) first, then similar names, across BVs', async () => {
    const res = await dupes('bvLeader', 'legalName=Radhka%20Sharma&phone=99000%2011122');
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json<{ items: Dupe[] }>().items;
    expect(items[0]).toMatchObject({ id: radhikaId, reason: 'phone', canOpen: true });
    // The Srirangam namesake is shown (it may be the same person), but can't be opened.
    expect(items).toContainEqual(
      expect.objectContaining({
        displayName: 'Radhika S',
        reason: 'name',
        canOpen: false,
        bhaktiVriksha: 'Srirangam Bhakti Vriksha',
      }),
    );
    // Basic details only: no phone or email in the answer.
    expect(res.body).not.toContain('9900011122');
  });

  it('flags the same email, and needs at least one thing to check (400)', async () => {
    const byEmail = (await dupes('admin', 'email=RADHIKA.S@example.com')).json<{ items: Dupe[] }>();
    expect(byEmail.items[0]).toMatchObject({ id: radhikaId, reason: 'email' });
    expect((await dupes('admin', '')).statusCode).toBe(400);
    expect((await dupes('member', 'legalName=Radhika')).statusCode).toBe(403);
  });

  it('finds nothing for a name nobody has', async () => {
    const res = await dupes('admin', 'legalName=Zebedee%20Quixote');
    expect(res.json<{ items: Dupe[] }>().items).toEqual([]);
  });
});

describe('Consent and visibility (M1 B4, ADR 0023)', () => {
  const profileAs = async (who: string) =>
    (await get(who, `/api/v1/members/${memberId}`)).json<MemberDetail>();
  const send = (who: string, method: 'POST' | 'PUT', url: string, body?: object) => {
    const s = withSession(jars[who] ?? {});
    return ctx.app.inject({
      method,
      url,
      ...(body ? { payload: body } : {}),
      cookies: s.cookies,
      headers: s.headers,
    });
  };
  beforeAll(async () => {
    await ctx.database.db
      .update(person)
      .set({ phoneE164: '+919811122233', notes: 'Leaders note' })
      .where(eq(person.id, memberId));
  });

  it('a profile with no consent recorded is flagged, and shows everything (decided 2026-12-23)', async () => {
    const asLeader = await profileAs('bvLeader');
    expect(asLeader.consent.status).toBe('none');
    expect(asLeader.hidden).toEqual([]);
    expect(asLeader.phoneE164).toBe('+919811122233');
    expect(asLeader.visibility).toEqual({
      contact: 'leaders',
      personal: 'leaders',
      work: 'leaders',
      spiritual: 'leaders',
    });
  });

  it('the member gives their own consent; twice is refused; a leader can’t record it as "self"', async () => {
    expect(
      (
        await send('bvLeader', 'POST', `/api/v1/members/${memberId}/consent`, { method: 'self' })
      ).json(),
    ).toMatchObject({ status: 400, code: 'CONSENT_METHOD' });
    const res = await send('member', 'POST', `/api/v1/members/${memberId}/consent`, {
      method: 'self',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json<MemberDetail>().consent).toMatchObject({
      status: 'given',
      method: 'self',
      noticeVersion: expect.any(String) as string,
    });
    expect(
      (
        await send('member', 'POST', `/api/v1/members/${memberId}/consent`, { method: 'self' })
      ).json(),
    ).toMatchObject({ status: 409, code: 'CONSENT_ALREADY_GIVEN' });
  });

  it('hiding contact from leaders masks it, blocks blind edits and phone search', async () => {
    expect(
      (
        await send('bvLeader', 'PUT', `/api/v1/members/${memberId}/visibility`, {
          contact: 'admins',
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await send('member', 'PUT', `/api/v1/members/${memberId}/visibility`, { contact: 'admins' }))
        .statusCode,
    ).toBe(200);

    const asLeader = await profileAs('bvLeader');
    expect(asLeader).toMatchObject({ phoneE164: null, email: null, hidden: ['contact'] });
    expect((await profileAs('admin')).phoneE164).toBe('+919811122233');
    expect((await profileAs('member')).phoneE164).toBe('+919811122233');

    const edit = await patch('bvLeader', { phone: '98000 00000' }, `"${String(asLeader.version)}"`);
    expect(edit.json()).toMatchObject({ status: 403, code: 'FIELD_HIDDEN' });
    expect(
      (await patch('bvLeader', { hometown: 'Puri' }, `"${String(asLeader.version)}"`)).statusCode,
    ).toBe(200);

    const leaderSearch = await get('bvLeader', '/api/v1/members?q=98111%2022233');
    expect(leaderSearch.json<MemberListResponse>().items).toEqual([]);
    const adminSearch = await get('admin', '/api/v1/members?q=98111%2022233');
    expect(adminSearch.json<MemberListResponse>().items.map((m) => m.id)).toEqual([memberId]);
  });

  it('"private" hides a group even from admins', async () => {
    await send('member', 'PUT', `/api/v1/members/${memberId}/visibility`, { personal: 'private' });
    expect((await profileAs('admin')).hidden).toEqual(['personal']);
    expect((await profileAs('admin')).hometown).toBeNull();
  });

  it('journey 6: withdrawing consent hides every optional field and the notes from leaders, audit-logged', async () => {
    await send('member', 'PUT', `/api/v1/members/${memberId}/visibility`, {
      contact: 'leaders',
      personal: 'leaders',
    });
    const res = await send('member', 'POST', `/api/v1/members/${memberId}/consent/withdraw`);
    expect(res.statusCode, res.body).toBe(200);

    const asLeader = await profileAs('bvLeader');
    expect(asLeader.consent.status).toBe('withdrawn');
    expect(asLeader.hidden).toEqual(['contact', 'personal', 'work', 'spiritual', 'notes']);
    expect(asLeader).toMatchObject({
      phoneE164: null,
      hometown: null,
      notes: null,
      displayName: expect.any(String) as string,
    });
    expect((await profileAs('admin')).notes).toBe('Leaders note'); // admins review it
    const audits = await ctx.database.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, memberId), eq(auditLog.action, 'consent.withdraw')));
    expect(audits).toHaveLength(1);
    expect(
      (await send('member', 'POST', `/api/v1/members/${memberId}/consent/withdraw`)).json(),
    ).toMatchObject({ status: 409, code: 'NO_ACTIVE_CONSENT' });
  });
});

describe('Minors and guardians (M1 B4b, ADR 0024)', () => {
  const send = (who: string, method: 'POST', url: string, body?: object) => {
    const s = withSession(jars[who] ?? {});
    return ctx.app.inject({
      method,
      url,
      ...(body ? { payload: body } : {}),
      cookies: s.cookies,
      headers: s.headers,
    });
  };
  let childId: string;
  beforeAll(async () => {
    const dwarka = (
      await ctx.database.db.select().from(orgUnit).where(eq(orgUnit.name, 'Dwarka Bhakti Vriksha'))
    )[0];
    const res = await send('admin', 'POST', '/api/v1/members', {
      legalName: 'Little Gopal',
      displayName: 'Gopal Jr',
      locality: 'Hoodi',
      dob: '2013-06-01',
      phone: '98450 77777',
      unitId: dwarka?.id,
    });
    childId = res.json<MemberDetail>().id;
  });
  const child = async (who: string) =>
    (await get(who, `/api/v1/members/${childId}`)).json<MemberDetail>();

  it('flags a minor and keeps their contact details for admins only', async () => {
    const asLeader = await child('bvLeader');
    expect(asLeader).toMatchObject({ isMinor: true, guardian: null, phoneE164: null });
    expect(asLeader.hidden).toContain('contact');
    expect((await child('admin')).phoneE164).toBe('+919845077777');
    const search = await get('bvLeader', '/api/v1/members?q=98450%2077777');
    expect(search.json<MemberListResponse>().items).toEqual([]);
  });

  it('needs a guardian before consent, and only a guardian’s (not "self")', async () => {
    expect(
      (
        await send('bvLeader', 'POST', `/api/v1/members/${childId}/consent`, { method: 'paper' })
      ).json(),
    ).toMatchObject({ status: 409, code: 'GUARDIAN_REQUIRED' });
    const before = await child('bvLeader');
    const linked = await patch2(
      'bvLeader',
      childId,
      { guardianPersonId: memberId },
      before.version,
    );
    expect(linked.statusCode, linked.body).toBe(200);
    expect(linked.json<MemberDetail>().guardian).toMatchObject({ id: memberId });
    const consent = await send('bvLeader', 'POST', `/api/v1/members/${childId}/consent`, {
      method: 'paper',
    });
    expect(consent.json<MemberDetail>().consent.status).toBe('given');
  });

  it('a guardian must be another adult member; members can’t set it', async () => {
    const v = (await child('admin')).version;
    expect((await patch2('admin', childId, { guardianPersonId: childId }, v)).json()).toMatchObject(
      { status: 400, code: 'GUARDIAN_INVALID' },
    );
    const other = await send('admin', 'POST', '/api/v1/members', {
      legalName: 'Tiny Tot',
      displayName: 'Tot',
      locality: 'Hoodi',
      birthYear: 2015,
    });
    expect(
      (
        await patch2('admin', childId, { guardianPersonId: other.json<MemberDetail>().id }, v)
      ).json(),
    ).toMatchObject({ status: 400, code: 'GUARDIAN_INVALID' });
    const own = (await get('member', `/api/v1/members/${memberId}`)).json<MemberDetail>();
    expect(
      (await patch('member', { guardianPersonId: childId }, `"${String(own.version)}"`)).statusCode,
    ).toBe(403);
  });
});

const patch2 = (who: string, id: string, body: object, version: number) => {
  const s = withSession(jars[who] ?? {});
  return ctx.app.inject({
    method: 'PATCH',
    url: `/api/v1/members/${id}`,
    payload: body,
    cookies: s.cookies,
    headers: { ...s.headers, 'if-match': `"${String(version)}"` },
  });
};
