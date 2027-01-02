import { z } from 'zod';

/**
 * POST /api/v1/children: a parent adds their own child (ADR 0031). The guardian, locality and
 * Bhakti Vriksha come from the parent. `agreed`: the parent's consent, without which nothing is
 * stored.
 */
export const AddChildBodySchema = z.object({
  name: z.string().trim().min(1, 'Required').max(100),
  dob: z.iso.date('Enter their date of birth'),
  agreed: z.literal(true, 'You need to agree before you can add your child'),
  /** Sent after CHILD_MAY_EXIST, when the parent says this is someone else. */
  addAnyway: z.literal(true).optional(),
});
export type AddChildBody = z.infer<typeof AddChildBodySchema>;

export const ChildSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  bhaktiVriksha: z.string().nullable(),
});
export type Child = z.infer<typeof ChildSchema>;

/** GET /api/v1/children: the under-18s you are the guardian of. */
export const ChildListResponseSchema = z.object({ items: z.array(ChildSchema) });
export type ChildListResponse = z.infer<typeof ChildListResponseSchema>;
