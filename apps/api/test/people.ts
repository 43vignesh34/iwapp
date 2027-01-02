import { appUser, membership, orgUnit, person } from '@iwapp/db';
import { and, eq } from 'drizzle-orm';
import type { seededApp } from './app.ts';

type Database = Awaited<ReturnType<typeof seededApp>>['database'];

/** An active unit's id, by name. */
export async function unitIdOf(database: Database, name: string): Promise<string> {
  const [row] = await database.db
    .select({ id: orgUnit.id })
    .from(orgUnit)
    .where(and(eq(orgUnit.name, name), eq(orgUnit.active, true)));
  if (!row) throw new Error(`no active unit ${name}`);
  return row.id;
}

/** A new person, by default one who may lead: they have signed in. `bv` puts them in a BV. */
export async function newPerson(
  database: Database,
  options: { name?: string; login?: 'active' | 'invited' | 'disabled' | 'none'; bv?: string } = {},
): Promise<{ personId: string; userId: string; email: string }> {
  const { name = 'Candidate', login = 'active', bv } = options;
  const [p] = await database.db
    .insert(person)
    .values({ legalName: `Test ${name}`, displayName: name, locality: 'Hoodi' })
    .returning({ id: person.id });
  if (!p) throw new Error('insert failed');
  const email = `p-${p.id}@example.com`;
  let userId = '';
  if (login !== 'none') {
    const [u] = await database.db
      .insert(appUser)
      .values({ personId: p.id, email, status: login })
      .returning({ id: appUser.id });
    userId = u?.id ?? '';
  }
  if (bv) {
    await database.db.insert(membership).values({
      personId: p.id,
      unitId: bv,
      unitKind: 'bhakti_vriksha',
      role: 'member',
    });
  }
  return { personId: p.id, userId, email };
}
