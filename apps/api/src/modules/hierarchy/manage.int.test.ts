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

const addLeader = (jar: CookieJar, unit: UnitDetail, personId: string) =>
  call(jar, 'POST', `/units/${unit.id}/leaders`, { personId }, ifMatch(unit.version));
const removeLeader = (jar: CookieJar, unit: UnitDetail, personId: string) =>
  call(jar, 'DELETE', `/units/${unit.id}/leaders/${personId}`, undefined, ifMatch(unit.version));
const firstLeader = (unit: UnitDetail) => unit.leaders[0]?.personId ?? '';

describe('leaders', () => {
  it('H26, H28, H29: add one, remove one, but never the last', async () => {
    const unit = await newUnit('bhakti_vriksha', 'Leaders come and go', sector11);
    const first = firstLeader(unit);
    const second = await person({ name: 'Second' });

    const added = await addLeader(admin, unit, second.personId);
    expect(added.statusCode, added.body).toBe(200);
    const two = added.json<UnitDetail>();
    expect(two.leaders).toHaveLength(2);
    expect(two.memberCount).toBe(2);

    const removed = await removeLeader(admin, two, first);
    expect(removed.statusCode, removed.body).toBe(200);
    const one = removed.json<UnitDetail>();
    expect(one.leaders.map((l) => l.personId)).toEqual([second.personId]);
    expect(one.memberCount).toBe(2); // they stay a member

    expect((await removeLeader(admin, one, second.personId)).json()).toMatchObject({
      status: 409,
      code: 'ONLY_LEADER',
    });
    expect((await removeLeader(admin, one, first)).json()).toMatchObject({
      status: 404,
      code: 'NOT_A_LEADER',
    });
    expect(await auditOf(unit.id, 'unit.addLeader')).toHaveLength(1);
    expect(await auditOf(unit.id, 'unit.removeLeader')).toHaveLength(1);
  });

  it('H32: two leaders removed at the same moment: one stays', async () => {
    const unit = await newUnit('circle', 'Both leaving');
    const two = (await addLeader(admin, unit, (await person()).personId)).json<UnitDetail>();
    const results = await Promise.all(two.leaders.map((l) => removeLeader(admin, two, l.personId)));
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 412]);
    const after = (await call(admin, 'GET', `/units/${unit.id}`)).json<UnitDetail>();
    expect(after.leaders).toHaveLength(1);
  });

  it('H38: a BV leader changes the leaders of their own BV, and of no other', async () => {
    const leader = await person({ name: 'Own BV' });
    const mine = await newUnit('bhakti_vriksha', 'My own BV', sector11, leader.personId);
    const other = await newUnit('bhakti_vriksha', 'Not my BV', sector11);
    const jar = await signIn(ctx.app, leader.email);
    const friend = await person();
    const added = await addLeader(jar, mine, friend.personId);
    expect(added.statusCode, added.body).toBe(200);
    expect((await addLeader(jar, other, (await person()).personId)).statusCode).toBe(403);
    expect((await removeLeader(jar, other, firstLeader(other))).statusCode).toBe(403);
    // They may step down themselves, now that there are two.
    expect((await removeLeader(jar, added.json(), leader.personId)).statusCode).toBe(200);
  });

  it('H40: sector and circle leaders do so for their unit and everything under it', async () => {
    const circleLeader = await person();
    const sectorLeader = await person();
    const circle = await newUnit('circle', 'H40 circle', undefined, circleLeader.personId);
    const sector = await newUnit('sector', 'H40 sector', circle.id, sectorLeader.personId);
    const outside = await newUnit('bhakti_vriksha', 'H40 outside', sector11);
    let bv = await newUnit('bhakti_vriksha', 'H40 BV', sector.id);
    for (const leader of [sectorLeader, circleLeader]) {
      const jar = await signIn(ctx.app, leader.email);
      const res = await addLeader(jar, bv, (await person()).personId);
      expect(res.statusCode, res.body).toBe(200);
      bv = res.json<UnitDetail>();
      expect((await addLeader(jar, outside, (await person()).personId)).statusCode).toBe(403);
    }
    const own = await signIn(ctx.app, sectorLeader.email);
    expect((await addLeader(own, sector, (await person()).personId)).statusCode).toBe(200);
    expect((await addLeader(own, circle, (await person()).personId)).statusCode).toBe(403);
  });

  it("H41: a BV leader may promote another BV's member, who leaves that BV", async () => {
    const puri = await unitIdOf(ctx.database, 'Puri Bhakti Vriksha');
    const leader = await person();
    const mine = await newUnit('bhakti_vriksha', 'Promoting BV', sector11, leader.personId);
    const { personId } = await person({ name: 'Promoted', bv: puri });
    const res = await addLeader(await signIn(ctx.app, leader.email), mine, personId);
    expect(res.statusCode, res.body).toBe(200);
    const rows = (await membershipsOf(personId)).filter((m) => m.role === 'member');
    expect(rows.find((m) => m.unitId === puri)?.endDate).not.toBeNull();
    expect(rows.find((m) => m.unitId === mine.id)?.endDate).toBeNull();
  });
});

describe('POST /units/{id}/handover', () => {
  const handOver = (jar: CookieJar, unit: UnitDetail, toPersonId: string) =>
    call(
      jar,
      'POST',
      `/units/${unit.id}/handover`,
      { fromPersonId: firstLeader(unit), toPersonId },
      ifMatch(unit.version),
    );

  it('H17, H19: the only leader hands over in one step; they stay a member', async () => {
    const unit = await newUnit('bhakti_vriksha', 'Handed over', sector11);
    const next = await person({ name: 'Next' });
    const res = await handOver(preacher, unit, next.personId);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json<UnitDetail>().leaders).toEqual([
      { personId: next.personId, displayName: 'Next' },
    ]);
    const old = (await membershipsOf(firstLeader(unit))).filter((m) => m.unitId === unit.id);
    expect(old.find((m) => m.role === 'leader')).toMatchObject({ endReason: 'Handed over' });
    expect(old.find((m) => m.role === 'member')?.endDate).toBeNull();
    const [entry] = await auditOf(unit.id, 'unit.handover');
    expect(entry?.changes).toEqual({ leader: { old: firstLeader(unit), new: next.personId } });
  });

  it('H18: refuses someone who already leads that kind, and changes nothing', async () => {
    const unit = await newUnit('bhakti_vriksha', 'Kept', sector11);
    const other = await newUnit('bhakti_vriksha', 'Has a leader', sector11);
    const res = await handOver(admin, unit, firstLeader(other));
    expect(res.json()).toMatchObject({ status: 409, code: 'ALREADY_LEADS' });
    expect((await handOver(admin, unit, firstLeader(unit))).statusCode).toBe(409); // to themselves
    const after = (await call(admin, 'GET', `/units/${unit.id}`)).json<UnitDetail>();
    expect(after).toEqual(unit);
  });
});

describe('disabling a leader’s login', () => {
  const setLogin = (userId: string, action: 'disable' | 'enable', version: number) =>
    call(admin, 'POST', `/users/${userId}/${action}`, undefined, ifMatch(version));

  it('H30: is refused for the only leader, and leaves the login alone', async () => {
    const leader = await person();
    await newUnit('circle', 'Only leader circle', undefined, leader.personId);
    const res = await setLogin(leader.userId, 'disable', 1);
    expect(res.json()).toMatchObject({ status: 409, code: 'ONLY_LEADER' });
    expect(res.body).toContain('Only leader circle');
    const after = await call(admin, 'GET', `/members/${leader.personId}/login`);
    expect(after.json()).toMatchObject({ login: { status: 'active' } });
  });

  it('H31, H34: ends the leadership when others remain; enabling does not bring it back', async () => {
    const leader = await person();
    const unit = await newUnit('circle', 'Shared circle');
    await addLeader(admin, unit, leader.personId);
    expect((await setLogin(leader.userId, 'disable', 1)).statusCode).toBe(200);
    const leaderIds = async () =>
      (await call(admin, 'GET', `/units/${unit.id}`))
        .json<UnitDetail>()
        .leaders.map((l) => l.personId);
    expect(await leaderIds()).toEqual([firstLeader(unit)]);
    expect((await setLogin(leader.userId, 'enable', 2)).statusCode).toBe(200);
    expect(await leaderIds()).toEqual([firstLeader(unit)]);
  });
});

describe('GET /members/leader-candidates', () => {
  it('offers people from any BV who may lead: names and BVs only', async () => {
    const puri = await unitIdOf(ctx.database, 'Puri Bhakti Vriksha');
    const ok = await person({ name: 'Zulfiqar ready', bv: puri });
    await person({ name: 'Zulfiqar unused', login: 'invited' });
    await person({ name: 'Zulfiqar disabled', login: 'disabled' });
    const busy = await person({ name: 'Zulfiqar leads' });
    await newUnit('bhakti_vriksha', 'Busy BV', sector11, busy.personId);

    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    const search = async (kind: string) =>
      (await call(leader, 'GET', `/members/leader-candidates?kind=${kind}&q=zulfiqar`)).json<{
        items: { id: string }[];
      }>().items;
    expect(await search('bhakti_vriksha')).toEqual([
      { id: ok.personId, displayName: 'Zulfiqar ready', bhaktiVriksha: 'Puri Bhakti Vriksha' },
    ]);
    // Someone who leads a BV may still lead a sector.
    expect((await search('sector')).map((c) => c.id).sort()).toEqual(
      [ok.personId, busy.personId].sort(),
    );
  });
});

const read = async (unitId: string) => call(admin, 'GET', `/units/${unitId}`);

describe('POST /units/{id}/move', () => {
  const move = (unit: UnitDetail, body: object) =>
    call(admin, 'POST', `/units/${unit.id}/move`, body, ifMatch(unit.version));

  it('H11, H15: moves a BV with its people; access follows at once', async () => {
    const [from, to] = [await person(), await person()];
    const circle = await unitIdOf(ctx.database, 'Circle 1');
    const old = await newUnit('sector', 'Move from', circle, from.personId);
    const target = await newUnit('sector', 'Move to', circle, to.personId);
    const bv = await newUnit('bhakti_vriksha', 'Moving BV', old.id);
    await newUnit('bhakti_vriksha', 'Staying BV', old.id);
    const member = await person({ bv: bv.id });
    const canOpen = async (email: string) =>
      (await call(await signIn(ctx.app, email), 'GET', `/members/${member.personId}`)).statusCode;
    expect([await canOpen(from.email), await canOpen(to.email)]).toEqual([200, 403]);

    const res = await move(bv, { parentId: target.id });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      parentName: 'Move to',
      leaders: bv.leaders,
      memberCount: 2,
    });
    expect([await canOpen(from.email), await canOpen(to.email)]).toEqual([403, 200]);
    const [entry] = await auditOf(bv.id, 'unit.move');
    expect(entry?.changes).toEqual({ parentId: { old: old.id, new: target.id } });
  });

  it('H12 to H14: asks about a sector, then a circle, it would leave empty', async () => {
    const circle = await newUnit('circle', 'Emptied circle');
    const sector = await newUnit('sector', 'Emptied sector', circle.id);
    const bv = await newUnit('bhakti_vriksha', 'Last BV', sector.id);
    const body = { parentId: sector11 };

    expect((await move(bv, body)).json()).toMatchObject({
      status: 409,
      code: 'SECTOR_WOULD_BE_EMPTY',
    });
    expect((await move(bv, { ...body, emptySector: 'archive' })).json()).toMatchObject({
      status: 409,
      code: 'CIRCLE_WOULD_BE_EMPTY',
    });
    // Each refusal changed nothing: not the BV, and not the sector "archived" on the way.
    expect((await read(bv.id)).json()).toEqual(bv);
    expect((await read(sector.id)).json()).toMatchObject({ version: sector.version });

    const answers = { emptySector: 'archive', emptyCircle: 'keep' };
    expect((await move(bv, { ...body, ...answers })).statusCode).toBe(200);
    expect((await read(sector.id)).statusCode).toBe(404);
    expect((await read(circle.id)).json()).toMatchObject({ leaders: circle.leaders });
  });

  it('H12: a sector that is kept stays, empty, with its leader', async () => {
    const sector = await newUnit('sector', 'Kept sector', await unitIdOf(ctx.database, 'Circle 1'));
    const bv = await newUnit('bhakti_vriksha', 'Leaving BV', sector.id);
    const res = await move(bv, { parentId: sector11, emptySector: 'keep' });
    expect(res.statusCode, res.body).toBe(200);
    expect((await read(sector.id)).json()).toMatchObject({
      leaders: sector.leaders,
      memberCount: 0,
    });
  });

  it('moves only BVs, and only into a sector', async () => {
    const sector = await newUnit('sector', 'Fixed', await unitIdOf(ctx.database, 'Circle 1'));
    const circle = await unitIdOf(ctx.database, 'Circle 2');
    expect((await move(sector, { parentId: circle })).json()).toMatchObject({
      code: 'ONLY_BV_MOVES',
    });
    const bv = await newUnit('bhakti_vriksha', 'Not into a circle', sector11);
    expect((await move(bv, { parentId: circle })).json()).toMatchObject({
      code: 'WRONG_PARENT_KIND',
    });
  });
});

describe('POST /units/{id}/archive', () => {
  const archive = (unit: UnitDetail, body: object = {}) =>
    call(admin, 'POST', `/units/${unit.id}/archive`, body, ifMatch(unit.version));

  it('H16, H23: a BV leaves the list and its people leave it; history and name survive', async () => {
    const bv = await newUnit('bhakti_vriksha', 'Closing BV', sector11);
    const member = await person({ bv: bv.id });
    const res = await archive(bv);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({
      archived: [{ id: bv.id, kind: 'bhakti_vriksha', name: 'Closing BV' }],
    });
    expect((await read(bv.id)).statusCode).toBe(404);
    for (const personId of [member.personId, firstLeader(bv)]) {
      const rows = (await membershipsOf(personId)).filter((m) => m.unitId === bv.id);
      expect(rows.length).toBeGreaterThan(0); // kept as history
      for (const m of rows) expect(m).toMatchObject({ endReason: 'Unit archived' });
    }
    const [entry] = await auditOf(bv.id, 'unit.archive');
    expect(entry?.changes).toMatchObject({ people: { old: 2, new: 0 } });
    await newUnit('bhakti_vriksha', 'Closing BV', sector11); // H23: the name is free again
  });

  it('H35: a sector takes its BVs with it, and its leader is free to lead again', async () => {
    const sector = await newUnit('sector', 'Closing', await unitIdOf(ctx.database, 'Circle 1'));
    const one = await newUnit('bhakti_vriksha', 'Closing one', sector.id);
    const two = await newUnit('bhakti_vriksha', 'Closing two', sector.id);
    const res = await archive(sector);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json<{ archived: { id: string }[] }>().archived.map((u) => u.id)).toEqual([
      sector.id,
      one.id,
      two.id,
    ]);
    const circle = await unitIdOf(ctx.database, 'Circle 1');
    await newUnit('sector', 'Led again', circle, firstLeader(sector));
  });

  it('H36: asks about the sector when its last BV closes', async () => {
    const circle = await unitIdOf(ctx.database, 'Circle 1');
    const sector = await newUnit('sector', 'One BV only', circle);
    const bv = await newUnit('bhakti_vriksha', 'The only BV', sector.id);
    expect((await archive(bv)).json()).toMatchObject({ code: 'SECTOR_WOULD_BE_EMPTY' });
    expect((await archive(bv, { emptySector: 'keep' })).statusCode).toBe(200);
    expect((await read(sector.id)).json()).toMatchObject({ leaders: sector.leaders });
  });

  it('H37: refuses a circle with sectors; an empty one is fine', async () => {
    const circle = await newUnit('circle', 'Has sectors');
    const sector = await newUnit('sector', 'In the way', circle.id);
    expect((await archive(circle)).json()).toMatchObject({
      status: 409,
      code: 'CIRCLE_HAS_SECTORS',
    });
    expect((await archive(sector, { emptyCircle: 'keep' })).statusCode).toBe(200);
    expect((await archive(circle)).statusCode).toBe(200);
  });

  it('the last two BVs closing at the same moment still ask about the sector', async () => {
    const circle = await unitIdOf(ctx.database, 'Circle 1');
    const sector = await newUnit('sector', 'Two at once', circle);
    const bvs = [
      await newUnit('bhakti_vriksha', 'At once one', sector.id),
      await newUnit('bhakti_vriksha', 'At once two', sector.id),
    ];
    const results = await Promise.all(bvs.map((bv) => archive(bv)));
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  });
});
