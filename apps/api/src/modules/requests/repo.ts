import { accountRequest, orgUnit, type DbOrTx } from '@iwapp/db';
import { and, asc, count, eq, gt, inArray } from 'drizzle-orm';

/** SQL only. Reads org_unit for names (ADR 0017 #7); writes only account_request. */

/** The Bhakti Vrikshas someone may choose on the form. */
export async function activeBvs(db: DbOrTx) {
  return db
    .select({ id: orgUnit.id, name: orgUnit.name })
    .from(orgUnit)
    .where(and(eq(orgUnit.kind, 'bhakti_vriksha'), eq(orgUnit.active, true)))
    .orderBy(asc(orgUnit.name));
}

export async function hasOpenRequest(db: DbOrTx, email: string): Promise<boolean> {
  const rows = await db
    .select({ id: accountRequest.id })
    .from(accountRequest)
    .where(eq(accountRequest.email, email));
  return rows.length > 0;
}

export async function insertRequest(db: DbOrTx, values: typeof accountRequest.$inferInsert) {
  const [row] = await db.insert(accountRequest).values(values).returning({ id: accountRequest.id });
  if (!row) throw new Error('insert returned no row');
  return row.id;
}

/** The join condition that makes an archived BV count as "none chosen". */
const chosenBv = and(eq(orgUnit.id, accountRequest.unitId), eq(orgUnit.active, true));
const columns = {
  id: accountRequest.id,
  name: accountRequest.name,
  locality: accountRequest.locality,
  email: accountRequest.email,
  requestedAt: accountRequest.createdAt,
  noticeVersion: accountRequest.noticeVersion,
  agreedAt: accountRequest.agreedAt,
  unitId: orgUnit.id,
  unitName: orgUnit.name,
};

/** `units: null` means all of them, including requests with no BV. */
const answerableBy = (units: readonly string[] | null) =>
  units ? inArray(orgUnit.id, [...units]) : undefined;

/** Oldest first: UUIDv7 ids sort by when they were made. */
export async function listRequests(
  db: DbOrTx,
  filter: { units: readonly string[] | null; limit: number; after?: string },
) {
  return db
    .select(columns)
    .from(accountRequest)
    .leftJoin(orgUnit, chosenBv)
    .where(
      and(
        answerableBy(filter.units),
        filter.after ? gt(accountRequest.id, filter.after) : undefined,
      ),
    )
    .orderBy(asc(accountRequest.id))
    .limit(filter.limit + 1);
}

export async function countRequests(db: DbOrTx, units: readonly string[] | null): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(accountRequest)
    .leftJoin(orgUnit, chosenBv)
    .where(answerableBy(units));
  return row?.n ?? 0;
}

/**
 * One request, locked until the transaction ends. A second approver waits here, and then finds
 * nothing, because the first one's answer deleted it.
 */
export async function lockRequest(tx: DbOrTx, id: string) {
  const [row] = await tx
    .select(columns)
    .from(accountRequest)
    .leftJoin(orgUnit, chosenBv)
    .where(eq(accountRequest.id, id))
    .for('update', { of: accountRequest });
  return row;
}

export async function deleteRequest(tx: DbOrTx, id: string): Promise<void> {
  await tx.delete(accountRequest).where(eq(accountRequest.id, id));
}

/** Returns the id of the request it deleted, if there was one. */
export async function deleteRequestOf(tx: DbOrTx, email: string): Promise<string | undefined> {
  const [row] = await tx
    .delete(accountRequest)
    .where(eq(accountRequest.email, email))
    .returning({ id: accountRequest.id });
  return row?.id;
}
