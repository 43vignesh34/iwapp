import { z } from 'zod';

const UnitRef = z.object({ id: z.uuid(), name: z.string() });

/** One of your BV's members left to lead another BV (ADR 0026). Basic details only. */
export const LeaderNoticeSchema = z.object({
  id: z.uuid(),
  person: z.object({ id: z.uuid(), displayName: z.string() }),
  from: UnitRef,
  to: UnitRef,
  createdAt: z.iso.datetime(),
});
export type LeaderNotice = z.infer<typeof LeaderNoticeSchema>;

/** GET /api/v1/notices: your own unread notices. Not paged: promotions are rare. */
export const LeaderNoticeListResponseSchema = z.object({ items: z.array(LeaderNoticeSchema) });
export type LeaderNoticeListResponse = z.infer<typeof LeaderNoticeListResponseSchema>;
