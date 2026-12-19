import type { UnitKind, UnitMember } from '@iwapp/shared';
import { Alert, Anchor, Button, Loader, Stack, Table, Text, Title } from '@mantine/core';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { unitMembersQuery } from './api';
import { LEADER_TITLE } from './titles';

const KIND_LABEL: Record<UnitKind, string> = {
  circle: 'Circle',
  sector: 'Sector',
  bhakti_vriksha: 'Bhakti Vriksha',
};

function roleLabel(kind: UnitKind, role: UnitMember['role']): string {
  if (role === 'leader') return LEADER_TITLE[kind];
  return role === 'co_leader' ? 'Co-leader' : 'Member';
}

/**
 * One unit and its members, open to everyone signed in (ADR 0015). The API sends basic details
 * only (name and role), so there is nothing to hide here. Names are NOT links: a full profile
 * is still scoped, and most viewers would get a 403.
 */
export function UnitMembersPage({ id }: { id: string }) {
  const query = useInfiniteQuery(unitMembersQuery(id));
  const unit = query.data?.pages[0]?.unit;
  const members = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Stack maw={720}>
      <Anchor
        size="sm"
        renderRoot={(props) => <Link to="/units" {...props} />}
        style={{ alignSelf: 'flex-start' }}
      >
        ← All units
      </Anchor>
      {query.isPending && <Loader aria-label="Loading unit" />}
      {query.error && (
        <Alert color="red" role="alert" title="Could not load">
          {query.error.message}
        </Alert>
      )}
      {unit && (
        <>
          <div>
            <Title order={2}>{unit.name}</Title>
            <Text c="dimmed">
              {KIND_LABEL[unit.kind]}
              {unit.parentName ? ` in ${unit.parentName}` : ''} · {unit.memberCount} members
            </Text>
          </div>
          {members.length === 0 ? (
            <Text c="dimmed">No one is in this unit directly.</Text>
          ) : (
            <Table striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th scope="col">Name</Table.Th>
                  <Table.Th scope="col">Role</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {members.map((m) => (
                  <Table.Tr key={m.personId}>
                    <Table.Th scope="row" fw={500}>
                      {m.displayName}
                    </Table.Th>
                    <Table.Td>{roleLabel(unit.kind, m.role)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          {query.hasNextPage && (
            <Button
              variant="light"
              loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              Load more
            </Button>
          )}
        </>
      )}
    </Stack>
  );
}
