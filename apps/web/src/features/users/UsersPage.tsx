import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { usersListQuery } from './api';
import { formatWhen, StatusBadge } from './format';

interface Props {
  /** The search term from the URL (?q=), so Back and bookmarks keep the search. */
  q: string;
  onSearch: (q: string) => void;
}

/** Logins: every one for admins, their own scope for leaders (ADR 0017). */
export function UsersPage({ q, onSearch }: Props) {
  const [input, setInput] = useState(q);
  const [debounced] = useDebouncedValue(input.trim(), 300);
  useEffect(() => {
    if (debounced !== q) onSearch(debounced);
  }, [debounced, q, onSearch]);

  const list = useInfiniteQuery(usersListQuery(q));
  const users = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Stack maw={960}>
      <Group justify="space-between" align="center">
        <Title order={2}>Users with app access</Title>
        <Button renderRoot={(props) => <Link to="/admin/users/new" {...props} />}>Add user</Button>
      </Group>
      <Text c="dimmed" size="sm">
        Members who can sign in to IWApp. Everyone else is on the Members page only.
      </Text>
      <TextInput
        label="Search"
        description="Name, login email or part of a phone number"
        placeholder="e.g. Radha or 98450"
        value={input}
        onChange={(e) => {
          setInput(e.currentTarget.value);
        }}
      />
      {list.isPending && <Loader aria-label="Loading users" />}
      {list.error && (
        <Alert color="red" role="alert" title="Could not load">
          {list.error.message}
        </Alert>
      )}
      {list.isSuccess && users.length === 0 && (
        <Text c="dimmed">{q ? `No users match “${q}”.` : 'No users yet.'}</Text>
      )}
      {users.length > 0 && (
        // Scrolls sideways inside its own box at 360 px, so the page itself never does.
        <Table.ScrollContainer minWidth={560}>
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th scope="col">Name</Table.Th>
                <Table.Th scope="col">Login email</Table.Th>
                <Table.Th scope="col">Status</Table.Th>
                <Table.Th scope="col">Last login</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {users.map((u) => (
                <Table.Tr key={u.id}>
                  <Table.Th scope="row" fw="normal">
                    <Anchor
                      fw={500}
                      renderRoot={(props) => (
                        <Link to="/admin/users/$id" params={{ id: u.id }} {...props} />
                      )}
                    >
                      {u.displayName}
                    </Anchor>{' '}
                    {u.isAdmin && (
                      <Badge size="xs" variant="outline" ml={4}>
                        Admin
                      </Badge>
                    )}
                  </Table.Th>
                  <Table.Td>{u.email}</Table.Td>
                  <Table.Td>
                    <StatusBadge status={u.status} />
                  </Table.Td>
                  <Table.Td>{formatWhen(u.lastLoginAt)}</Table.Td>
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
