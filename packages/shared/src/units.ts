import { z } from 'zod';

export const UnitKindSchema = z.enum(['circle', 'sector', 'bhakti_vriksha']);
export type UnitKind = z.infer<typeof UnitKindSchema>;

/** One unit of the Circle → Sector → Bhakti Vriksha tree, as the Units screen shows it. */
export const UnitSummarySchema = z.object({
  id: z.uuid(),
  kind: UnitKindSchema,
  name: z.string(),
  /** The circle above a sector, or the sector above a BV. Null for circles (the roots). */
  parentId: z.uuid().nullable(),
  parentName: z.string().nullable(),
  /** The unit's active leader. Every unit should have one (ADR 0013); null means bad data. */
  leaderName: z.string().nullable(),
  /** Roll-up: distinct active members of this unit and every unit below it. */
  memberCount: z.number().int().nonnegative(),
});
export type UnitSummary = z.infer<typeof UnitSummarySchema>;

/**
 * GET /api/v1/units: every active unit. Any signed-in user may see the whole tree (ADR 0015).
 * Not paginated: the tree is small (48 units in the seed, A11 allows more, but hundreds at
 * most), and the screen needs all of it to split it by kind.
 */
export const UnitListResponseSchema = z.object({
  items: z.array(UnitSummarySchema),
});
export type UnitListResponse = z.infer<typeof UnitListResponseSchema>;

/**
 * One person in a unit, as ANY signed-in user may see them (ADR 0015): basic details only.
 * Deliberately no legal name, locality, phone, email or anything else from the profile.
 */
export const UnitMemberSchema = z.object({
  personId: z.uuid(),
  displayName: z.string(),
  role: z.enum(['member', 'leader', 'co_leader']),
});
export type UnitMember = z.infer<typeof UnitMemberSchema>;

export const UnitMembersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Opaque: pass back the previous page's `nextCursor`. */
  cursor: z.string().max(500).optional(),
});

/** GET /api/v1/units/{id}/members: the unit itself, plus one page of its active members. */
export const UnitMembersResponseSchema = z.object({
  unit: UnitSummarySchema,
  items: z.array(UnitMemberSchema),
  nextCursor: z.string().nullable(),
});
export type UnitMembersResponse = z.infer<typeof UnitMembersResponseSchema>;
