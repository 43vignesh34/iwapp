import { appUser, membership, person, type DbOrTx } from '@iwapp/db';
import { and, asc, eq, gt, ilike, inArray, or, sql } from 'drizzle-orm';
import { contactSearchableBy, nameMatches, type Search } from '../members/index.ts';

/*
 * This module READS the person table (names, locality) in joins, but never writes it: the
 * members module owns person writes (ADR 0017 #7).
 */

export async function personExists(db: DbOrTx, personId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: person.id })
    .from(person)
    .where(eq(person.id, personId))
    .limit(1);
  return row !== undefined;
}

export async function insertInvite(
  db: DbOrTx,
  values: { email: string; personId: string; isAdmin: boolean; createdBy: string },
) {
  const [row] = await db
    .insert(appUser)
    .values({ ...values, status: 'invited', updatedBy: values.createdBy })
    .returning({ id: appUser.id });
  if (!row) throw new Error('insert returned no row');
  return row;
}

/** Escapes LIKE wildcards in user input, so "50%" searches for "50%", not "50 then anything". */
function likeContains(input: string): string {
  return `%${input.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

const userColumns = {
  id: appUser.id,
  personId: appUser.personId,
  displayName: person.displayName,
  legalName: person.legalName,
  email: appUser.email,
  isAdmin: appUser.isAdmin,
  status: appUser.status,
  lastLoginAt: appUser.lastLoginAt,
};

export interface UserListFilter {
  /** null = no scope filter (admins). Otherwise only logins of people in one of these units. */
  scopeUnitIds: readonly string[] | null;
  search?: Search;
  limit: number;
  after?: { legalName: string; id: string };
}

/**
 * One page of logins, ordered by (person.legal_name, app_user.id) with a keyset cursor, the same
 * scheme as the member list. The scope filter runs in SQL, so a leader's search (even by phone)
 * can never match a login outside their units.
 */
export async function listUsers(db: DbOrTx, filter: UserListFilter) {
  const { search } = filter;
  const conditions = [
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
    search?.kind === 'phone'
      ? and(
          sql`${person.phoneE164} like ${`%${search.digits}%`}`,
          // Never match a number the member hid from this searcher (ADR 0023).
          contactSearchableBy(filter.scopeUnitIds === null ? 'admin' : 'leader', person.id),
        )
      : undefined,
    search?.kind === 'text'
      ? or(
          ilike(person.legalName, likeContains(search.text)),
          ilike(person.displayName, likeContains(search.text)),
          ilike(appUser.email, likeContains(search.text)),
          // Typo-tolerant names, as on Members (ADR 0022).
          nameMatches(search.text, person.legalName, person.displayName),
        )
      : undefined,
    filter.after
      ? or(
          gt(person.legalName, filter.after.legalName),
          and(eq(person.legalName, filter.after.legalName), gt(appUser.id, filter.after.id)),
        )
      : undefined,
  ];

  return db
    .select(userColumns)
    .from(appUser)
    .innerJoin(person, eq(person.id, appUser.personId))
    .where(and(...conditions))
    .orderBy(asc(person.legalName), asc(appUser.id))
    .limit(filter.limit + 1); // one extra row tells us whether there's a next page
}

/** One login with its member's details, for the detail page. */
export async function getUserById(db: DbOrTx, id: string) {
  const [row] = await db
    .select({
      ...userColumns,
      createdAt: appUser.createdAt,
      locality: person.locality,
      version: appUser.version,
      // Enable needs to know whether they ever signed in. last_login_at, not google_sub: every
      // sign-in sets it, whichever way they signed in.
      hasSignedIn: sql<boolean>`${appUser.lastLoginAt} is not null`,
    })
    .from(appUser)
    .innerJoin(person, eq(person.id, appUser.personId))
    .where(eq(appUser.id, id))
    .limit(1);
  return row;
}

/** The member's login id, if they have one (at most one: app_user.person_id is unique). */
export async function findLoginId(db: DbOrTx, personId: string): Promise<string | undefined> {
  const [row] = await db
    .select({ id: appUser.id })
    .from(appUser)
    .where(eq(appUser.personId, personId))
    .limit(1);
  return row?.id;
}

/**
 * Optimistic locking: change the status only if the row is still at the version the client read.
 * No row back means someone else changed it first (or it's gone).
 */
export async function setStatusIfVersion(
  db: DbOrTx,
  values: {
    id: string;
    expectedVersion: number;
    status: 'invited' | 'active' | 'disabled';
    updatedBy: string;
  },
) {
  const [row] = await db
    .update(appUser)
    .set({
      status: values.status,
      updatedBy: values.updatedBy,
      updatedAt: sql`now()`,
      version: sql`${appUser.version} + 1`,
    })
    .where(and(eq(appUser.id, values.id), eq(appUser.version, values.expectedVersion)))
    .returning({ id: appUser.id });
  return row;
}
