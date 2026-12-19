import type { UnitKind } from '@iwapp/shared';

/** The leader's title at each level (spec §5, ADR 0013). The database role is just `leader`. */
export const LEADER_TITLE: Record<UnitKind, string> = {
  circle: 'Circle-Servant',
  sector: 'Sector-Servant',
  bhakti_vriksha: 'Servant-Leader',
};

/** "Circle-Servant", or "Co-leader" for a co-leader (the spec gives co-leaders no title). */
export function leadershipTitle(kind: UnitKind, role: 'leader' | 'co_leader'): string {
  return role === 'leader' ? LEADER_TITLE[kind] : 'Co-leader';
}
