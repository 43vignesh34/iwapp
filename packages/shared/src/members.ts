import { z } from 'zod';
import { ConsentStateSchema, FieldGroupSchema, VisibilitySchema } from './privacy.ts';
import { UnitKindSchema } from './units.ts';

export const PersonStatusSchema = z.enum(['active', 'inactive', 'moved', 'deceased', 'archived']);
export const GenderSchema = z.enum(['male', 'female']);

/**
 * What the viewer may change on this profile (ADR 0020 #3), worked out by the API's policy:
 * `all` (a leader in scope, or an admin), `own` (the member: contact and personal fields only),
 * or `none`.
 */
export const MemberEditableSchema = z.enum(['all', 'own', 'none']);

/** Fields a member may change on their own profile (spec §6: own contact and personal fields). */
export const OWN_EDITABLE_FIELDS = [
  'displayName',
  'locality',
  'email',
  'phone',
  'whatsapp',
  'gender',
  'dob',
  'birthYear',
  'hometown',
] as const;
/** Fields only a leader in scope or an admin may change (all profile fields, ADR 0015). */
export const LEADER_ONLY_FIELDS = [
  'legalName',
  'initiatedName',
  'workplace',
  'kcSinceYear',
  'notes',
  'guardianPersonId',
] as const;

const year = z.number().int().min(1900).max(2100);
/** YYYY-MM-DD, a real calendar date. */
const isoDate = z.iso.date();

/** One row of the member list. No contact details: lists show only what's needed to find
 *  someone (data minimisation, spec §6). Contact details are on the profile, per permission. */
export const MemberSummarySchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  legalName: z.string(),
  locality: z.string(),
  status: PersonStatusSchema,
  /** The person's current Bhakti Vriksha, if any. */
  bhaktiVriksha: z.string().nullable(),
  /** The highest unit they currently lead (circle > sector > BV), if any. Lets the list show a Circle-Servant who belongs to no BV. */
  leads: z
    .object({
      name: z.string(),
      kind: UnitKindSchema,
    })
    .nullable(),
});
export type MemberSummary = z.infer<typeof MemberSummarySchema>;

/** Members by their login (ADR 0030): none, its status, or the logins that are admins. */
export const MemberLoginFilterSchema = z.enum(['none', 'invited', 'active', 'disabled', 'admin']);
export type MemberLoginFilter = z.infer<typeof MemberLoginFilterSchema>;

export const MemberListQuerySchema = z.object({
  /** Name (typo-tolerant, ADR 0022), contact or login email, or 4+ digits of a phone number. */
  q: z.string().trim().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Opaque: pass back the previous page's `nextCursor`. */
  cursor: z.string().max(500).optional(),
  /** Archived members are left out unless this is `true` (ADR 0021). */
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  login: MemberLoginFilterSchema.optional(),
});

export const MemberListResponseSchema = z.object({
  items: z.array(MemberSummarySchema),
  nextCursor: z.string().nullable(),
});
export type MemberListResponse = z.infer<typeof MemberListResponseSchema>;

export const MemberUnitSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: z.enum(['sector', 'circle', 'bhakti_vriksha']),
  role: z.enum(['member', 'leader']),
});

export const MemberDetailSchema = z.object({
  id: z.uuid(),
  legalName: z.string(),
  displayName: z.string(),
  locality: z.string(),
  email: z.email().nullable(),
  phoneE164: z.string().nullable(),
  whatsappE164: z.string().nullable(),
  initiatedName: z.string().nullable(),
  gender: GenderSchema.nullable(),
  dob: isoDate.nullable(),
  birthYear: year.nullable(),
  hometown: z.string().nullable(),
  workplace: z.string().nullable(),
  kcSinceYear: year.nullable(),
  /** Leaders' notes. The member can read their own (DPDP right of access), not change them. */
  notes: z.string().nullable(),
  status: PersonStatusSchema,
  units: z.array(MemberUnitSchema),
  editable: MemberEditableSchema,
  consent: ConsentStateSchema,
  /** Who the member lets see each group (ADR 0023). */
  visibility: VisibilitySchema,
  /**
   * Groups masked for THIS viewer (their fields are null), and whether notes are. Lets the screen
   * say "hidden by the member" instead of showing an empty field.
   */
  hidden: z.array(z.union([FieldGroupSchema, z.literal('notes')])),
  /** Under 18, or possibly (only a birth year known). Contact details are then admin-only. */
  isMinor: z.boolean(),
  guardian: z.object({ id: z.uuid(), displayName: z.string() }).nullable(),
  /** Optimistic-locking version. Also sent as the ETag header; send it back in If-Match. */
  version: z.number().int(),
});
export type MemberDetail = z.infer<typeof MemberDetailSchema>;

/**
 * PATCH /api/v1/members/{id}. A member may change OWN_EDITABLE_FIELDS on their own profile; a
 * leader in scope or an admin may change every field (spec §6, ADR 0015, ADR 0020).
 * Send only what changed. `null` clears an optional field. Phone numbers may be typed any
 * common Indian way ("98765 43210", "+91 98765-43210"); the API normalises them to E.164.
 * Setting `dob` also sets `birthYear` to its year.
 */
const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable();

/** Every profile field as the API accepts it. The create and update bodies are built from it. */
const MemberFieldsSchema = z.object({
  legalName: z.string().trim().min(1).max(100),
  displayName: z.string().trim().min(1).max(100),
  locality: z.string().trim().min(1).max(100),
  email: z
    .email()
    .transform((e) => e.toLowerCase())
    .nullable(),
  phone: z.string().trim().min(7).max(25).nullable(),
  whatsapp: z.string().trim().min(7).max(25).nullable(),
  initiatedName: optionalText(100),
  gender: GenderSchema.nullable(),
  dob: isoDate.nullable(),
  birthYear: year.nullable(),
  hometown: optionalText(100),
  workplace: optionalText(100),
  kcSinceYear: year.nullable(),
  notes: optionalText(2000),
  /** A minor's guardian: another member (spec §6 Minors, ADR 0024). */
  guardianPersonId: z.uuid().nullable(),
});

export const UpdateMemberBodySchema = MemberFieldsSchema.partial().refine(
  (body) => Object.keys(body).length > 0,
  { message: 'Nothing to update' },
);
export type UpdateMemberBody = z.infer<typeof UpdateMemberBodySchema>;

/**
 * POST /api/v1/members: add a person (spec §6 "Create a member"; ADR 0021). Name and locality are
 * required; everything else is optional, as in UpdateMemberBody. `unitId` is the Bhakti Vriksha
 * they join. A leader who leads exactly one BV may leave it out: the new member joins that BV.
 */
export const CreateMemberBodySchema = MemberFieldsSchema.partial()
  .required({ legalName: true, displayName: true, locality: true })
  .extend({ unitId: z.uuid().optional() });
export type CreateMemberBody = z.infer<typeof CreateMemberBodySchema>;

/**
 * GET /api/v1/members/duplicates: likely duplicates before adding someone (spec §3, journey 4;
 * ADR 0022). Send at least one of the three.
 */
export const DuplicateQuerySchema = z
  .object({
    legalName: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().min(7).max(25).optional(),
    email: z
      .email()
      .transform((e) => e.toLowerCase())
      .optional(),
  })
  .refine((q) => q.legalName ?? q.phone ?? q.email, { message: 'Send a name, phone or email' });
export type DuplicateQuery = z.infer<typeof DuplicateQuerySchema>;

/** One likely duplicate: basic details only (like the unit lists, ADR 0015), plus why it matched. */
export const DuplicateCandidateSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  bhaktiVriksha: z.string().nullable(),
  reason: z.enum(['phone', 'email', 'name']),
  archived: z.boolean(),
  /** Whether the asker may open this person's profile (in their scope, or they're an admin). */
  canOpen: z.boolean(),
});
export const DuplicatesResponseSchema = z.object({ items: z.array(DuplicateCandidateSchema) });
export type DuplicatesResponse = z.infer<typeof DuplicatesResponseSchema>;

/** GET /api/v1/members/leader-candidates: who may be made a leader of this kind of unit. */
export const LeaderCandidatesQuerySchema = z.object({
  kind: UnitKindSchema,
  q: z.string().trim().min(2).max(100),
});
export type LeaderCandidatesQuery = z.infer<typeof LeaderCandidatesQuerySchema>;

/** Basic details only, from any BV: leaders may choose anyone (ADR 0026). */
export const LeaderCandidatesResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      displayName: z.string(),
      bhaktiVriksha: z.string().nullable(),
    }),
  ),
});
export type LeaderCandidatesResponse = z.infer<typeof LeaderCandidatesResponseSchema>;
