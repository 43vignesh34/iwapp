import {
  ArchiveUnitResponseSchema,
  LeaderCandidatesResponseSchema,
  UnitDetailSchema,
  UnitListResponseSchema,
  UnitMembersResponseSchema,
  type ArchiveUnitBody,
  type CreateUnitBody,
  type HandoverBody,
  type MoveUnitBody,
  type UnitDetail,
  type UnitKind,
} from '@iwapp/shared';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '../../lib/api';

export const unitKeys = {
  all: ['units'] as const,
  list: () => ['units', 'list'] as const,
  detail: (id: string) => ['units', 'detail', id] as const,
  candidates: (kind: UnitKind, q: string) => ['units', 'candidates', kind, q] as const,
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

/** One unit with its leaders, its version, and what this user may do to it. */
export const unitQuery = (id: string) =>
  queryOptions({
    queryKey: unitKeys.detail(id),
    queryFn: () => api(`/units/${id}`, { schema: UnitDetailSchema }),
    retry: false,
  });

/** People who may lead a unit of this kind, from any BV. Needs two letters. */
export const leaderCandidatesQuery = (kind: UnitKind, q: string) =>
  queryOptions({
    queryKey: unitKeys.candidates(kind, q),
    queryFn: () => {
      const params = new URLSearchParams({ kind, q });
      return api(`/members/leader-candidates?${params.toString()}`, {
        schema: LeaderCandidatesResponseSchema,
      });
    },
    enabled: q.length >= 2,
  });

/** The unit as this user last saw it: its version goes back as If-Match. */
type Seen = Pick<UnitDetail, 'id' | 'version'>;

export const createUnit = (body: CreateUnitBody, idempotencyKey: string) =>
  api('/units', { method: 'POST', body, idempotencyKey, schema: UnitDetailSchema });

export const renameUnit = (unit: Seen, name: string) =>
  api(`/units/${unit.id}`, {
    method: 'PATCH',
    body: { name },
    ifMatch: unit.version,
    schema: UnitDetailSchema,
  });

const post = (unit: Seen, action: string, body: object) =>
  api(`/units/${unit.id}/${action}`, {
    method: 'POST',
    body,
    ifMatch: unit.version,
    schema: UnitDetailSchema,
  });

export const addLeader = (unit: Seen, personId: string) => post(unit, 'leaders', { personId });
export const handOver = (unit: Seen, body: HandoverBody) => post(unit, 'handover', body);
export const moveUnit = (unit: Seen, body: MoveUnitBody) => post(unit, 'move', body);

export const removeLeader = (unit: Seen, personId: string) =>
  api(`/units/${unit.id}/leaders/${personId}`, {
    method: 'DELETE',
    ifMatch: unit.version,
    schema: UnitDetailSchema,
  });

export const archiveUnit = (unit: Seen, body: ArchiveUnitBody) =>
  api(`/units/${unit.id}/archive`, {
    method: 'POST',
    body,
    ifMatch: unit.version,
    schema: ArchiveUnitResponseSchema,
  });
