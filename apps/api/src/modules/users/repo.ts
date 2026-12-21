import { appUser, membership, person, type DbOrTx } from '@iwapp/db';
import { and, asc, eq, gt, ilike, inArray, or, sql } from 'drizzle-orm';
import type { Search } from './domain/search.ts';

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
    search?.kind === 'phone' ? sql`${person.phoneE164} like ${`%${search.digits}%`}` : undefined,
    search?.kind === 'text'
      ? or(
          ilike(person.legalName, likeContains(search.text)),
          ilike(person.displayName, likeContains(search.text)),
          ilike(appUser.email, likeContains(search.text)),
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
    .select({ ...userColumns, createdAt: appUser.createdAt, locality: person.locality })
    .from(appUser)
    .innerJoin(person, eq(person.id, appUser.personId))
    .where(eq(appUser.id, id))
    .limit(1);
  return row;
}
