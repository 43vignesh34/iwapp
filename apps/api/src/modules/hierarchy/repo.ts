import { appUser, membership, orgUnit, person, type DbOrTx } from '@iwapp/db';
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';

/**
 * Every unit a person leads (as one of its leaders), plus every unit below those, at any depth.
 * This is a leader's SCOPE (spec §6): the members they may see and manage.
 *
 * A recursive CTE has two parts joined by UNION:
 *   1. the anchor: units where this person is currently a leader;
 *   2. the recursive step: children of any unit already found. Postgres repeats step 2 until it
 *      finds nothing new. UNION (not UNION ALL) drops duplicates, so overlapping leaderships
 *      (say, a circle leader who also leads one of its BVs) can't produce repeats or loops.
 *
 * The Program Director and Supervising Preacher (leadership_post, ADR 0013) sit above the tree,
 * so the anchor also takes every root unit (every circle) when the person holds an active post.
 * The recursive step then fills in the rest, so they get the whole tree.
 */
export async function scopeUnitIds(db: DbOrTx, personId: string): Promise<string[]> {
  const result = await db.execute<{ id: string }>(sql`
    WITH RECURSIVE scope AS (
      SELECT u.id
      FROM org_unit u
      JOIN membership m ON m.unit_id = u.id
      WHERE m.person_id = ${personId}
        AND m.role = 'leader'
        AND m.end_date IS NULL
        AND u.active
      UNION
      SELECT u.id
      FROM org_unit u
      WHERE u.parent_id IS NULL
        AND u.active
        AND EXISTS (
          SELECT 1 FROM leadership_post p
          WHERE p.person_id = ${personId} AND p.end_date IS NULL
        )
      UNION
      SELECT child.id
      FROM org_unit child
      JOIN scope parent ON child.parent_id = parent.id
      WHERE child.active
    )
    SELECT id FROM scope
  `);
  return result.rows.map((r) => r.id);
}

export interface UnitRow {
  id: string;
  kind: 'circle' | 'sector' | 'bhakti_vriksha';
  name: string;
  parentId: string | null;
  parentName: string | null;
  leaderNames: string[];
  memberCount: number;
}

/**
 * Active units, circles first, then sectors, then BVs, each sorted by parent and name.
 * `onlyUnitId` narrows it to one unit (for GET /units/{id}/members); omit it for all units.
 *
 * member_count is a ROLL-UP: a circle counts the members of every BV below it. The recursive
 * CTE `below` pairs each unit with itself and all its descendants (the same idea as
 * scopeUnitIds, run for every unit at once). COUNT(DISTINCT) stops a person who is both a
 * member of a BV and of the sector above it from being counted twice.
 */
export async function listUnits(db: DbOrTx, onlyUnitId?: string): Promise<UnitRow[]> {
  const filter = onlyUnitId === undefined ? sql`true` : sql`u.id = ${onlyUnitId}::uuid`;

  const result = await db.execute<{
    id: string;
    kind: UnitRow['kind'];
    name: string;
    parent_id: string | null;
    parent_name: string | null;
    leader_names: string[];
    member_count: number;
  }>(sql`
    WITH RECURSIVE below AS (
      SELECT id AS root_id, id FROM org_unit WHERE active
      UNION ALL
      SELECT b.root_id, c.id
      FROM org_unit c
      JOIN below b ON c.parent_id = b.id
      WHERE c.active
    ),
    counts AS (
      SELECT b.root_id, COUNT(DISTINCT m.person_id)::int AS member_count
      FROM below b
      JOIN membership m ON m.unit_id = b.id AND m.end_date IS NULL AND m.role = 'member'
      JOIN person mp ON mp.id = m.person_id AND mp.status <> 'archived' -- archived: not counted
      GROUP BY b.root_id
    )
    SELECT u.id, u.kind, u.name, u.parent_id,
           p.name AS parent_name,
           -- A subquery, not a join: a unit with three leaders must still be one row.
           ARRAY(
             SELECT lp.display_name
             FROM membership lm
             JOIN person lp ON lp.id = lm.person_id
             WHERE lm.unit_id = u.id AND lm.role = 'leader' AND lm.end_date IS NULL
             ORDER BY lp.display_name, lp.id
           ) AS leader_names,
           COALESCE(c.member_count, 0) AS member_count
    FROM org_unit u
    LEFT JOIN org_unit p ON p.id = u.parent_id
    LEFT JOIN counts c ON c.root_id = u.id
    WHERE u.active AND ${filter}
    ORDER BY CASE u.kind WHEN 'circle' THEN 0 WHEN 'sector' THEN 1 ELSE 2 END,
             p.name NULLS FIRST, u.name
  `);
  return result.rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    name: r.name,
    parentId: r.parent_id,
    parentName: r.parent_name,
    leaderNames: r.leader_names,
    memberCount: r.member_count,
  }));
}

export interface UnitMemberRow {
  personId: string;
  displayName: string;
  role: 'member' | 'leader';
}

/**
 * One page of a unit's active members (direct members only), leaders first, then
 * members, each by display name. Keyset pagination on
 * (role rank, display_name, person_id), same idea as the member list (ADR 0012).
 *
 * SELECTS ONLY BASIC DETAILS: this backs a screen every signed-in user can open (ADR 0015).
 * Never add a contact or personal column here; it would be visible to the whole congregation.
 */
export async function listUnitMembers(
  db: DbOrTx,
  unitId: string,
  limit: number,
  after?: { rank: number; displayName: string; personId: string },
): Promise<(UnitMemberRow & { rank: number })[]> {
  const afterClause = after
    ? sql`AND (rank, display_name, person_id) > (${after.rank}, ${after.displayName}, ${after.personId}::uuid)`
    : sql``;
  const result = await db.execute<{
    person_id: string;
    display_name: string;
    role: UnitMemberRow['role'];
    rank: number;
  }>(sql`
    SELECT * FROM (
      -- DISTINCT ON keeps one row per person: their highest role (a BV leader is usually also
      -- a 'member' of the same BV, and would otherwise appear twice).
      SELECT DISTINCT ON (p.id)
             p.id AS person_id, p.display_name, m.role,
             CASE m.role WHEN 'leader' THEN 0 ELSE 1 END AS rank
      FROM membership m
      JOIN person p ON p.id = m.person_id
      WHERE m.unit_id = ${unitId}::uuid
        AND m.end_date IS NULL
        AND m.role IN ('member', 'leader')
        AND p.status <> 'archived' -- archived people leave every list (ADR 0021)
      ORDER BY p.id, rank
    ) AS rows
    WHERE true ${afterClause}
    ORDER BY rank, display_name, person_id
    LIMIT ${limit + 1}
  `);
  return result.rows.map((r) => ({
    personId: r.person_id,
    displayName: r.display_name,
    role: r.role,
    rank: r.rank,
  }));
}

/** The units a person is an active member of (any role). Used to decide if they're in a scope. */
export async function activeUnitIdsOf(db: DbOrTx, personId: string): Promise<string[]> {
  const result = await db.execute<{ unit_id: string }>(sql`
    SELECT unit_id FROM membership WHERE person_id = ${personId} AND end_date IS NULL
  `);
  return result.rows.map((r) => r.unit_id);
}

/** One unit's kind and whether it is active, or undefined. */
export async function findUnit(db: DbOrTx, unitId: string) {
  const result = await db.execute<{
    id: string;
    kind: 'circle' | 'sector' | 'bhakti_vriksha';
    active: boolean;
  }>(sql`SELECT id, kind, active FROM org_unit WHERE id = ${unitId}::uuid`);
  return result.rows[0];
}

/**
 * Adds a person to a unit as a plain member (B2: a new member joins a Bhakti Vriksha). The
 * hierarchy module owns membership writes; other modules call this through index.ts.
 */
export async function addUnitMember(
  db: DbOrTx,
  values: {
    personId: string;
    unitId: string;
    unitKind: 'circle' | 'sector' | 'bhakti_vriksha';
    by: string;
  },
) {
  await db.insert(membership).values({
    personId: values.personId,
    unitId: values.unitId,
    unitKind: values.unitKind,
    role: 'member',
    createdBy: values.by,
    updatedBy: values.by,
  });
}

/** Does this person lead any unit, or hold a leadership post, right now? */
export async function leadsAnything(db: DbOrTx, personId: string): Promise<boolean> {
  const result = await db.execute<{ leads: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1 FROM membership
      WHERE person_id = ${personId}::uuid AND end_date IS NULL AND role = 'leader'
    ) OR EXISTS (
      SELECT 1 FROM leadership_post WHERE person_id = ${personId}::uuid AND end_date IS NULL
    ) AS leads
  `);
  return result.rows[0]?.leads === true;
}

/** Does this person hold a leadership post (Program Director, Supervising Preacher) right now? */
export async function holdsPost(db: DbOrTx, personId: string): Promise<boolean> {
  const result = await db.execute<{ holds: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1 FROM leadership_post WHERE person_id = ${personId}::uuid AND end_date IS NULL
    ) AS holds
  `);
  return result.rows[0]?.holds === true;
}

/**
 * Makes changes to the hierarchy run one at a time, until the end of this transaction. Most of
 * them touch several rows that depend on each other ("is this sector now empty?", "is this the
 * only leader?"), and two at once could each act on what the other is about to change. They are
 * rare, so waiting a few milliseconds costs nothing. Call it first, before reading anything.
 */
export async function lockHierarchy(tx: DbOrTx): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('iwapp.hierarchy'))`);
}

export type UnitRecord = NonNullable<Awaited<ReturnType<typeof findActiveUnit>>>;

/** The unit's own row, if it is active. */
export async function findActiveUnit(db: DbOrTx, unitId: string) {
  const [row] = await db
    .select({
      id: orgUnit.id,
      kind: orgUnit.kind,
      name: orgUnit.name,
      parentId: orgUnit.parentId,
      version: orgUnit.version,
    })
    .from(orgUnit)
    .where(and(eq(orgUnit.id, unitId), eq(orgUnit.active, true)))
    .limit(1);
  return row;
}

/** A unit's leaders, by name. Basic details only, like listUnitMembers. */
export async function leadersOf(db: DbOrTx, unitId: string) {
  return db
    .select({ personId: person.id, displayName: person.displayName })
    .from(membership)
    .innerJoin(person, eq(person.id, membership.personId))
    .where(activeIn(unitId, 'leader'))
    .orderBy(asc(person.displayName), asc(person.id));
}

const activeIn = (unitId: string, role: 'leader' | 'member') =>
  and(eq(membership.unitId, unitId), eq(membership.role, role), isNull(membership.endDate));

export async function insertUnit(
  tx: DbOrTx,
  values: {
    kind: UnitRow['kind'];
    name: string;
    parent: { id: string; kind: UnitRow['kind'] } | undefined;
    by: string;
  },
) {
  const [row] = await tx
    .insert(orgUnit)
    .values({
      kind: values.kind,
      name: values.name,
      parentId: values.parent?.id,
      parentKind: values.parent?.kind,
      createdBy: values.by,
      updatedBy: values.by,
    })
    .returning({ id: orgUnit.id });
  if (!row) throw new Error('insert returned no row');
  return row;
}

/** Optimistic locking: changes the unit only if it's still at the version the client read. */
export async function updateUnitIfVersion(
  tx: DbOrTx,
  unitId: string,
  expectedVersion: number,
  changes: Partial<Pick<typeof orgUnit.$inferInsert, 'name' | 'parentId' | 'active'>>,
  by: string,
): Promise<boolean> {
  const rows = await tx
    .update(orgUnit)
    .set({
      ...changes,
      updatedBy: by,
      updatedAt: sql`now()`,
      version: sql`${orgUnit.version} + 1`,
    })
    .where(
      and(eq(orgUnit.id, unitId), eq(orgUnit.version, expectedVersion), eq(orgUnit.active, true)),
    )
    .returning({ id: orgUnit.id });
  return rows.length > 0;
}

/**
 * What decides whether someone may lead a unit of this kind (ADR 0026): their profile, their
 * login, and whether they already lead one. Reads app_user, which the users module owns: reads
 * across modules are fine, writes are not (ADR 0017 #7).
 */
export async function leaderCheck(db: DbOrTx, personId: string, kind: UnitRow['kind']) {
  const [row] = await db
    .select({
      archived: sql<boolean>`${person.status} = 'archived'`,
      login: appUser.status,
      leads: sql<string | null>`(
        SELECT u.name FROM membership m JOIN org_unit u ON u.id = m.unit_id
        WHERE m.person_id = ${person.id} AND m.unit_kind = ${kind}
          AND m.role = 'leader' AND m.end_date IS NULL
      )`,
    })
    .from(person)
    .leftJoin(appUser, eq(appUser.personId, person.id))
    .where(eq(person.id, personId))
    .limit(1);
  return row;
}

/** Ends the person's membership of any BV other than this one. Returns the BV they left. */
export async function leaveOtherBv(
  tx: DbOrTx,
  values: { personId: string; stayIn: string; by: string },
): Promise<string | undefined> {
  const [left] = await tx
    .update(membership)
    .set(ended(values.by, 'Became a leader of another BV'))
    .where(
      and(
        eq(membership.personId, values.personId),
        eq(membership.unitKind, 'bhakti_vriksha'),
        eq(membership.role, 'member'),
        isNull(membership.endDate),
        ne(membership.unitId, values.stayIn),
      ),
    )
    .returning({ unitId: membership.unitId });
  return left?.unitId;
}

const ended = (by: string, reason: string) => ({
  // A membership can't end before it starts, even if its start date is still to come.
  endDate: sql`greatest(current_date, ${membership.startDate})`,
  endReason: reason,
  updatedBy: by,
  updatedAt: sql`now()`,
  version: sql`${membership.version} + 1`,
});

export async function isMemberOf(db: DbOrTx, personId: string, unitId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: membership.id })
    .from(membership)
    .where(and(activeIn(unitId, 'member'), eq(membership.personId, personId)))
    .limit(1);
  return row !== undefined;
}

export async function addLeader(
  tx: DbOrTx,
  values: { personId: string; unitId: string; unitKind: UnitRow['kind']; by: string },
) {
  await tx.insert(membership).values({
    personId: values.personId,
    unitId: values.unitId,
    unitKind: values.unitKind,
    role: 'leader',
    createdBy: values.by,
    updatedBy: values.by,
  });
}

/** Ends someone's leadership of a unit. They stay its member. False if they weren't a leader. */
export async function endLeader(
  tx: DbOrTx,
  values: { personId: string; unitId: string; reason: string; by: string },
): Promise<boolean> {
  const rows = await tx
    .update(membership)
    .set(ended(values.by, values.reason))
    .where(and(activeIn(values.unitId, 'leader'), eq(membership.personId, values.personId)))
    .returning({ id: membership.id });
  return rows.length > 0;
}

/** The units a person leads right now. */
export async function unitsLedBy(db: DbOrTx, personId: string) {
  return db
    .select({ id: orgUnit.id, name: orgUnit.name, version: orgUnit.version })
    .from(membership)
    .innerJoin(orgUnit, eq(orgUnit.id, membership.unitId))
    .where(
      and(
        eq(membership.personId, personId),
        eq(membership.role, 'leader'),
        isNull(membership.endDate),
      ),
    );
}

/** The active units directly under this one. */
export async function activeChildren(db: DbOrTx, unitId: string) {
  return db
    .select({
      id: orgUnit.id,
      kind: orgUnit.kind,
      name: orgUnit.name,
      parentId: orgUnit.parentId,
      version: orgUnit.version,
    })
    .from(orgUnit)
    .where(and(eq(orgUnit.parentId, unitId), eq(orgUnit.active, true)))
    .orderBy(asc(orgUnit.name));
}

/** Ends every active membership of a unit, leaders included. Returns how many people were in it. */
export async function endAllMemberships(tx: DbOrTx, unitId: string, by: string): Promise<number> {
  const rows = await tx
    .update(membership)
    .set(ended(by, 'Unit archived'))
    .where(and(eq(membership.unitId, unitId), isNull(membership.endDate)))
    .returning({ personId: membership.personId });
  return new Set(rows.map((r) => r.personId)).size;
}
