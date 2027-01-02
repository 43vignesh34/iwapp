import { sql } from 'drizzle-orm';
import {
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { auditColumns, id } from './columns.ts';
import { person } from './person.ts';

/** How consent was given (spec §5): online by the member, a paper form, or recorded by a leader. */
export const consentMethod = pgEnum('consent_method', ['self', 'paper', 'leader', 'guardian']);

/**
 * Consent to the privacy notice (spec §5, §6; M1 B4, ADR 0023). One row per consent given;
 * withdrawing sets `withdrawn_at`, and consenting again adds a new row, so the history stays.
 */
export const personConsent = pgTable(
  'person_consent',
  {
    id: id(),
    personId: uuid()
      .notNull()
      .references(() => person.id),
    /** Which version of the notice they agreed to. */
    noticeVersion: text().notNull(),
    method: consentMethod().notNull(),
    grantedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** app_user.id of whoever recorded it (the member themselves for `self`). */
    recordedBy: uuid().notNull(),
    withdrawnAt: timestamp({ withTimezone: true }),
    ...auditColumns(),
  },
  (t) => [
    index('person_consent_person_id_idx').on(t.personId),
    // At most one consent in force per person.
    uniqueIndex('person_consent_one_active')
      .on(t.personId)
      .where(sql`${t.withdrawnAt} IS NULL`),
  ],
);

/** The four groups of optional fields a member can show or hide (spec §5). */
export const fieldGroup = pgEnum('field_group', ['contact', 'personal', 'work', 'spiritual']);
/** Who may see a group, besides the member: their leaders and admins, admins only, or no one. */
export const visibilityLevel = pgEnum('visibility_level', ['leaders', 'admins', 'private']);

/**
 * A member's choice of who sees each field group (spec §5). No row means the default, `leaders`.
 */
export const personVisibility = pgTable(
  'person_visibility',
  {
    personId: uuid()
      .notNull()
      .references(() => person.id),
    fieldGroup: fieldGroup().notNull(),
    level: visibilityLevel().notNull(),
    ...auditColumns(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.fieldGroup] })],
);
