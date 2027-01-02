import {
  appUser,
  membership,
  orgUnit,
  person,
  personConsent,
  personVisibility,
  type DbOrTx,
} from '@iwapp/db';
import type {
  ConsentMethod,
  ConsentState,
  FieldGroup,
  MemberLoginFilter,
  Visibility,
  VisibilityLevel,
} from '@iwapp/shared';
import {
  and,
  asc,
  between,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  not,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import type { Search } from './domain/search.ts';

export interface ListFilter {
  /** null = no scope filter (admins). Otherwise only people in one of these units. */
  scopeUnitIds: readonly string[] | null;
  search?: Search;
  limit: number;
  after?: { legalName: string; id: string };
  /** Archived members are left out unless this is true (ADR 0021). */
  includeArchived?: boolean;
  login?: MemberLoginFilter;
}

/** Escapes LIKE wildcards in user input, so "50%" searches for "50%", not "50 then anything". */
function likeContains(input: string): string {
  return `%${input.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Per word, at least this pg_trgm similarity counts as a typo (measured: ADR 0022). */
const WORD_SIMILARITY = 0.4;

/**
 * Typo-tolerant name match (ADR 0022): EVERY word typed must start, or nearly match, some word
 * of the legal or display name. "Radika" finds "Radhika Sharma" (0.5); "test bv" doesn't match
 * "Test Other Leader", because "bv" matches none of its words.
 * Words split on anything not a letter or digit. POSIX classes, not "\s": a backslash in a JS
 * template literal is silently dropped, which turned "\s+" into "s+" (split on the letter s).
 */
export function nameMatches(text: string, legalName: AnyColumn, displayName: AnyColumn) {
  // At least one letter or digit: otherwise "every word matches" is vacuously true ("%" → all).
  return sql`${text} ~ '[[:alnum:]]' AND NOT EXISTS (
    SELECT 1 FROM unnest(regexp_split_to_array(lower(${text}), '[^[:alnum:]]+')) AS t(tok)
    WHERE tok <> '' AND NOT EXISTS (
      SELECT 1
      FROM unnest(regexp_split_to_array(lower(${legalName} || ' ' || ${displayName}), '[^[:alnum:]]+')) AS w(word)
      WHERE starts_with(word, tok) OR similarity(tok, word) >= ${WORD_SIMILARITY}
    )
  )`;
}

/**
 * A search as SQL (ADR 0022): part of a phone number; or an email, or a name with typos allowed.
 * Results never leave the searcher's scope (the scope filter runs alongside).
 */
export function matches(search: Search, searcher: 'admin' | 'leader') {
  const contactOk = contactSearchableBy(searcher, person.id);
  if (search.kind === 'phone') {
    return and(sql`${person.phoneE164} like ${`%${search.digits}%`}`, contactOk);
  }
  const text = search.text;
  return or(
    ilike(person.legalName, likeContains(text)),
    ilike(person.displayName, likeContains(text)),
    and(ilike(person.email, likeContains(text)), contactOk),
    nameMatches(text, person.legalName, person.displayName),
  );
}

/**
 * May this searcher match on the person's phone or email (ADR 0023)? Otherwise a search would
 * reveal a number the member hid. Admins: unless the member made contact `private`. Leaders:
 * contact left at `leaders` (the default), and consent not withdrawn.
 */
export function contactSearchableBy(searcher: 'admin' | 'leader', personId: AnyColumn) {
  const level = sql`(SELECT v.level FROM person_visibility v
                     WHERE v.person_id = ${personId} AND v.field_group = 'contact')`;
  if (searcher === 'admin') return sql`coalesce(${level}, 'leaders') <> 'private'`;
  // ...and not a minor, whose contact details are admin-only (ADR 0024): same rule as isMinor().
  return sql`coalesce(${level}, 'leaders') = 'leaders' AND NOT coalesce(
    (SELECT CASE
       WHEN p.dob IS NOT NULL THEN p.dob > current_date - interval '18 years'
       WHEN p.birth_year IS NOT NULL THEN extract(year FROM current_date) - p.birth_year <= 18
       ELSE false END
     FROM person p WHERE p.id = ${personId}), false) AND NOT (
    EXISTS (SELECT 1 FROM person_consent c WHERE c.person_id = ${personId})
    AND NOT EXISTS (SELECT 1 FROM person_consent c
                    WHERE c.person_id = ${personId} AND c.withdrawn_at IS NULL)
  )`;
}

/** Has a login that matches `condition` (any login, without one). */
function hasLogin(condition?: SQL) {
  return sql`exists (
    select 1 from ${appUser} where ${and(eq(appUser.personId, person.id), condition)}
  )`;
}

function loginIs(login: MemberLoginFilter) {
  if (login === 'none') return not(hasLogin());
  return hasLogin(login === 'admin' ? eq(appUser.isAdmin, true) : eq(appUser.status, login));
}

/**
 * One page of members, ordered by (legal_name, id), using KEYSET pagination: "rows after the
 * last one you saw", not OFFSET. Pages stay fast on page 200, and don't skip or repeat rows
 * when someone is added meanwhile. The scope filter runs in SQL, so a leader's request never
 * even loads people outside their units.
 */
export async function listMembers(db: DbOrTx, filter: ListFilter) {
  const activeBv = db
    .select({ personId: membership.personId, name: orgUnit.name })
    .from(membership)
    .innerJoin(orgUnit, eq(orgUnit.id, membership.unitId))
    .where(
      and(
        isNull(membership.endDate),
        eq(membership.role, 'member'),
        eq(membership.unitKind, 'bhakti_vriksha'),
      ),
    )
    .as('active_bv');

  const conditions = [
    filter.includeArchived ? undefined : sql`${person.status} <> 'archived'`,
    filter.scopeUnitIds === null
      ? undefined
      : filter.scopeUnitIds.length === 0
        ? sql`false`
        : sql`exists (
            select 1 from ${membership} m
            where m.person_id = ${person.id}
              and m.end_date is null
              and ${inArray(sql`m.unit_id`, [...filter.scopeUnitIds])}
          )`,
    filter.search
      ? or(
          matches(filter.search, filter.scopeUnitIds === null ? 'admin' : 'leader'),
          // The login email too. Not hidden by contact visibility: whoever may list these members
          // may see their logins (ADR 0017, 0030).
          filter.search.kind === 'text'
            ? hasLogin(ilike(appUser.email, likeContains(filter.search.text)))
            : undefined,
        )
      : undefined,
    filter.login ? loginIs(filter.login) : undefined,
    filter.after
      ? or(
          gt(person.legalName, filter.after.legalName),
          and(eq(person.legalName, filter.after.legalName), gt(person.id, filter.after.id)),
        )
      : undefined,
  ];

  return db
    .select({
      id: person.id,
      displayName: person.displayName,
      legalName: person.legalName,
      locality: person.locality,
      status: person.status,
      bhaktiVriksha: activeBv.name,
      // A correlated subquery: runs per row, but only for the ≤ 101 rows of this page.
      leads: sql<{
        name: string;
        kind: 'circle' | 'sector' | 'bhakti_vriksha';
      } | null>`(
        select json_build_object('name', u.name, 'kind', u.kind)
        from ${membership} m
        join ${orgUnit} u on u.id = m.unit_id
        where m.person_id = ${person.id}
          and m.end_date is null
          and m.role = 'leader'
        order by case u.kind when 'circle' then 0 when 'sector' then 1 else 2 end,
                 u.name
        limit 1
      )`,
    })
    .from(person)
    .leftJoin(activeBv, eq(activeBv.personId, person.id))
    .where(and(...conditions))
    .orderBy(asc(person.legalName), asc(person.id))
    .limit(filter.limit + 1); // one extra row tells us whether there's a next page
}

export async function findPerson(db: DbOrTx, id: string) {
  const [row] = await db.select().from(person).where(eq(person.id, id)).limit(1);
  return row;
}

type UnitRole = 'member' | 'leader';
/** The membership_role enum also has group roles (owner, facilitator). Unit memberships can't
 *  hold them: CHECK membership_unit_role. TypeScript can't see CHECK constraints, so we narrow
 *  here explicitly instead of casting. */
const isUnitRole = (role: string): role is UnitRole => role === 'member' || role === 'leader';

export async function unitsOf(db: DbOrTx, personId: string) {
  const rows = await db
    .select({ id: orgUnit.id, name: orgUnit.name, kind: orgUnit.kind, role: membership.role })
    .from(membership)
    .innerJoin(orgUnit, eq(orgUnit.id, membership.unitId))
    .where(and(eq(membership.personId, personId), isNull(membership.endDate)))
    .orderBy(asc(orgUnit.kind), asc(orgUnit.name));
  return rows.flatMap((r) => (isUnitRole(r.role) ? [{ ...r, role: r.role }] : []));
}

export type PersonChanges = Partial<
  Pick<
    typeof person.$inferInsert,
    | 'legalName'
    | 'displayName'
    | 'locality'
    | 'email'
    | 'phoneE164'
    | 'whatsappE164'
    | 'initiatedName'
    | 'gender'
    | 'dob'
    | 'birthYear'
    | 'hometown'
    | 'workplace'
    | 'kcSinceYear'
    | 'notes'
    | 'guardianPersonId'
  >
>;

/**
 * Optimistic locking: update only if the row is still at the version the client read. The check
 * and the write are ONE statement, so no other write can slip in between. Returns undefined if
 * the version didn't match (someone else saved first) or the person doesn't exist.
 */
export async function updatePersonIfVersion(
  db: DbOrTx,
  id: string,
  expectedVersion: number,
  changes: PersonChanges,
  updatedBy: string,
) {
  const [row] = await db
    .update(person)
    .set({ ...changes, updatedBy, updatedAt: sql`now()`, version: sql`${person.version} + 1` })
    .where(and(eq(person.id, id), eq(person.version, expectedVersion)))
    .returning();
  return row;
}

/** Adds a person (B2). Only name and locality are required (data minimisation, spec §6). */
export async function insertPerson(
  db: DbOrTx,
  values: PersonChanges & { legalName: string; displayName: string; locality: string },
  by: string,
) {
  const [row] = await db
    .insert(person)
    .values({ ...values, createdBy: by, updatedBy: by })
    .returning();
  if (!row) throw new Error('insert returned no row');
  return row;
}

/**
 * Does this person have a login that can sign in (invited or active)? Reads app_user, which the
 * users module owns: reads across modules are fine, writes are not (ADR 0017 #7).
 */
export async function hasUsableLogin(db: DbOrTx, personId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: appUser.id })
    .from(appUser)
    .where(and(eq(appUser.personId, personId), sql`${appUser.status} <> 'disabled'`))
    .limit(1);
  return row !== undefined;
}

/** Sets the person's status if they're still at the version the client read (archive, unarchive). */
export async function setStatusIfVersion(
  db: DbOrTx,
  id: string,
  expectedVersion: number,
  status: 'active' | 'archived',
  by: string,
) {
  const [row] = await db
    .update(person)
    .set({ status, updatedBy: by, updatedAt: sql`now()`, version: sql`${person.version} + 1` })
    .where(and(eq(person.id, id), eq(person.version, expectedVersion)))
    .returning();
  return row;
}

/** Which of these units are active Bhakti Vrikshas (reads org_unit; hierarchy owns its writes). */
export async function activeBvIdsAmong(db: DbOrTx, unitIds: string[]): Promise<string[]> {
  if (unitIds.length === 0) return [];
  const rows = await db
    .select({ id: orgUnit.id })
    .from(orgUnit)
    .where(
      and(
        inArray(orgUnit.id, unitIds),
        eq(orgUnit.kind, 'bhakti_vriksha'),
        eq(orgUnit.active, true),
      ),
    );
  return rows.map((r) => r.id);
}

/**
 * Likely duplicates of someone about to be added (ADR 0022): the same phone, the same email, or a
 * legal name at least 0.5 similar (pg_trgm). Looks across the WHOLE congregation, archived people
 * included, because a duplicate is often outside the adder's scope. Returns basic details only.
 */
export async function findDuplicates(
  db: DbOrTx,
  probe: { legalName?: string; phoneE164?: string; email?: string },
  limit = 5,
) {
  const reasons = [
    probe.phoneE164 ? sql`CASE WHEN p.phone_e164 = ${probe.phoneE164} THEN 'phone' END` : null,
    probe.email ? sql`CASE WHEN p.email = ${probe.email} THEN 'email' END` : null,
    probe.legalName
      ? sql`CASE WHEN similarity(p.legal_name, ${probe.legalName}) >= 0.5 THEN 'name' END`
      : null,
  ].filter((r) => r !== null);
  if (reasons.length === 0) return [];
  const result = await db.execute<{
    id: string;
    display_name: string;
    status: string;
    bhakti_vriksha: string | null;
    reason: 'phone' | 'email' | 'name';
    unit_ids: string[];
  }>(sql`
    SELECT * FROM (
      SELECT p.id, p.display_name, p.status,
             COALESCE(${sql.join(reasons, sql`, `)}) AS reason,
             ${probe.legalName ? sql`similarity(p.legal_name, ${probe.legalName})` : sql`0`} AS score,
             (SELECT u.name FROM membership m JOIN org_unit u ON u.id = m.unit_id
               WHERE m.person_id = p.id AND m.end_date IS NULL AND m.role = 'member'
                 AND m.unit_kind = 'bhakti_vriksha' LIMIT 1) AS bhakti_vriksha,
             ARRAY(SELECT m.unit_id::text FROM membership m
                    WHERE m.person_id = p.id AND m.end_date IS NULL) AS unit_ids
      FROM person p
    ) AS candidates
    WHERE reason IS NOT NULL
    ORDER BY CASE reason WHEN 'phone' THEN 0 WHEN 'email' THEN 1 ELSE 2 END, score DESC, id
    LIMIT ${limit}
  `);
  return result.rows.map((r) => ({
    id: r.id,
    displayName: r.display_name,
    archived: r.status === 'archived',
    bhaktiVriksha: r.bhakti_vriksha,
    reason: r.reason,
    unitIds: r.unit_ids,
  }));
}

/** The member's consent as it stands: the latest row decides (ADR 0023). */
export async function consentOf(db: DbOrTx, personId: string): Promise<ConsentState> {
  const [row] = await db
    .select()
    .from(personConsent)
    .where(eq(personConsent.personId, personId))
    .orderBy(sql`${personConsent.grantedAt} DESC`, sql`${personConsent.id} DESC`)
    .limit(1);
  if (!row) {
    return {
      status: 'none',
      noticeVersion: null,
      method: null,
      grantedAt: null,
      withdrawnAt: null,
    };
  }
  return {
    status: row.withdrawnAt ? 'withdrawn' : 'given',
    noticeVersion: row.noticeVersion,
    method: row.method,
    grantedAt: row.grantedAt.toISOString(),
    withdrawnAt: row.withdrawnAt?.toISOString() ?? null,
  };
}

/** The member's visibility choices; a group with no row is at the default, `leaders`. */
export async function visibilityOf(db: DbOrTx, personId: string): Promise<Visibility> {
  const rows = await db
    .select()
    .from(personVisibility)
    .where(eq(personVisibility.personId, personId));
  const out: Visibility = {
    contact: 'leaders',
    personal: 'leaders',
    work: 'leaders',
    spiritual: 'leaders',
  };
  for (const r of rows) out[r.fieldGroup] = r.level;
  return out;
}

export async function insertConsent(
  db: DbOrTx,
  values: {
    personId: string;
    noticeVersion: string;
    method: ConsentMethod;
    by: string;
    /** When they agreed, if that was before now. */
    grantedAt?: Date;
  },
) {
  await db.insert(personConsent).values({
    personId: values.personId,
    noticeVersion: values.noticeVersion,
    method: values.method,
    grantedAt: values.grantedAt,
    recordedBy: values.by,
    createdBy: values.by,
    updatedBy: values.by,
  });
}

/** Withdraws the consent in force; returns false if there was none. */
export async function withdrawConsent(db: DbOrTx, personId: string, by: string): Promise<boolean> {
  const rows = await db
    .update(personConsent)
    .set({
      withdrawnAt: sql`now()`,
      updatedBy: by,
      updatedAt: sql`now()`,
      version: sql`${personConsent.version} + 1`,
    })
    .where(and(eq(personConsent.personId, personId), isNull(personConsent.withdrawnAt)))
    .returning({ id: personConsent.id });
  return rows.length > 0;
}

export async function upsertVisibility(
  db: DbOrTx,
  personId: string,
  changes: Partial<Record<FieldGroup, VisibilityLevel>>,
  by: string,
) {
  for (const [group, level] of Object.entries(changes) as [FieldGroup, VisibilityLevel][]) {
    await db
      .insert(personVisibility)
      .values({ personId, fieldGroup: group, level, createdBy: by, updatedBy: by })
      .onConflictDoUpdate({
        target: [personVisibility.personId, personVisibility.fieldGroup],
        set: {
          level,
          updatedBy: by,
          updatedAt: sql`now()`,
          version: sql`${personVisibility.version} + 1`,
        },
      });
  }
}

/**
 * People who may lead a unit of this kind (ADR 0026), by name, from any BV: not archived, have
 * signed in, and don't already lead one. The same rules as the hierarchy module's leader check,
 * which decides; this only keeps the picker from offering someone it would refuse.
 */
export async function findLeaderCandidates(
  db: DbOrTx,
  query: { text: string; kind: 'circle' | 'sector' | 'bhakti_vriksha' },
) {
  return db
    .select({
      id: person.id,
      displayName: person.displayName,
      bhaktiVriksha: sql<string | null>`(
        select u.name from ${membership} m join ${orgUnit} u on u.id = m.unit_id
        where m.person_id = ${person.id} and m.end_date is null
          and m.role = 'member' and m.unit_kind = 'bhakti_vriksha'
      )`,
    })
    .from(person)
    .innerJoin(appUser, and(eq(appUser.personId, person.id), eq(appUser.status, 'active')))
    .where(
      and(
        sql`${person.status} <> 'archived'`,
        nameMatches(query.text, person.legalName, person.displayName),
        sql`not exists (
          select 1 from ${membership} m
          where m.person_id = ${person.id} and m.end_date is null
            and m.role = 'leader' and m.unit_kind = ${query.kind}
        )`,
      ),
    )
    .orderBy(asc(person.legalName), asc(person.id))
    .limit(20);
}

/**
 * The name of the person's active BV, as a subquery on `person`. `${person}.id`, not
 * `${person.id}`: in a select from one table Drizzle writes a column without its table, and a
 * bare "id" here would be ambiguous.
 */
const bvName = sql<string | null>`(
  select u.name from ${membership} m join ${orgUnit} u on u.id = m.unit_id
  where m.person_id = ${person}.id and m.end_date is null
    and m.role = 'member' and m.unit_kind = 'bhakti_vriksha'
)`;

/** Everyone with this guardian, archived people left out. The caller leaves out grown-ups. */
export async function wardsOf(db: DbOrTx, guardianId: string) {
  return db
    .select({
      id: person.id,
      displayName: person.displayName,
      bhaktiVriksha: bvName,
      dob: person.dob,
      birthYear: person.birthYear,
    })
    .from(person)
    .where(and(eq(person.guardianPersonId, guardianId), sql`${person.status} <> 'archived'`))
    .orderBy(asc(person.displayName), asc(person.id));
}

/**
 * A child who may be the one being added (ADR 0031): a similar name (as in findDuplicates), born
 * within a year, and in the same BV or already the parent's own.
 */
export async function findSimilarChild(
  db: DbOrTx,
  probe: { name: string; birthYear: number; guardianId: string; unitId: string | undefined },
) {
  const [row] = await db
    .select({ displayName: person.displayName, bhaktiVriksha: bvName })
    .from(person)
    .where(
      and(
        sql`${person.status} <> 'archived'`,
        sql`similarity(${person.legalName}, ${probe.name}) >= 0.5`,
        between(person.birthYear, probe.birthYear - 1, probe.birthYear + 1),
        or(
          eq(person.guardianPersonId, probe.guardianId),
          probe.unitId
            ? sql`exists (select 1 from ${membership} m where m.person_id = ${person.id}
                    and m.end_date is null and m.unit_id = ${probe.unitId})`
            : undefined,
        ),
      ),
    )
    .orderBy(sql`similarity(${person.legalName}, ${probe.name}) desc`)
    .limit(1);
  return row;
}
