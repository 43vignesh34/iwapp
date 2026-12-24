import { appUser, auditLog, person, type DbOrTx } from '@iwapp/db';
import { and, desc, eq, or, lt, sql } from 'drizzle-orm';

/**
 * One page of the audit log, newest first: keyset on (at, id) descending (ADR 0012's pattern,
 * reversed). Reads app_user and person for the actor's name: reads only (ADR 0017 #7).
 */
export async function listAudit(
  db: DbOrTx,
  filter: { entityId?: string; limit: number; before?: { at: string; id: string } },
) {
  return db
    .select({
      id: auditLog.id,
      at: auditLog.at,
      actorId: auditLog.actorId,
      actorName: person.displayName,
      action: auditLog.action,
      entity: auditLog.entity,
      entityId: auditLog.entityId,
      changes: auditLog.changes,
      requestId: auditLog.requestId,
    })
    .from(auditLog)
    .leftJoin(appUser, eq(appUser.id, auditLog.actorId))
    .leftJoin(person, eq(person.id, appUser.personId))
    .where(
      and(
        filter.entityId ? eq(auditLog.entityId, filter.entityId) : undefined,
        filter.before
          ? or(
              lt(auditLog.at, sql`${filter.before.at}::timestamptz`),
              and(
                eq(auditLog.at, sql`${filter.before.at}::timestamptz`),
                lt(auditLog.id, filter.before.id),
              ),
            )
          : undefined,
      ),
    )
    .orderBy(desc(auditLog.at), desc(auditLog.id))
    .limit(filter.limit + 1);
}
