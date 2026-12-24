import { appUser } from '@iwapp/db';
import { TEST_USERS } from '@iwapp/seed';
import type { AuditListResponse, MemberDetail } from '@iwapp/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from '../../../test/app.ts';
import { signIn, withSession, type CookieJar } from '../../../test/session.ts';

let ctx: Awaited<ReturnType<typeof seededApp>>;
let admin: CookieJar;
let memberPersonId: string;
beforeAll(async () => {
  ctx = await seededApp();
  admin = await signIn(ctx.app, TEST_USERS.admin.email);
  const [row] = await ctx.database.db
    .select()
    .from(appUser)
    .where(eq(appUser.email, TEST_USERS.member.email));
  memberPersonId = row?.personId ?? '';
  // Two changes to the same member, so the log has something to show.
  for (const locality of ['Varthur', 'Kadugodi']) {
    const m = (
      await ctx.app.inject({
        method: 'GET',
        url: `/api/v1/members/${memberPersonId}`,
        ...withSession(admin),
      })
    ).json<MemberDetail>();
    const s = withSession(admin);
    await ctx.app.inject({
      method: 'PATCH',
      url: `/api/v1/members/${memberPersonId}`,
      payload: { locality },
      cookies: s.cookies,
      headers: { ...s.headers, 'if-match': `"${String(m.version)}"` },
    });
  }
});
afterAll(async () => {
  await ctx.close();
});

const list = (jar: CookieJar, query = '') =>
  ctx.app.inject({ method: 'GET', url: `/api/v1/audit${query}`, ...withSession(jar) });

describe('GET /api/v1/audit (M1 B5)', () => {
  it('shows an admin who changed what, newest first', async () => {
    const res = await list(admin, `?entityId=${memberPersonId}`);
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json<AuditListResponse>().items;
    expect(items.map((e) => e.changes?.locality?.new)).toEqual(['Kadugodi', 'Varthur']);
    expect(items[0]).toMatchObject({
      action: 'member.update',
      entity: 'person',
      actor: { displayName: expect.any(String) as string },
    });
  });

  it('pages through the log with no gaps or repeats', async () => {
    const all = (await list(admin, '?limit=100')).json<AuditListResponse>().items.map((e) => e.id);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: AuditListResponse = (
        await list(admin, `?limit=1${cursor ? `&cursor=${cursor}` : ''}`)
      ).json<AuditListResponse>();
      seen.push(...page.items.map((e) => e.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(all);
  });

  it('refuses everyone but admins, even the Supervising Preacher (403)', async () => {
    for (const who of [TEST_USERS.member, TEST_USERS.bvLeader, TEST_USERS.preacher]) {
      expect((await list(await signIn(ctx.app, who.email))).statusCode).toBe(403);
    }
  });

  it('rejects a tampered cursor (400)', async () => {
    expect((await list(admin, '?cursor=nonsense')).json()).toMatchObject({
      status: 400,
      code: 'INVALID_CURSOR',
    });
  });
});
