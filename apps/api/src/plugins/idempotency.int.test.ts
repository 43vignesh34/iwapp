import { appUser, idempotencyKey, membership, orgUnit, person } from '@iwapp/db';
import { TEST_USERS } from '@iwapp/seed';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededApp } from '../../test/app.ts';
import { signIn, withSession, type CookieJar } from '../../test/session.ts';

/** Idempotency-Key on POST /users (ADR 0019, specs/features/idempotency-key.md). */
let ctx: Awaited<ReturnType<typeof seededApp>>;
let admin: CookieJar;
beforeAll(async () => {
  ctx = await seededApp();
  admin = await signIn(ctx.app, TEST_USERS.admin.email);
});
afterAll(async () => {
  await ctx.close();
});

let n = 0;
/** A new Dwarka person with no login, so each test adds a login nobody else touches. */
async function newPerson() {
  const db = ctx.database.db;
  const [dwarka] = await db
    .select({ id: orgUnit.id })
    .from(orgUnit)
    .where(eq(orgUnit.name, 'Dwarka Bhakti Vriksha'));
  const [p] = await db
    .insert(person)
    .values({
      legalName: `Idem ${String(++n)}`,
      displayName: `Idem ${String(n)}`,
      locality: 'Hoodi',
    })
    .returning();
  if (!dwarka || !p) throw new Error('fixture missing');
  await db
    .insert(membership)
    .values({ personId: p.id, unitId: dwarka.id, unitKind: 'bhakti_vriksha', role: 'member' });
  return p.id;
}
const add = (jar: CookieJar, body: object, key?: string) => {
  const session = withSession(jar);
  return ctx.app.inject({
    method: 'POST',
    url: '/api/v1/users',
    payload: body,
    cookies: session.cookies,
    headers: { ...session.headers, ...(key === undefined ? {} : { 'idempotency-key': key }) },
  });
};
const loginsOf = (personId: string) =>
  ctx.database.db.select().from(appUser).where(eq(appUser.personId, personId));

describe('Idempotency-Key on POST /users', () => {
  it('a retry with the same key gets the first answer, and nothing is created twice', async () => {
    const personId = await newPerson();
    const body = { personId, email: `retry-${personId}@example.com` };
    const key = crypto.randomUUID();

    const first = await add(admin, body, key);
    const retry = await add(admin, body, key);
    expect(first.statusCode).toBe(201);
    expect(retry.statusCode).toBe(201);
    expect(retry.json()).toEqual(first.json());
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.headers.etag).toBe(first.headers.etag);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(await loginsOf(personId)).toHaveLength(1);
  });

  it('without the header, a second add is refused as before (409)', async () => {
    const personId = await newPerson();
    const body = { personId, email: `nokey-${personId}@example.com` };
    expect((await add(admin, body)).statusCode).toBe(201);
    // Both unique indexes clash; Postgres names whichever it checks first, so just the status.
    expect((await add(admin, body)).statusCode).toBe(409);
    expect(await loginsOf(personId)).toHaveLength(1);
  });

  it('the same key with a different body is refused (422)', async () => {
    const key = crypto.randomUUID();
    const a = await newPerson();
    const b = await newPerson();
    expect((await add(admin, { personId: a, email: `a-${a}@example.com` }, key)).statusCode).toBe(
      201,
    );
    const res = await add(admin, { personId: b, email: `b-${b}@example.com` }, key);
    expect(res.json()).toMatchObject({ status: 422, code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await loginsOf(b)).toHaveLength(0);
  });

  it('a failed attempt is not stored: fixing the request and retrying with the key works', async () => {
    const personId = await newPerson();
    const key = crypto.randomUUID();
    // Email already taken → 409, which releases the key.
    const taken = await add(admin, { personId, email: TEST_USERS.member.email }, key);
    expect(taken.statusCode).toBe(409);
    const [row] = await ctx.database.db
      .select()
      .from(idempotencyKey)
      .where(eq(idempotencyKey.key, key));
    expect(row).toBeUndefined();
    const fixed = await add(admin, { personId, email: `fixed-${personId}@example.com` }, key);
    expect(fixed.statusCode).toBe(201);
  });

  it('keys belong to one user: the same key from someone else runs as new', async () => {
    const leader = await signIn(ctx.app, TEST_USERS.bvLeader.email);
    const key = crypto.randomUUID();
    const a = await newPerson();
    const b = await newPerson();
    expect((await add(admin, { personId: a, email: `u1-${a}@example.com` }, key)).statusCode).toBe(
      201,
    );
    const theirs = await add(leader, { personId: b, email: `u2-${b}@example.com` }, key);
    expect(theirs.statusCode).toBe(201);
    expect(theirs.headers['idempotent-replayed']).toBeUndefined();
  });

  it('two identical requests at once create one login', async () => {
    const personId = await newPerson();
    const body = { personId, email: `race-${personId}@example.com` };
    const key = crypto.randomUUID();
    const [a, b] = await Promise.all([add(admin, body, key), add(admin, body, key)]);
    const codes = [a.statusCode, b.statusCode].sort();
    // Either the second waited for nothing (409, still running) or arrived after (replayed 201).
    expect([
      [201, 201],
      [201, 409],
    ]).toContainEqual(codes);
    expect(await loginsOf(personId)).toHaveLength(1);
  });

  it('a key older than 24 hours counts as new', async () => {
    const key = crypto.randomUUID();
    const a = await newPerson();
    expect((await add(admin, { personId: a, email: `old-${a}@example.com` }, key)).statusCode).toBe(
      201,
    );
    await ctx.database.db
      .update(idempotencyKey)
      .set({ createdAt: sql`now() - interval '25 hours'` })
      .where(eq(idempotencyKey.key, key));
    const b = await newPerson();
    const res = await add(admin, { personId: b, email: `new-${b}@example.com` }, key);
    expect(res.statusCode).toBe(201);
    expect(res.headers['idempotent-replayed']).toBeUndefined();
  });

  it('refuses an invalid key (400) before doing anything', async () => {
    const personId = await newPerson();
    const res = await add(admin, { personId, email: `bad-${personId}@example.com` }, 'has space');
    expect(res.json()).toMatchObject({ status: 400, code: 'INVALID_IDEMPOTENCY_KEY' });
    expect(await loginsOf(personId)).toHaveLength(0);
  });

  it('a request refused by the rules never claims a key (403 from a member)', async () => {
    const member = await signIn(ctx.app, TEST_USERS.member.email);
    const key = crypto.randomUUID();
    const personId = await newPerson();
    const res = await add(member, { personId, email: `m-${personId}@example.com` }, key);
    expect(res.statusCode).toBe(403);
    const rows = await ctx.database.db
      .select()
      .from(idempotencyKey)
      .where(eq(idempotencyKey.key, key));
    expect(rows).toHaveLength(0);
  });
});
