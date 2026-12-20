import { UnitListResponseSchema, UnitMembersResponseSchema } from '@iwapp/shared';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '../../lib/api';

export const unitKeys = {
  all: ['units'] as const,
  list: () => ['units', 'list'] as const,
  members: (id: string) => ['units', 'members', id] as const,
};

/** Every unit, in one request. The page splits it by kind. */
export const unitsQuery = queryOptions({
  queryKey: unitKeys.list(),
  queryFn: () => api('/units', { schema: UnitListResponseSchema }),
});

/** One unit plus its members (basic details only), one page at a time. */
export const unitMembersQuery = (id: string) =>
  infiniteQueryOptions({
    queryKey: unitKeys.members(id),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '50' });
      if (pageParam) params.set('cursor', pageParam);
      return api(`/units/${id}/members?${params.toString()}`, {
        schema: UnitMembersResponseSchema,
      });
    },
    getNextPageParam: (last) => last.nextCursor,
  });
