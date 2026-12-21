import {
  UserDetailSchema,
  UserListResponseSchema,
  type InviteUserBody,
  type UserDetail,
} from '@iwapp/shared';
import { infiniteQueryOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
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

/**
 * Adds a login (POST /users). Nothing is emailed: the adder tells the person to sign in.
 * `idempotencyKey`: the same key for a retry of the same add, so it can't happen twice.
 */
export async function addUser(
  queryClient: QueryClient,
  body: InviteUserBody,
  idempotencyKey?: string,
): Promise<UserDetail> {
  const user = await api('/users', {
    method: 'POST',
    body,
    idempotencyKey,
    schema: UserDetailSchema,
  });
  queryClient.setQueryData(userKeys.detail(user.id), user);
  await queryClient.invalidateQueries({ queryKey: [...userKeys.all, 'list'] });
  return user;
}

/** Switches a login off (signing them out everywhere) or on again (ADR 0018). */
export async function changeUserStatus(
  queryClient: QueryClient,
  user: Pick<UserDetail, 'id' | 'version'>,
  action: 'disable' | 'enable',
): Promise<UserDetail> {
  const updated = await api(`/users/${user.id}/${action}`, {
    method: 'POST',
    ifMatch: user.version,
    schema: UserDetailSchema,
  });
  queryClient.setQueryData(userKeys.detail(updated.id), updated);
  await queryClient.invalidateQueries({ queryKey: [...userKeys.all, 'list'] });
  return updated;
}
