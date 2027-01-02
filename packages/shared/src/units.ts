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
  /** The unit's active leaders, by name. Always at least one (ADR 0026); empty means bad data. */
  leaderNames: z.array(z.string()),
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
  role: z.enum(['member', 'leader']),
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

/** One unit with what the viewer may do to it. Names only, like the lists (ADR 0015). */
export const UnitDetailSchema = UnitSummarySchema.extend({
  /** Send back as If-Match. Goes up when the unit or its leaders change. */
  version: z.number().int().positive(),
  leaders: z.array(z.object({ personId: z.uuid(), displayName: z.string() })),
  can: z.object({
    /** Rename, move, archive, hand over (admins and the two posts, ADR 0026). */
    manage: z.boolean(),
    /** Add and remove leaders (also leaders, for units in their scope). */
    leaders: z.boolean(),
  }),
});
export type UnitDetail = z.infer<typeof UnitDetailSchema>;

const unitName = z.string().trim().min(1, 'Enter a name').max(100);

/** POST /api/v1/units: a unit is created together with its first leader (journey 1). */
export const CreateUnitBodySchema = z
  .object({
    kind: UnitKindSchema,
    name: unitName,
    /** The circle for a sector, the sector for a BV. Circles have none. */
    parentId: z.uuid().optional(),
    leaderId: z.uuid('Choose a leader'),
  })
  .refine((b) => (b.kind === 'circle') === (b.parentId === undefined), {
    path: ['parentId'],
    message: 'A sector needs a circle and a BV needs a sector; a circle has neither',
  });
export type CreateUnitBody = z.infer<typeof CreateUnitBodySchema>;

/** PATCH /api/v1/units/{id}: rename. */
export const RenameUnitBodySchema = z.object({ name: unitName });
export type RenameUnitBody = z.infer<typeof RenameUnitBodySchema>;

/** POST /api/v1/units/{id}/leaders: one more leader. */
export const AddLeaderBodySchema = z.object({ personId: z.uuid('Choose a member') });
export type AddLeaderBody = z.infer<typeof AddLeaderBodySchema>;

/** POST /api/v1/units/{id}/handover: one leader out, another in, in a single step (journey 7). */
export const HandoverBodySchema = z.object({
  fromPersonId: z.uuid(),
  toPersonId: z.uuid('Choose a member'),
});
export type HandoverBody = z.infer<typeof HandoverBodySchema>;

/**
 * What to do with a sector, or then its circle, that this change would leave empty. Leave it out
 * the first time: if it matters, the API answers 409 SECTOR_WOULD_BE_EMPTY (or CIRCLE_…) and
 * changes nothing, so the app can ask and send the request again with the answer.
 */
const EmptyAnswersSchema = z.object({
  emptySector: z.enum(['keep', 'archive']).optional(),
  emptyCircle: z.enum(['keep', 'archive']).optional(),
});

/** POST /api/v1/units/{id}/move: a BV to another sector. */
export const MoveUnitBodySchema = EmptyAnswersSchema.extend({
  parentId: z.uuid('Choose a sector'),
});
export type MoveUnitBody = z.infer<typeof MoveUnitBodySchema>;

/** POST /api/v1/units/{id}/archive: a sector takes its BVs with it. */
export const ArchiveUnitBodySchema = EmptyAnswersSchema;
export type ArchiveUnitBody = z.infer<typeof ArchiveUnitBodySchema>;

/** Every unit that was archived: the one asked for, and any that went with it. */
export const ArchiveUnitResponseSchema = z.object({
  archived: z.array(z.object({ id: z.uuid(), kind: UnitKindSchema, name: z.string() })),
});
export type ArchiveUnitResponse = z.infer<typeof ArchiveUnitResponseSchema>;
