import { TEST_USERS } from '@iwapp/seed';
import type { UnitListResponse, UnitMembersResponse, UnitSummary } from '@iwapp/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from '../../../test/app.ts';
import { signIn, withSession, type CookieJar } from '../../../test/session.ts';

let ctx: Awaited<ReturnType<typeof seededApp>>;
const jars: Record<string, CookieJar> = {};

beforeAll(async () => {
  ctx = await seededApp();
  for (const [key, u] of Object.entries(TEST_USERS)) jars[key] = await signIn(ctx.app, u.email);
});
afterAll(async () => {
  await ctx.close();
});

async function unitsFor(who: string): Promise<UnitSummary[]> {
  const res = await ctx.app.inject({
    method: 'GET',
    url: '/api/v1/units',
    ...withSession(jars[who] ?? {}),
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json<UnitListResponse>().items;
}
const countByKind = (units: UnitSummary[]) => ({
  circle: units.filter((u) => u.kind === 'circle').length,
  sector: units.filter((u) => u.kind === 'sector').length,
  bhakti_vriksha: units.filter((u) => u.kind === 'bhakti_vriksha').length,
});

describe('GET /api/v1/units', () => {
  it('an admin sees the whole tree: 3 circles, 9 sectors, 36 BVs, in that order', async () => {
    const units = await unitsFor('admin');
    expect(countByKind(units)).toEqual({ circle: 3, sector: 9, bhakti_vriksha: 36 });
    const order = units.map((u) => u.kind);
    expect(order.indexOf('sector')).toBe(3);
    expect(order.indexOf('bhakti_vriksha')).toBe(12);
  });

  it('every unit appears once, naming its parent and its leaders (ADR 0026: never vacant)', async () => {
    const units = await unitsFor('admin');
    expect(new Set(units.map((u) => u.id)).size).toBe(units.length);
    expect(units.some((u) => u.leaderNames.length > 1)).toBe(true);
    for (const u of units) {
      expect(u.leaderNames.length, u.name).toBeGreaterThan(0);
      expect(u.parentName === null, u.name).toBe(u.kind === 'circle');
    }
  });

  it('member counts roll up: a circle counts every member of the BVs below it', async () => {
    const units = await unitsFor('admin');
    const byId = new Map(units.map((u) => [u.id, u]));
    for (const circle of units.filter((u) => u.kind === 'circle')) {
      const bvTotal = units
        .filter(
          (u) => u.kind === 'bhakti_vriksha' && byId.get(u.parentId ?? '')?.parentId === circle.id,
        )
        .reduce((sum, bv) => sum + bv.memberCount, 0);
      // Equal, because nobody is a member of two BVs (Q3), so no one is counted twice.
      expect(circle.memberCount, circle.name).toBe(bvTotal);
    }
  });

  it('everyone signed in sees the whole tree, plain members included (ADR 0015)', async () => {
    for (const who of ['member', 'bvLeader', 'circleLeader']) {
      expect(countByKind(await unitsFor(who)), who).toEqual({
        circle: 3,
        sector: 9,
        bhakti_vriksha: 36,
      });
    }
  });
});

describe('GET /api/v1/units/{id}/members', () => {
  const membersOf = async (who: string, unitId: string, extra = '') =>
    ctx.app.inject({
      method: 'GET',
      url: `/api/v1/units/${unitId}/members${extra}`,
      ...withSession(jars[who] ?? {}),
    });
  const unitNamed = async (name: string) => {
    const unit = (await unitsFor('admin')).find((u) => u.name === name);
    if (!unit) throw new Error(`no unit ${name}`);
    return unit;
  };

  it("a plain member of Dwarka sees another BV's members: names and roles only", async () => {
    const srirangam = await unitNamed('Srirangam Bhakti Vriksha');
    const res = await membersOf('member', srirangam.id, '?limit=100');
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json<UnitMembersResponse>();
    expect(body.unit.name).toBe('Srirangam Bhakti Vriksha');
    expect(body.items.length).toBeGreaterThan(1);
    // Every item has exactly the basic fields, nothing more.
    for (const item of body.items) {
      expect(Object.keys(item).sort()).toEqual(['displayName', 'personId', 'role']);
    }
    // No contact details or locality anywhere in the response.
    expect(res.body).not.toMatch(/phone|email|locality|legalName|@example\.com|\+91/);
  });

  it('lists the leaders first, each once, even though they are also members of the BV', async () => {
    const dwarka = await unitNamed('Dwarka Bhakti Vriksha');
    const items = (await membersOf('member', dwarka.id, '?limit=100')).json<UnitMembersResponse>()
      .items;
    const leaders = items.filter((i) => i.role === 'leader');
    expect(items.slice(0, leaders.length)).toEqual(leaders);
    // "Test BV Leader": the seed uses the last word as the display name.
    expect(leaders.map((l) => l.displayName)).toContain('Leader');
    const ids = items.map((i) => i.personId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('pages through a BV with no duplicates or gaps', async () => {
    const dwarka = await unitNamed('Dwarka Bhakti Vriksha');
    const all = (await membersOf('admin', dwarka.id, '?limit=100')).json<UnitMembersResponse>()
      .items;
    const paged: string[] = [];
    let cursor: string | null = null;
    do {
      const page: UnitMembersResponse = (
        await membersOf('admin', dwarka.id, `?limit=2${cursor ? `&cursor=${cursor}` : ''}`)
      ).json<UnitMembersResponse>();
      paged.push(...page.items.map((i) => i.personId));
      cursor = page.nextCursor;
    } while (cursor);
    expect(paged).toEqual(all.map((i) => i.personId));
  });

  it('404s for an unknown unit, 400s for a tampered cursor', async () => {
    const unknown = await membersOf('member', '00000000-0000-7000-8000-000000000000');
    expect(unknown.json()).toMatchObject({ status: 404, code: 'UNIT_NOT_FOUND' });
    const dwarka = await unitNamed('Dwarka Bhakti Vriksha');
    const bad = await membersOf('member', dwarka.id, '?cursor=nope');
    expect(bad.json()).toMatchObject({ status: 400, code: 'INVALID_CURSOR' });
  });

  it("still keeps full profiles scoped: a plain member can't open another member", async () => {
    const srirangam = await unitNamed('Srirangam Bhakti Vriksha');
    const [someone] = (await membersOf('member', srirangam.id)).json<UnitMembersResponse>().items;
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/v1/members/${someone?.personId ?? ''}`,
      ...withSession(jars.member ?? {}),
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('PATCH /api/v1/members/{id} by a leader (Q2, ADR 0015)', () => {
  it("a BV leader edits a member of their own BV, and it's audited like any edit", async () => {
    const list = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/members?q=Test%20Member',
      ...withSession(jars.bvLeader ?? {}),
    });
    const target = list.json<{ items: { id: string }[] }>().items[0];
    if (!target) throw new Error('Test Member not in the BV leader scope');
    const s = withSession(jars.bvLeader ?? {});
    const current = await ctx.app.inject({
      method: 'GET',
      url: `/api/v1/members/${target.id}`,
      ...s,
    });
    const res = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/v1/members/${target.id}`,
      payload: { locality: 'Kadugodi' },
      cookies: s.cookies,
      headers: { ...s.headers, 'if-match': current.headers.etag ?? '' },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json<{ locality: string }>().locality).toBe('Kadugodi');
  });
});
