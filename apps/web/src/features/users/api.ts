import { UserDetailSchema, UserListResponseSchema } from '@iwapp/shared';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '../../lib/api';

export const userKeys = {
  all: ['users'] as const,
  list: (q: string) => ['users', 'list', q] as const,
  detail: (id: string) => ['users', 'detail', id] as const,
};

/** Logins the API lets this user see (all for admins; their scope for leaders), paged. */
export const usersListQuery = (q: string) =>
  infiniteQueryOptions({
    queryKey: userKeys.list(q),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '30' });
      if (q) params.set('q', q);
      if (pageParam) params.set('cursor', pageParam);
      return api(`/users?${params.toString()}`, { schema: UserListResponseSchema });
    },
    getNextPageParam: (last) => last.nextCursor,
  });

export const userQuery = (id: string) =>
  queryOptions({
    queryKey: userKeys.detail(id),
    queryFn: () => api(`/users/${id}`, { schema: UserDetailSchema }),
    // A 403/404 won't fix itself on retry; show the message straight away.
    retry: false,
  });
