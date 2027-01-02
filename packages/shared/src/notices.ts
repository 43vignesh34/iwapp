import { z } from 'zod';

const UnitRef = z.object({ id: z.uuid(), name: z.string() });

/**
 * Something a BV's leaders are told. Basic details only. With `from`: one of your members left to
 * lead another BV (ADR 0026). Without: a parent added their child to your BV (ADR 0031).
 */
export const LeaderNoticeSchema = z.object({
  id: z.uuid(),
  person: z.object({ id: z.uuid(), displayName: z.string() }),
  from: UnitRef.nullable(),
  to: UnitRef,
  /** The parent who added the child. Null for a member who left. */
  guardian: z.object({ id: z.uuid(), displayName: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
});
export type LeaderNotice = z.infer<typeof LeaderNoticeSchema>;

/** GET /api/v1/notices: your own unread notices. Not paged: both kinds are rare. */
export const LeaderNoticeListResponseSchema = z.object({ items: z.array(LeaderNoticeSchema) });
export type LeaderNoticeListResponse = z.infer<typeof LeaderNoticeListResponseSchema>;
