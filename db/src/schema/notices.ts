import { index, pgTable, uuid } from 'drizzle-orm/pg-core';
import { auditColumns, id } from './columns.ts';
import { orgUnit } from './hierarchy.ts';
import { person } from './person.ts';

/**
 * Tells a BV's leaders that one of their members left to lead another BV (ADR 0026). One row per
 * leader, so each marks it as read for themselves. Reading it deletes the row: the move itself is
 * in the member's history and the audit log.
 */
export const leaderNotice = pgTable(
  'leader_notice',
  {
    id: id(),
    /** The leader being told. */
    recipientId: uuid()
      .notNull()
      .references(() => person.id),
    /** The member who left. */
    personId: uuid()
      .notNull()
      .references(() => person.id),
    fromUnitId: uuid()
      .notNull()
      .references(() => orgUnit.id),
    toUnitId: uuid()
      .notNull()
      .references(() => orgUnit.id),
    ...auditColumns(),
  },
  (t) => [index('leader_notice_recipient_id_idx').on(t.recipientId)],
);
