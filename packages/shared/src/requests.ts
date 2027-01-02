import { z } from 'zod';

const name = z.string().trim().min(1, 'Required').max(100);

/**
 * POST /api/v1/account-request: someone Google has confirmed, but who has no login, asks for one
 * (ADR 0025, 0028). `agreed` must be true: no agreement to the privacy notice, no request.
 */
export const SubmitAccountRequestBodySchema = z.object({
  name,
  locality: name,
  /** The Bhakti Vriksha they attend, if any: its leaders can then answer. */
  unitId: z.uuid().optional(),
  agreed: z.literal(true, 'You need to agree before you can ask for access'),
});
export type SubmitAccountRequestBody = z.infer<typeof SubmitAccountRequestBodySchema>;

/** GET /api/v1/account-request: where the person asking stands. */
export const ApplicantStateSchema = z.object({
  email: z.email(),
  /** `has_login`: approved (or added) in the meantime, so they can just sign in. */
  status: z.enum(['none', 'pending', 'has_login']),
  /** To choose from on the form. Names only. */
  bhaktiVrikshas: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type ApplicantState = z.infer<typeof ApplicantStateSchema>;

/** An open request, as the people who may answer it see it. */
export const AccountRequestSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  locality: z.string(),
  /** The Google account the login would be for. */
  email: z.email(),
  /** The BV they chose. Null if none, or if it has been archived since. */
  bhaktiVriksha: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  requestedAt: z.iso.datetime({ offset: true }),
});
export type AccountRequest = z.infer<typeof AccountRequestSchema>;

export const AccountRequestListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Opaque: pass back the previous page's `nextCursor`. */
  cursor: z.uuid().optional(),
});
export type AccountRequestListQuery = z.infer<typeof AccountRequestListQuerySchema>;

/** GET /api/v1/account-requests: the ones this user may answer, oldest first. */
export const AccountRequestListResponseSchema = z.object({
  items: z.array(AccountRequestSchema),
  nextCursor: z.string().nullable(),
  /** All of them, not only this page: the number beside "Requests" in the menu. */
  total: z.number().int().nonnegative(),
});
export type AccountRequestListResponse = z.infer<typeof AccountRequestListResponseSchema>;

/**
 * POST /api/v1/account-requests/{id}/approve. With `personId`, the login is for that existing
 * member. Without it, a new member is added from the request.
 */
export const ApproveAccountRequestBodySchema = z.object({ personId: z.uuid().optional() });
export type ApproveAccountRequestBody = z.infer<typeof ApproveAccountRequestBodySchema>;

export const ApproveAccountRequestResponseSchema = z.object({
  personId: z.uuid(),
  userId: z.uuid(),
});
export type ApproveAccountRequestResponse = z.infer<typeof ApproveAccountRequestResponseSchema>;
