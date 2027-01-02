import { z } from 'zod';

/**
 * A login's lifecycle: added → invited; first Google sign-in → active; disable → disabled;
 * enable → active again (or invited, if they never signed in). ADR 0018.
 */
export const UserStatusSchema = z.enum(['invited', 'active', 'disabled']);

/**
 * POST /api/v1/users: let one member sign in. Any email domain is accepted: a Google account can
 * sit on a non-Gmail address (ADR 0017 #6). `isAdmin: true` needs an admin (`user.grantAdmin`).
 */
export const InviteUserBodySchema = z.object({
  email: z.email().transform((e) => e.toLowerCase()),
  /** The existing person profile this login belongs to (spec §5: each user is one person). */
  personId: z.uuid(),
  isAdmin: z.boolean().default(false),
});
export type InviteUserBody = z.infer<typeof InviteUserBodySchema>;

export const UserDetailSchema = z.object({
  id: z.uuid(),
  personId: z.uuid(),
  displayName: z.string(),
  /** The LOGIN email (app_user.email), not the member's contact email. */
  email: z.email(),
  isAdmin: z.boolean(),
  status: UserStatusSchema,
  lastLoginAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  locality: z.string(),
  /** For If-Match on disable and enable (also sent as the ETag). */
  version: z.number().int(),
});
export type UserDetail = z.infer<typeof UserDetailSchema>;

/** GET /api/v1/members/{id}/login: the member's login, or null if they can't sign in (ADR 0030). */
export const MemberLoginResponseSchema = z.object({ login: UserDetailSchema.nullable() });
export type MemberLoginResponse = z.infer<typeof MemberLoginResponseSchema>;
