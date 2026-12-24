import { z } from 'zod';

/** GET /api/v1/audit (admins only, spec §6): newest first, one page at a time. */
export const AuditListQuerySchema = z.object({
  /** Only entries about this record, e.g. one member's history. */
  entityId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Opaque: pass back the previous page's `nextCursor`. */
  cursor: z.string().max(500).optional(),
});
export type AuditListQuery = z.infer<typeof AuditListQuerySchema>;

export const AuditEntrySchema = z.object({
  id: z.uuid(),
  at: z.iso.datetime({ offset: true }),
  /** Who did it; null for the system (seed, migrations). */
  actor: z.object({ userId: z.uuid(), displayName: z.string() }).nullable(),
  action: z.string(),
  entity: z.string(),
  entityId: z.uuid(),
  /** Changed fields with old and new values. Personal data: admins only, never logged. */
  changes: z.record(z.string(), z.object({ old: z.unknown(), new: z.unknown() })).nullable(),
  requestId: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

export const AuditListResponseSchema = z.object({
  items: z.array(AuditEntrySchema),
  nextCursor: z.string().nullable(),
});
export type AuditListResponse = z.infer<typeof AuditListResponseSchema>;
