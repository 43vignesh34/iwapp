/** Notices to a BV's leaders (H42, specs/features/manage-hierarchy.md). */
import { TEST_USERS } from '@iwapp/seed';
import type { LeaderNoticeListResponse, UnitDetail } from '@iwapp/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from '../../../test/app.ts';
import { newPerson, unitIdOf } from '../../../test/people.ts';
import { signIn, withSession, type CookieJar } from '../../../test/session.ts';

let ctx: Awaited<ReturnType<typeof seededApp>>;
let admin: CookieJar;
let leader: CookieJar; // leads Dwarka
let dwarka: string;
let puri: string;
beforeAll(async () => {
  ctx = await seededApp();
  admin = await signIn(ctx.app, TEST_USERS.admin.email);
  leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
  dwarka = await unitIdOf(ctx.database, 'Dwarka Bhakti Vriksha');
  puri = await unitIdOf(ctx.database, 'Puri Bhakti Vriksha');
});
afterAll(async () => {
  await ctx.close();
});

async function call(jar: CookieJar, method: 'GET' | 'POST', path: string, payload?: object) {
  const s = withSession(jar);
  return ctx.app.inject({
    method,
    url: `/api/v1${path}`,
    ...(payload ? { payload } : {}),
    cookies: s.cookies,
    headers: s.headers,
  });
}
const noticesOf = async (jar: CookieJar) =>
  (await call(jar, 'GET', '/notices')).json<LeaderNoticeListResponse>().items;

async function makeLeader(unitId: string, personId: string) {
  const unit = (await call(admin, 'GET', `/units/${unitId}`)).json<UnitDetail>();
  const s = withSession(admin);
  const res = await ctx.app.inject({
    method: 'POST',
    url: `/api/v1/units/${unitId}/leaders`,
    payload: { personId },
    cookies: s.cookies,
    headers: { ...s.headers, 'if-match': `"${String(unit.version)}"` },
  });
  expect(res.statusCode, res.body).toBe(200);
}

describe('when a member leaves a BV to lead another', () => {
  it('H42: each leader of the BV they left is told, until that leader marks it as read', async () => {
    const second = await newPerson(ctx.database, { name: 'Second leader', bv: dwarka });
    await makeLeader(dwarka, second.personId); // already in Dwarka: nobody left, no notice
    const secondLeader = await signIn(ctx.app, second.email);
    expect(await noticesOf(leader)).toEqual([]);

    const promoted = await newPerson(ctx.database, { name: 'Promoted', bv: dwarka });
    await makeLeader(puri, promoted.personId);

    const [notice] = await noticesOf(leader);
    expect(notice).toMatchObject({
      person: { id: promoted.personId, displayName: 'Promoted' },
      from: { id: dwarka, name: 'Dwarka Bhakti Vriksha' },
      to: { id: puri, name: 'Puri Bhakti Vriksha' },
    });
    const [other] = await noticesOf(secondLeader);
    expect(other?.person.id).toBe(promoted.personId);
    // Only Dwarka's leaders: not the admin who did it, and not the person themselves.
    expect(await noticesOf(admin)).toEqual([]);
    expect(await noticesOf(await signIn(ctx.app, promoted.email))).toEqual([]);

    // Nobody can mark someone else's as read, not even an admin.
    const read = `/notices/${notice?.id ?? ''}/read`;
    expect((await call(admin, 'POST', read)).statusCode).toBe(404);
    expect((await call(secondLeader, 'POST', read)).statusCode).toBe(404);

    expect((await call(leader, 'POST', read)).statusCode).toBe(204);
    expect(await noticesOf(leader)).toEqual([]);
    expect(await noticesOf(secondLeader)).toHaveLength(1);
    expect((await call(leader, 'POST', read)).json()).toMatchObject({ code: 'NOTICE_NOT_FOUND' });
  });

  it('someone who was in no BV leaves nobody to tell', async () => {
    const { personId } = await newPerson(ctx.database, { name: 'From nowhere' });
    await makeLeader(puri, personId);
    expect(await noticesOf(leader)).toEqual([]);
  });
});
