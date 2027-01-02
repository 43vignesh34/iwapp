import type { UnitKind } from '@iwapp/shared';

/** The leader's title at each level (spec §5, ADR 0013). The database role is just `leader`. */
export const LEADER_TITLE: Record<UnitKind, string> = {
  circle: 'Circle-Servant',
  sector: 'Sector-Servant',
  bhakti_vriksha: 'Servant-Leader',
};

export const KIND_LABEL: Record<UnitKind, string> = {
  circle: 'Circle',
  sector: 'Sector',
  bhakti_vriksha: 'Bhakti Vriksha',
};
