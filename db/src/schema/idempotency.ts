import { integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { appUser } from './auth.ts';

/**
 * One row per Idempotency-Key a user has sent to a create POST (ADR 0019). Lets a retried
 * request get the first answer back instead of creating a second record.
 *
 * - Keys belong to one user: the primary key is (user_id, key).
 * - `status_code` is null while the request is still running.
 * - Rows count for 24 hours. A nightly purge comes with nightly.yml (M4).
 * - `response_body` can hold personal data (a new login's email): never log it.
 *
 * A technical table (ADR 0009): no version/updated_by columns.
 */
export const idempotencyKey = pgTable(
  'idempotency_key',
  {
    userId: uuid()
      .notNull()
      .references(() => appUser.id, { onDelete: 'cascade' }),
    key: text().notNull(),
    /** SHA-256 of method, path and body: tells a retry from a different request. */
    requestHash: text().notNull(),
    statusCode: integer(),
    responseBody: jsonb(),
    responseEtag: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);
