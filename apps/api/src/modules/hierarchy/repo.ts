import { membership, type DbOrTx } from '@iwapp/db';
import { sql } from 'drizzle-orm';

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
