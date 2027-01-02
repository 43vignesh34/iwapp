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

/** One row of the Users list. Never carries the phone number, even when searched by it. */
export const UserSummarySchema = z.object({
  id: z.uuid(),
  personId: z.uuid(),
  displayName: z.string(),
  /** The LOGIN email (app_user.email), not the member's contact email. */
  email: z.email(),
  isAdmin: z.boolean(),
  status: UserStatusSchema,
  lastLoginAt: z.iso.datetime({ offset: true }).nullable(),
});
export type UserSummary = z.infer<typeof UserSummarySchema>;

export const UserDetailSchema = UserSummarySchema.extend({
  createdAt: z.iso.datetime({ offset: true }),
  locality: z.string(),
  /** For If-Match on disable and enable (also sent as the ETag). */
  version: z.number().int(),
});
export type UserDetail = z.infer<typeof UserDetailSchema>;

/** GET /api/v1/members/{id}/login: the member's login, or null if they can't sign in (ADR 0030). */
export const MemberLoginResponseSchema = z.object({ login: UserDetailSchema.nullable() });
export type MemberLoginResponse = z.infer<typeof MemberLoginResponseSchema>;

export const UserListQuerySchema = z.object({
  /** Name or login email (contains, any case), or at least 4 digits of a phone number. */
  q: z.string().trim().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Opaque: pass back the previous page's `nextCursor`. */
  cursor: z.string().max(500).optional(),
});
export type UserListQuery = z.infer<typeof UserListQuerySchema>;

export const UserListResponseSchema = z.object({
  items: z.array(UserSummarySchema),
  nextCursor: z.string().nullable(),
});
export type UserListResponse = z.infer<typeof UserListResponseSchema>;
