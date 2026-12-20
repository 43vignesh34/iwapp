import { Alert, Anchor, Button, Loader, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useMe } from '../auth/api';
import { membersListQuery, memberQuery } from './api';
import { MemberProfile } from './MemberProfile';
import { UnitCell } from './UnitCell';

function LoadError({ error }: { error: Error }) {
  return (
    <Alert color="red" role="alert" title="Could not load">
      {error.message}
    </Alert>
  );
}

/** The member list, scoped by the API to what this user may see. */
export function MembersPage() {
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 300);
  const list = useInfiniteQuery(membersListQuery(q));
  const members = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Stack maw={860}>
      <Title order={2}>Members</Title>
      <TextInput
        label="Search by name"
        placeholder="e.g. Radhika"
        value={search}
        onChange={(e) => {
          setSearch(e.currentTarget.value);
        }}
      />
      {list.isPending && <Loader aria-label="Loading members" />}
      {list.error && <LoadError error={list.error} />}
      {list.isSuccess && members.length === 0 && <Text c="dimmed">No members found.</Text>}
      {members.length > 0 && (
        // Scrolls sideways inside its own box at 360 px, so the page itself never does.
        <Table.ScrollContainer minWidth={420}>
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th scope="col">Name</Table.Th>
                <Table.Th scope="col">Locality</Table.Th>
                {/* Their one active BV (Q3, ADR 0015), or the unit they lead. */}
                <Table.Th scope="col">Unit</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {members.map((m) => (
                <Table.Tr key={m.id}>
                  <Table.Th scope="row" fw="normal">
                    <Anchor
                      fw={500}
                      // renderRoot, not component={Link}: keeps the router's typed params.
                      renderRoot={(props) => (
                        <Link to="/members/$id" params={{ id: m.id }} {...props} />
                      )}
                    >
                      {m.displayName}
                    </Anchor>
                    <Text size="sm" c="dimmed">
                      {m.legalName}
                    </Text>
                  </Table.Th>
                  <Table.Td>{m.locality}</Table.Td>
                  <Table.Td>
                    <UnitCell member={m} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {list.hasNextPage && (
        <Button
          variant="light"
          loading={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          Load more
        </Button>
      )}
    </Stack>
  );
}

function MemberById({ id }: { id: string }) {
  const { data: me } = useMe();
  const member = useQuery(memberQuery(id));
  if (member.isPending) return <Loader aria-label="Loading profile" />;
  if (member.error) return <LoadError error={member.error} />;
  // Members edit themselves, admins anyone, leaders anyone in their scope (ADR 0015). A leader
  // can only OPEN profiles in their scope (the API 403s the rest), so a leader who got this far
  // may edit. The API checks every save on its own anyway.
  const canEdit =
    me?.person.id === id ||
    me?.user.isAdmin === true ||
    me?.capabilities.includes('members.view') === true;
  return <MemberProfile member={member.data} canEdit={canEdit} />;
}

export function MemberPage({ id }: { id: string }) {
  return <MemberById id={id} />;
}

export function ProfilePage() {
  const { data: me } = useMe();
  return me ? <MemberById id={me.person.id} /> : null;
}

export function UsersPage() {
  return (
    <Stack maw={560}>
      <Title order={2}>Users</Title>
      <Text c="dimmed">
        Inviting and managing users arrives in M1. The API endpoint exists already.
      </Text>
    </Stack>
  );
}
