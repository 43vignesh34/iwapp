/** Managing the hierarchy (C1, specs/features/manage-hierarchy.md). H numbers are its scenarios. */
import { auditLog, membership } from '@iwapp/db';
import { TEST_USERS } from '@iwapp/seed';
import type { UnitDetail, UnitListResponse } from '@iwapp/shared';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from '../../../test/app.ts';
import { newPerson, unitIdOf } from '../../../test/people.ts';
import { signIn, withSession, type CookieJar } from '../../../test/session.ts';

let ctx: Awaited<ReturnType<typeof seededApp>>;
let admin: CookieJar;
let preacher: CookieJar;
let sector11: string;
let sector12: string;
beforeAll(async () => {
  ctx = await seededApp();
  admin = await signIn(ctx.app, TEST_USERS.admin.email);
  preacher = await signIn(ctx.app, TEST_USERS.preacher.email);
  sector11 = await unitIdOf(ctx.database, 'Sector 1.1');
  sector12 = await unitIdOf(ctx.database, 'Sector 1.2');
});
afterAll(async () => {
  await ctx.close();
});

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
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
const ifMatch = (version: number) => ({ 'if-match': `"${String(version)}"` });
const person = (options: Parameters<typeof newPerson>[1] = {}) => newPerson(ctx.database, options);

/** Creates a unit as an admin, with a new leader unless one is given. */
async function newUnit(
  kind: UnitDetail['kind'],
  name: string,
  parentId?: string,
  leaderId?: string,
): Promise<UnitDetail> {
  const res = await call(admin, 'POST', '/units', {
    kind,
    name,
    parentId,
    leaderId: leaderId ?? (await person({ name: `Leader of ${name}` })).personId,
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json<UnitDetail>();
}
const membershipsOf = (personId: string) =>
  ctx.database.db.select().from(membership).where(eq(membership.personId, personId));
const auditOf = (entityId: string, action: string) =>
  ctx.database.db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.entityId, entityId), eq(auditLog.action, action)));

describe('POST /units', () => {
  it('H1, H22, H27: creates a BV with its leader, who is its first member; audited once', async () => {
    const leader = await person({ name: 'Nanda' });
    const res = await call(preacher, 'POST', '/units', {
      kind: 'bhakti_vriksha',
      name: '  Gokarna  ',
      parentId: sector11,
      leaderId: leader.personId,
    });
    expect(res.statusCode, res.body).toBe(201);
    const unit = res.json<UnitDetail>();
    expect(res.headers.etag).toBe('"1"');
    expect(unit).toMatchObject({
      name: 'Gokarna',
      parentName: 'Sector 1.1',
      leaders: [{ personId: leader.personId, displayName: 'Nanda' }],
      memberCount: 1,
      can: { manage: true, leaders: true },
    });
    expect(await auditOf(unit.id, 'unit.create')).toHaveLength(1);
  });

  it('H2: refuses a unit without a leader, and saves nothing', async () => {
    const body = { kind: 'bhakti_vriksha', name: 'No leader', parentId: sector11 };
    expect((await call(admin, 'POST', '/units', body)).statusCode).toBe(400);
    const nobody = { ...body, leaderId: '00000000-0000-7000-8000-000000000000' };
    expect((await call(admin, 'POST', '/units', nobody)).json()).toMatchObject({
      code: 'PERSON_NOT_FOUND',
    });
    const units = (await call(admin, 'GET', '/units')).json<UnitListResponse>().items;
    expect(units.some((u) => u.name === 'No leader')).toBe(false);
  });

  it('H3: refuses a unit in the wrong place', async () => {
    const { personId: leaderId } = await person();
    const circle = await unitIdOf(ctx.database, 'Circle 1');
    for (const [kind, parentId] of [
      ['bhakti_vriksha', circle],
      ['sector', sector11],
    ] as const) {
      const res = await call(admin, 'POST', '/units', { kind, name: 'Wrong', parentId, leaderId });
      expect(res.json(), kind).toMatchObject({ status: 400, code: 'WRONG_PARENT_KIND' });
    }
    // A circle with a parent, and a BV without one.
    for (const body of [{ kind: 'circle', parentId: circle }, { kind: 'bhakti_vriksha' }]) {
      const res = await call(admin, 'POST', '/units', { ...body, name: 'Wrong', leaderId });
      expect(res.json(), body.kind).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    }
  });

  it('H4, H25: refuses a name taken by the same kind anywhere, whatever the capitals', async () => {
    await newUnit('bhakti_vriksha', 'Hampi', sector11);
    const res = await call(admin, 'POST', '/units', {
      kind: 'bhakti_vriksha',
      name: 'hampi',
      parentId: sector12,
      leaderId: (await person()).personId,
    });
    expect(res.json()).toMatchObject({ status: 409, code: 'UNIT_NAME_TAKEN' });
  });

  it('H5: two creates with one name at the same moment: one wins', async () => {
    const leaders = [await person(), await person()];
    const results = await Promise.all(
      leaders.map((l) =>
        call(admin, 'POST', '/units', {
          kind: 'circle',
          name: 'Same moment',
          leaderId: l.personId,
        }),
      ),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  });

  it('H6, H24: a BV leader may lead a sector too, but not a second BV', async () => {
    const bv = await newUnit('bhakti_vriksha', 'Kanchi', sector11);
    const leaderId = bv.leaders[0]?.personId ?? '';
    const second = await call(admin, 'POST', '/units', {
      kind: 'bhakti_vriksha',
      name: 'Kanchi two',
      parentId: sector11,
      leaderId,
    });
    expect(second.json()).toMatchObject({ status: 409, code: 'ALREADY_LEADS' });
    const circle = await unitIdOf(ctx.database, 'Circle 1');
    const sector = await newUnit('sector', 'Led by a BV leader', circle, leaderId);
    expect(sector.leaders.map((l) => l.personId)).toEqual([leaderId]);
  });

  it('H7: a new BV leader leaves their old BV, and history keeps both', async () => {
    const puri = await unitIdOf(ctx.database, 'Puri Bhakti Vriksha');
    const { personId } = await person({ bv: puri });
    const bv = await newUnit('bhakti_vriksha', 'Simhachala', sector11, personId);
    const rows = (await membershipsOf(personId)).filter((m) => m.role === 'member');
    expect(rows.find((m) => m.unitId === puri)?.endDate).not.toBeNull();
    expect(rows.find((m) => m.unitId === bv.id)?.endDate).toBeNull();
    const [entry] = await auditOf(personId, 'member.changeBv');
    expect(entry?.changes).toEqual({ unitId: { old: puri, new: bv.id } });
  });

  it('H8: refuses a leader with no login, an unused one or a disabled one', async () => {
    for (const [login, code] of [
      ['none', 'LEADER_NEVER_SIGNED_IN'],
      ['invited', 'LEADER_NEVER_SIGNED_IN'],
      ['disabled', 'LEADER_LOGIN_DISABLED'],
    ] as const) {
      const { personId: leaderId } = await person({ login });
      const res = await call(admin, 'POST', '/units', { kind: 'circle', name: 'H8', leaderId });
      expect(res.json(), login).toMatchObject({ status: 409, code });
    }
  });

  it('H9: a retry with the same Idempotency-Key creates one unit', async () => {
    const body = { kind: 'circle', name: 'Retried', leaderId: (await person()).personId };
    const key = { 'idempotency-key': crypto.randomUUID() };
    const first = await call(admin, 'POST', '/units', body, key);
    const again = await call(admin, 'POST', '/units', body, key);
    expect([first.statusCode, again.statusCode]).toEqual([201, 201]);
    expect(again.json<UnitDetail>().id).toBe(first.json<UnitDetail>().id);
  });
});

describe('GET and PATCH /units/{id}', () => {
  it('anyone signed in may open a unit: names only, and nothing they may do to it', async () => {
    const member = await signIn(ctx.app, TEST_USERS.member.email);
    const res = await call(member, 'GET', `/units/${sector11}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json<UnitDetail>().can).toEqual({ manage: false, leaders: false });
    expect(res.body).not.toMatch(/phone|email|locality|legalName|@/);
  });

  it('a leader may change the leaders of units in their scope only, and manage none', async () => {
    const circleLeader = await signIn(ctx.app, TEST_USERS.circleLeader.email);
    const mine = await call(circleLeader, 'GET', `/units/${sector11}`);
    expect(mine.json<UnitDetail>().can).toEqual({ manage: false, leaders: true });
    const other = await unitIdOf(ctx.database, 'Circle 2');
    const notMine = await call(circleLeader, 'GET', `/units/${other}`);
    expect(notMine.json<UnitDetail>().can).toEqual({ manage: false, leaders: false });
  });

  it('H10: renames to a free name, audited; refuses a taken one', async () => {
    const unit = await newUnit('bhakti_vriksha', 'Old name', sector11);
    const res = await call(
      admin,
      'PATCH',
      `/units/${unit.id}`,
      { name: 'New name' },
      ifMatch(unit.version),
    );
    expect(res.statusCode, res.body).toBe(200);
    const renamed = res.json<UnitDetail>();
    expect(renamed).toEqual({ ...unit, name: 'New name', version: unit.version + 1 });
    const [entry] = await auditOf(unit.id, 'unit.rename');
    expect(entry?.changes).toEqual({ name: { old: 'Old name', new: 'New name' } });

    const taken = { name: 'PURI bhakti vriksha' };
    const refused = await call(
      admin,
      'PATCH',
      `/units/${unit.id}`,
      taken,
      ifMatch(unit.version + 1),
    );
    expect(refused.json()).toMatchObject({ status: 409, code: 'UNIT_NAME_TAKEN' });
    // Changing only the capitals of its own name is fine.
    const own = { name: 'NEW NAME' };
    const capitals = await call(
      admin,
      'PATCH',
      `/units/${unit.id}`,
      own,
      ifMatch(unit.version + 1),
    );
    expect(capitals.statusCode, capitals.body).toBe(200);
  });

  it('H20: refuses a stale version (412) and a missing one (428)', async () => {
    const unit = await newUnit('circle', 'Stale');
    const rename = (name: string, headers?: Record<string, string>) =>
      call(admin, 'PATCH', `/units/${unit.id}`, { name }, headers);
    expect((await rename('Stale 2', ifMatch(unit.version))).statusCode).toBe(200);
    expect((await rename('Stale 3', ifMatch(unit.version))).statusCode).toBe(412);
    expect((await rename('Stale 3')).statusCode).toBe(428);
  });

  it('404s for a unit that does not exist', async () => {
    const none = '/units/00000000-0000-7000-8000-000000000000';
    expect((await call(admin, 'GET', none)).statusCode).toBe(404);
    expect((await call(admin, 'PATCH', none, { name: 'X' }, ifMatch(1))).statusCode).toBe(404);
  });
});
