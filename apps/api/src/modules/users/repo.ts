import { appUser, person, type DbOrTx } from '@iwapp/db';
import { and, eq, sql } from 'drizzle-orm';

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

/** One login with its member's details. */
export async function getUserById(db: DbOrTx, id: string) {
  const [row] = await db
    .select({
      id: appUser.id,
      personId: appUser.personId,
      displayName: person.displayName,
      email: appUser.email,
      isAdmin: appUser.isAdmin,
      status: appUser.status,
      lastLoginAt: appUser.lastLoginAt,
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
