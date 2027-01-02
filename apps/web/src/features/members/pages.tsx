import { MemberLoginFilterSchema, type MemberLoginFilter } from '@iwapp/shared';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  NativeSelect,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useMe } from '../auth/api';
import { membersListQuery, memberQuery } from './api';
import { MemberProfile, type EditState } from './MemberProfile';
import { UnitCell } from './UnitCell';

function LoadError({ error }: { error: Error }) {
  return (
    <Alert color="red" role="alert" title="Could not load">
      {error.message}
    </Alert>
  );
}

const LOGIN_FILTERS: { value: MemberLoginFilter | ''; label: string }[] = [
  { value: '', label: 'Everyone' },
  { value: 'none', label: 'No login' },
  { value: 'invited', label: 'Invited, not signed in yet' },
  { value: 'active', label: 'Active' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'admin', label: 'Admins' },
];

/** What the list is narrowed to. Kept in the URL, so Back from a profile returns to it. */
export interface MembersSearch {
  q?: string;
  login?: MemberLoginFilter;
}

/** The member list, scoped by the API to what this user may see. */
export function MembersPage({
  q = '',
  login,
  onChange,
}: MembersSearch & { onChange: (change: MembersSearch) => void }) {
  const [search, setSearch] = useState(q);
  const [debounced] = useDebouncedValue(search.trim(), 300);
  useEffect(() => {
    if (debounced !== q) onChange({ q: debounced || undefined });
  }, [debounced, q, onChange]);
  const [showArchived, setShowArchived] = useState(false);
  const list = useInfiniteQuery(membersListQuery(q, showArchived, login));
  const members = list.data?.pages.flatMap((p) => p.items) ?? [];
  const { data: me } = useMe();
  const canAdd = me?.capabilities.includes('members.create') === true;

  return (
    <Stack maw={860}>
      <Group justify="space-between">
        <Title order={2}>Members</Title>
        {canAdd && (
          <Button renderRoot={(props) => <Link to="/members/new" {...props} />}>Add member</Button>
        )}
      </Group>
      <TextInput
        label="Search by name, phone or email"
        placeholder="e.g. Radhika"
        value={search}
        onChange={(e) => {
          setSearch(e.currentTarget.value);
        }}
      />
      <NativeSelect
        label="Login"
        data={LOGIN_FILTERS}
        value={login ?? ''}
        onChange={(e) => {
          // '' (Everyone) isn't a filter, so it parses to undefined.
          onChange({ login: MemberLoginFilterSchema.safeParse(e.currentTarget.value).data });
        }}
      />
      <Switch
        label="Show archived"
        checked={showArchived}
        onChange={(e) => {
          setShowArchived(e.currentTarget.checked);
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
                    {m.status === 'archived' && (
                      <Badge ml="xs" size="sm" color="gray.8" variant="filled">
                        Archived
                      </Badge>
                    )}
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

function MemberById({ id, edit }: { id: string; edit?: EditState }) {
  const member = useQuery(memberQuery(id));
  if (member.isPending) return <Loader aria-label="Loading profile" />;
  if (member.error) return <LoadError error={member.error} />;
  // What the viewer may change comes from the API (`editable`, ADR 0020): field-level rights
  // depend on who is looking at whom, which /me can't say.
  return <MemberProfile member={member.data} {...(edit ? { edit } : {})} />;
}

export function MemberPage({ id }: { id: string }) {
  return <MemberById id={id} />;
}

export function ProfilePage({ edit }: { edit: EditState }) {
  const { data: me } = useMe();
  return me ? <MemberById id={me.person.id} edit={edit} /> : null;
}
