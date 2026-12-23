import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  pgEnum,
  pgTable,
  smallint,
  text,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { auditColumns, id } from './columns.ts';

/** Optional (data minimisation). Not recorded = null (ADR 0020 #4). */
export const personGender = pgEnum('person_gender', ['male', 'female']);

export const personStatus = pgEnum('person_status', [
  'active',
  'inactive',
  'moved',
  'deceased',
  'archived',
]);

/**
 * A person known to the congregation: the centre of the data model (spec §5).
 * Spec §5's full column set since M1 B1 (ADR 0020). Only name and locality are required (data
 * minimisation, spec §6); everything else is optional.
 */
export const person = pgTable(
  'person',
  {
    id: id(),
    legalName: text().notNull(),
    displayName: text().notNull(),
    locality: text().notNull(),
    email: text(),
    // Explicit name: automatic snake_case would produce "phone_e_164".
    phoneE164: text('phone_e164'),
    whatsappE164: text('whatsapp_e164'),
    initiatedName: text(),
    gender: personGender(),
    /** Exact date of birth, when known. */
    dob: date({ mode: 'string' }),
    /** When only an approximate age is known (spec A7). Equals dob's year when dob is set. */
    birthYear: smallint(),
    hometown: text(),
    workplace: text(),
    /** Year first connected to Krishna consciousness. */
    kcSinceYear: smallint(),
    /** Leaders' notes. Never logged (Pino redaction). */
    notes: text(),
    /** A minor's guardian (spec §6 Minors). Used from M1 B4. */
    guardianPersonId: uuid().references((): AnyPgColumn => person.id),
    status: personStatus().notNull().default('active'),
    ...auditColumns(),
  },
  (t) => [
    check('person_legal_name_not_blank', sql`btrim(${t.legalName}) <> ''`),
    check('person_display_name_not_blank', sql`btrim(${t.displayName}) <> ''`),
    // E.164: "+" then 7–15 digits, no leading zero. Normalising "98765 43210" is the app's job.
    check('person_phone_e164_format', sql`${t.phoneE164} ~ '^\\+[1-9][0-9]{6,14}$'`),
    check('person_email_lowercase', sql`${t.email} = lower(${t.email})`),
    check('person_whatsapp_e164_format', sql`${t.whatsappE164} ~ '^\\+[1-9][0-9]{6,14}$'`),
    check('person_birth_year_range', sql`${t.birthYear} between 1900 and 2100`),
    check('person_kc_since_year_range', sql`${t.kcSinceYear} between 1900 and 2100`),
    // A date of birth and a birth year can't disagree.
    check(
      'person_dob_matches_birth_year',
      sql`${t.dob} is null or ${t.birthYear} = extract(year from ${t.dob})`,
    ),
    check('person_not_own_guardian', sql`${t.guardianPersonId} <> ${t.id}`),
    // Typo-tolerant name search and the duplicate check (pg_trgm, M1 B3, ADR 0022). GIN trigram
    // indexes also speed up ILIKE '%…%'.
    index('person_legal_name_trgm_idx').using('gin', t.legalName.op('gin_trgm_ops')),
    index('person_display_name_trgm_idx').using('gin', t.displayName.op('gin_trgm_ops')),
  ],
);
