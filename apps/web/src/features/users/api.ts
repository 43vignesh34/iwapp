import {
  MemberLoginResponseSchema,
  UserDetailSchema,
  type InviteUserBody,
  type UserDetail,
} from '@iwapp/shared';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { memberKeys } from '../members/api';

export const loginKey = (personId: string) => ['logins', personId] as const;

/** A member's login, or null if they have none (ADR 0030). Only for viewers who may see it. */
export const loginQuery = (personId: string) =>
  queryOptions({
    queryKey: loginKey(personId),
    queryFn: async () =>
      (await api(`/members/${personId}/login`, { schema: MemberLoginResponseSchema })).login,
  });

/** Shows the changed login, and refreshes the member lists, which can be filtered by login. */
async function refreshed(queryClient: QueryClient, login: UserDetail) {
  queryClient.setQueryData(loginKey(login.personId), login);
  await queryClient.invalidateQueries({ queryKey: [...memberKeys.all, 'list'] });
  return login;
}

/**
 * Adds a login (POST /users). Nothing is emailed: the adder tells the person to sign in.
 * `idempotencyKey`: the same key for a retry of the same add, so it can't happen twice.
 */
export async function addLogin(
  queryClient: QueryClient,
  body: InviteUserBody,
  idempotencyKey: string,
): Promise<UserDetail> {
  const login = await api('/users', {
    method: 'POST',
    body,
    idempotencyKey,
    schema: UserDetailSchema,
  });
  return refreshed(queryClient, login);
}

/** Switches a login off (signing them out everywhere) or on again (ADR 0018). */
export async function changeLoginStatus(
  queryClient: QueryClient,
  login: Pick<UserDetail, 'id' | 'version'>,
  action: 'disable' | 'enable',
): Promise<UserDetail> {
  const updated = await api(`/users/${login.id}/${action}`, {
    method: 'POST',
    ifMatch: login.version,
    schema: UserDetailSchema,
  });
  return refreshed(queryClient, updated);
}
