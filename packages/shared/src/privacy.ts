import { z } from 'zod';

/** The privacy notice version a new consent agrees to (spec §6). Bump when the notice changes. */
export const PRIVACY_NOTICE_VERSION = '2026-12-v1';

export const FieldGroupSchema = z.enum(['contact', 'personal', 'work', 'spiritual']);
export type FieldGroup = z.infer<typeof FieldGroupSchema>;
export const FIELD_GROUPS = FieldGroupSchema.options;

/** Who besides the member may see a group: leaders and admins, admins only, or no one. */
export const VisibilityLevelSchema = z.enum(['leaders', 'admins', 'private']);
export type VisibilityLevel = z.infer<typeof VisibilityLevelSchema>;

/**
 * Which group each optional profile field belongs to (spec §5, ADR 0023). Fields not listed
 * (names, locality, status, units) are basic: visible to anyone who can open the profile.
 */
export const GROUP_OF_FIELD = {
  email: 'contact',
  phoneE164: 'contact',
  whatsappE164: 'contact',
  gender: 'personal',
  dob: 'personal',
  birthYear: 'personal',
  hometown: 'personal',
  workplace: 'work',
  initiatedName: 'spiritual',
  kcSinceYear: 'spiritual',
} as const satisfies Record<string, FieldGroup>;

/** The same, keyed by the PATCH body's field names (phone, whatsapp rather than …E164). */
export const GROUP_OF_INPUT = {
  ...GROUP_OF_FIELD,
  phone: 'contact',
  whatsapp: 'contact',
} as const satisfies Record<string, FieldGroup>;

/** How it was given: online by the member or a child's guardian, on paper, or told to a leader. */
export const ConsentMethodSchema = z.enum(['self', 'paper', 'leader', 'guardian']);
export type ConsentMethod = z.infer<typeof ConsentMethodSchema>;

/** A member's consent as the profile shows it. */
export const ConsentStateSchema = z.object({
  /** none: never recorded (shown, flagged); given; withdrawn: optional fields hidden from leaders. */
  status: z.enum(['none', 'given', 'withdrawn']),
  noticeVersion: z.string().nullable(),
  method: ConsentMethodSchema.nullable(),
  grantedAt: z.iso.datetime({ offset: true }).nullable(),
  withdrawnAt: z.iso.datetime({ offset: true }).nullable(),
});
export type ConsentState = z.infer<typeof ConsentStateSchema>;

/**
 * POST /members/{id}/consent. The member records their own (`self`); a leader in scope or an admin
 * records one given on paper or in person (`paper`, `leader`). A child's guardian gives theirs
 * online (`guardian`, ADR 0031).
 */
export const RecordConsentBodySchema = z.object({ method: ConsentMethodSchema });

/** PUT /members/{id}/visibility: the member (or an admin) sets who sees each group. */
export const SetVisibilityBodySchema = z
  .object({
    contact: VisibilityLevelSchema,
    personal: VisibilityLevelSchema,
    work: VisibilityLevelSchema,
    spiritual: VisibilityLevelSchema,
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to change' });
export type SetVisibilityBody = z.infer<typeof SetVisibilityBodySchema>;

export const VisibilitySchema = z.object({
  contact: VisibilityLevelSchema,
  personal: VisibilityLevelSchema,
  work: VisibilityLevelSchema,
  spiritual: VisibilityLevelSchema,
});
export type Visibility = z.infer<typeof VisibilitySchema>;
