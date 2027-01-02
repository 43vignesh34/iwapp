import { index, pgTable, uuid } from 'drizzle-orm/pg-core';
import { auditColumns, id } from './columns.ts';
import { orgUnit } from './hierarchy.ts';
import { person } from './person.ts';

/**
 * Tells a BV's leaders that one of their members left to lead another BV (ADR 0026), or that a
 * parent added their child (ADR 0031). One row per leader, so each marks it as read for
 * themselves. Reading it deletes the row: the change itself is in the audit log.
 */
export const leaderNotice = pgTable(
  'leader_notice',
  {
    id: id(),
    /** The leader being told. */
    recipientId: uuid()
      .notNull()
      .references(() => person.id),
    /** The member who left, or the child. */
    personId: uuid()
      .notNull()
      .references(() => person.id),
    /** The BV they left. Null for a child: they are new. */
    fromUnitId: uuid().references(() => orgUnit.id),
    toUnitId: uuid()
      .notNull()
      .references(() => orgUnit.id),
    ...auditColumns(),
  },
  (t) => [index('leader_notice_recipient_id_idx').on(t.recipientId)],
);
