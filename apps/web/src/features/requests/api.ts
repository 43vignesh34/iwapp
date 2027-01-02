import {
  AccountRequestListResponseSchema,
  ApplicantStateSchema,
  ApproveAccountRequestResponseSchema,
  LeaderNoticeListResponseSchema,
  type ApproveAccountRequestBody,
  type SubmitAccountRequestBody,
} from '@iwapp/shared';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '../../lib/api';

export const requestKeys = {
  applicant: ['applicant'] as const,
  list: ['accountRequests'] as const,
  notices: ['notices'] as const,
};

/** Where the person asking for access stands. Needs the cookie that a refused sign-in sets. */
export const applicantQuery = queryOptions({
  queryKey: requestKeys.applicant,
  queryFn: () => api('/account-request', { schema: ApplicantStateSchema }),
  retry: false,
});

export const submitRequest = (body: SubmitAccountRequestBody) =>
  api('/account-request', { method: 'POST', body });

export const withdrawRequest = () => api('/account-request', { method: 'DELETE' });

/** Requests this user may answer, oldest first. `total` is the number in the menu. */
export const accountRequestsQuery = infiniteQueryOptions({
  queryKey: requestKeys.list,
  initialPageParam: null as string | null,
  queryFn: ({ pageParam }) => {
    const params = new URLSearchParams({ limit: '50' });
    if (pageParam) params.set('cursor', pageParam);
    return api(`/account-requests?${params.toString()}`, {
      schema: AccountRequestListResponseSchema,
    });
  },
  getNextPageParam: (last) => last.nextCursor,
});

export const approveRequest = (id: string, body: ApproveAccountRequestBody) =>
  api(`/account-requests/${id}/approve`, {
    method: 'POST',
    body,
    schema: ApproveAccountRequestResponseSchema,
  });

export const declineRequest = (id: string) =>
  api(`/account-requests/${id}/decline`, { method: 'POST' });

/** What this leader hasn't marked as read yet. */
export const noticesQuery = queryOptions({
  queryKey: requestKeys.notices,
  queryFn: () => api('/notices', { schema: LeaderNoticeListResponseSchema }),
});

export const markNoticeRead = (id: string) => api(`/notices/${id}/read`, { method: 'POST' });
