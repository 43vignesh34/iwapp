import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { auditColumns, id } from './columns.ts';
import { orgUnit } from './hierarchy.ts';

/**
 * Someone without a login asking for one (ADR 0025, 0028). Only OPEN requests live here:
 * approving, declining or withdrawing deletes the row, so nothing is kept about a person we said
 * no to. What happened is in the audit log, without their name or email.
 */
export const accountRequest = pgTable(
  'account_request',
  {
    id: id(),
    /** The Google account's verified email: who is asking, and the login they'd get. */
    email: text().notNull(),
    name: text().notNull(),
    locality: text().notNull(),
    /** The Bhakti Vriksha they chose, if any. */
    unitId: uuid().references(() => orgUnit.id),
    /** The privacy notice they agreed to, and when. Becomes their consent on approval. */
    noticeVersion: text().notNull(),
    agreedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    ...auditColumns(),
  },
  (t) => [
    uniqueIndex('account_request_email_key').on(t.email),
    index('account_request_unit_id_idx').on(t.unitId),
    check('account_request_email_lowercase', sql`${t.email} = lower(${t.email})`),
  ],
);
