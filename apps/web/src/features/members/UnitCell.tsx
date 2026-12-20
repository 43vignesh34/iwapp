import type { MemberSummary } from '@iwapp/shared';
import { Text } from '@mantine/core';
import { leadershipTitle } from '../units/titles';

/**
 * The member list's Unit column. First line: their Bhakti Vriksha, or, for someone in no BV
 * (a Circle- or Sector-Servant, say), the unit they lead. Second line: their leadership title,
 * if they lead anything.
 *
 *   Dwarka Bhakti Vriksha            Circle 1             No unit
 *   Servant-Leader                   Circle-Servant
 */
export function UnitCell({ member }: { member: Pick<MemberSummary, 'bhaktiVriksha' | 'leads'> }) {
  const { bhaktiVriksha, leads } = member;
  if (!bhaktiVriksha && !leads) return <Text c="dimmed">No unit</Text>;
  const ledElsewhere = leads && leads.name !== bhaktiVriksha;
  return (
    <>
      <Text>{bhaktiVriksha ?? leads?.name}</Text>
      {leads && (
        <Text size="sm" c="dimmed">
          {leadershipTitle(leads.kind, leads.role)}
          {bhaktiVriksha && ledElsewhere ? `, ${leads.name}` : ''}
        </Text>
      )}
    </>
  );
}
