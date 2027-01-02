import {
  ChildListResponseSchema,
  DuplicatesResponseSchema,
  MemberDetailSchema,
  MemberListResponseSchema,
  type AddChildBody,
  type ConsentMethod,
  type CreateMemberBody,
  type MemberDetail,
  type MemberLoginFilter,
  type SetVisibilityBody,
  type UpdateMemberBody,
} from '@iwapp/shared';
import { infiniteQueryOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';

/** Server state lives in TanStack Query (spec §7). Query keys name what's cached. */
export const memberKeys = {
  all: ['members'] as const,
  list: (q: string, includeArchived = false, login?: MemberLoginFilter) =>
    ['members', 'list', q, includeArchived, login] as const,
  detail: (id: string) => ['members', 'detail', id] as const,
};

export const membersListQuery = (q: string, includeArchived = false, login?: MemberLoginFilter) =>
  infiniteQueryOptions({
    queryKey: memberKeys.list(q, includeArchived, login),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '30' });
      if (q) params.set('q', q);
      if (includeArchived) params.set('includeArchived', 'true');
      if (login) params.set('login', login);
      if (pageParam) params.set('cursor', pageParam);
      return api(`/members?${params.toString()}`, { schema: MemberListResponseSchema });
    },
    getNextPageParam: (last) => last.nextCursor,
  });

export const memberQuery = (id: string) =>
  queryOptions({
    queryKey: memberKeys.detail(id),
    queryFn: () => api(`/members/${id}`, { schema: MemberDetailSchema }),
  });

export async function updateMember(
  queryClient: QueryClient,
  member: MemberDetail,
  changes: UpdateMemberBody,
): Promise<MemberDetail> {
  const updated = await api(`/members/${member.id}`, {
    method: 'PATCH',
    body: changes,
    ifMatch: member.version, // optimistic locking: "I'm editing version N"
    schema: MemberDetailSchema,
  });
  queryClient.setQueryData(memberKeys.detail(member.id), updated);
  await queryClient.invalidateQueries({ queryKey: [...memberKeys.all, 'list'] });
  return updated;
}

/** Adds a member (ADR 0021). The same key on a retry of the same add, so it happens once. */
export async function createMember(
  queryClient: QueryClient,
  body: CreateMemberBody,
  idempotencyKey: string,
): Promise<MemberDetail> {
  const created = await api('/members', {
    method: 'POST',
    body,
    idempotencyKey,
    schema: MemberDetailSchema,
  });
  queryClient.setQueryData(memberKeys.detail(created.id), created);
  await queryClient.invalidateQueries({ queryKey: [...memberKeys.all, 'list'] });
  return created;
}

/** Your own children under 18 (ADR 0031). */
export const childrenQuery = queryOptions({
  queryKey: [...memberKeys.all, 'children'],
  queryFn: () => api('/children', { schema: ChildListResponseSchema }),
});

/** Adds your child, with you as their guardian (ADR 0031). */
export async function addChild(
  queryClient: QueryClient,
  body: AddChildBody,
  idempotencyKey: string,
): Promise<MemberDetail> {
  const child = await api('/children', {
    method: 'POST',
    body,
    idempotencyKey,
    schema: MemberDetailSchema,
  });
  await queryClient.invalidateQueries({ queryKey: memberKeys.all });
  return child;
}

/** Archives a member, or brings them back (ADR 0021). */
export async function setArchived(
  queryClient: QueryClient,
  member: Pick<MemberDetail, 'id' | 'version'>,
  action: 'archive' | 'unarchive',
): Promise<MemberDetail> {
  const updated = await api(`/members/${member.id}/${action}`, {
    method: 'POST',
    ifMatch: member.version,
    schema: MemberDetailSchema,
  });
  queryClient.setQueryData(memberKeys.detail(member.id), updated);
  await queryClient.invalidateQueries({ queryKey: [...memberKeys.all, 'list'] });
  return updated;
}

/** Likely duplicates of someone about to be added (ADR 0022). Basic details only. */
export function findDuplicates(probe: { legalName: string; phone?: string; email?: string }) {
  const params = new URLSearchParams({ legalName: probe.legalName });
  if (probe.phone) params.set('phone', probe.phone);
  if (probe.email) params.set('email', probe.email);
  return api(`/members/duplicates?${params.toString()}`, { schema: DuplicatesResponseSchema });
}

async function refreshed(queryClient: QueryClient, updated: MemberDetail) {
  queryClient.setQueryData(memberKeys.detail(updated.id), updated);
  await queryClient.invalidateQueries({ queryKey: [...memberKeys.all, 'list'] });
  return updated;
}

/** Records consent to the privacy notice (ADR 0023): `self` online, `paper` for a form. */
export async function recordConsent(queryClient: QueryClient, id: string, method: ConsentMethod) {
  const updated = await api(`/members/${id}/consent`, {
    method: 'POST',
    body: { method },
    schema: MemberDetailSchema,
  });
  return refreshed(queryClient, updated);
}

/** Withdraws consent (journey 6): leaders stop seeing the optional fields. */
export async function withdrawConsent(queryClient: QueryClient, id: string) {
  const updated = await api(`/members/${id}/consent/withdraw`, {
    method: 'POST',
    schema: MemberDetailSchema,
  });
  return refreshed(queryClient, updated);
}

/** Sets who may see each group of the member's details (the member's own choice). */
export async function setVisibility(queryClient: QueryClient, id: string, body: SetVisibilityBody) {
  const updated = await api(`/members/${id}/visibility`, {
    method: 'PUT',
    body,
    schema: MemberDetailSchema,
  });
  return refreshed(queryClient, updated);
}
