import { AuditListResponseSchema } from '@iwapp/shared';
import { infiniteQueryOptions } from '@tanstack/react-query';
import { api } from '../../lib/api';

/** The audit log (admins only), newest first; one record's history when `entityId` is set. */
export const auditQuery = (entityId?: string) =>
  infiniteQueryOptions({
    queryKey: ['audit', entityId ?? 'all'] as const,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '50' });
      if (entityId) params.set('entityId', entityId);
      if (pageParam) params.set('cursor', pageParam);
      return api(`/audit?${params.toString()}`, { schema: AuditListResponseSchema });
    },
    getNextPageParam: (last) => last.nextCursor,
  });
