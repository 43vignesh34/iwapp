import { leaderNotice, orgUnit, person, type DbOrTx } from '@iwapp/db';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

/**
 * Tells each recipient that someone left a BV to lead another or, with no `fromUnitId`, that a
 * parent added their child. Call it in the same transaction.
 */
export async function addNotices(
  tx: DbOrTx,
  values: {
    recipientIds: string[];
    personId: string;
    fromUnitId?: string;
    toUnitId: string;
    by: string;
  },
): Promise<void> {
  const { recipientIds, by, ...rest } = values;
  if (recipientIds.length === 0) return;
  await tx
    .insert(leaderNotice)
    .values(
      recipientIds.map((recipientId) => ({ ...rest, recipientId, createdBy: by, updatedBy: by })),
    );
}

const fromUnit = alias(orgUnit, 'from_unit');
const toUnit = alias(orgUnit, 'to_unit');
const guardian = alias(person, 'guardian');

/** One person's unread notices, oldest first (UUIDv7 ids sort by when they were made). */
export async function noticesFor(db: DbOrTx, recipientId: string) {
  return (
    db
      .select({
        id: leaderNotice.id,
        person: { id: person.id, displayName: person.displayName },
        from: { id: fromUnit.id, name: fromUnit.name },
        to: { id: toUnit.id, name: toUnit.name },
        guardian: { id: guardian.id, displayName: guardian.displayName },
        createdAt: leaderNotice.createdAt,
      })
      .from(leaderNotice)
      .innerJoin(person, eq(person.id, leaderNotice.personId))
      .leftJoin(fromUnit, eq(fromUnit.id, leaderNotice.fromUnitId))
      .innerJoin(toUnit, eq(toUnit.id, leaderNotice.toUnitId))
      // Only a child's notice names who added them.
      .leftJoin(
        guardian,
        and(eq(guardian.id, person.guardianPersonId), isNull(leaderNotice.fromUnitId)),
      )
      // Archived people leave every list (ADR 0021).
      .where(and(eq(leaderNotice.recipientId, recipientId), ne(person.status, 'archived')))
      .orderBy(asc(leaderNotice.id))
  );
}

/** Only ever the recipient's own. False if there was none. */
export async function deleteNotice(db: DbOrTx, id: string, recipientId: string): Promise<boolean> {
  const rows = await db
    .delete(leaderNotice)
    .where(and(eq(leaderNotice.id, id), eq(leaderNotice.recipientId, recipientId)))
    .returning({ id: leaderNotice.id });
  return rows.length > 0;
}
