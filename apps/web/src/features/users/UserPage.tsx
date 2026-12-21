import { Alert, Anchor, Badge, Group, Loader, Stack, Table, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ApiError } from '../../lib/api';
import { userQuery } from './api';
import { formatWhen, StatusBadge } from './format';
import { StatusActions } from './StatusActions';

const backToList = (
  <Anchor renderRoot={(props) => <Link to="/admin/users" {...props} />}>Back to Users</Anchor>
);

/** One login: who it belongs to, its status and when it was last used. */
export function UserPage({ id, justAdded = false }: { id: string; justAdded?: boolean }) {
  const user = useQuery(userQuery(id));
  if (user.isPending) return <Loader aria-label="Loading user" />;
  if (user.error) {
    // 404 (gone) and 400 (a hand-edited URL) mean the same thing to the reader.
    const missing =
      user.error instanceof ApiError && (user.error.status === 404 || user.error.status === 400);
    return (
      <Stack maw={560}>
        <Alert color="red" role="alert" title={missing ? 'No such user' : 'Could not load'}>
          {missing ? 'This login does not exist.' : user.error.message}
        </Alert>
        {backToList}
      </Stack>
    );
  }

  const u = user.data;
  const rows: [string, ReactNode][] = [
    ['Login email', u.email],
    ['Status', <StatusBadge key="s" status={u.status} />],
    ['Admin', u.isAdmin ? 'Yes' : 'No'],
    ['Last login', formatWhen(u.lastLoginAt)],
    ['Added', formatWhen(u.createdAt)],
    ['Locality', u.locality],
  ];
  return (
    <Stack maw={560}>
      {backToList}
      {justAdded && u.status === 'invited' && (
        // Nothing is emailed (ADR 0017 #5): this tells the adder what to do next.
        // No `title`: Mantine's green title text on the pale green box fails WCAG contrast (axe).
        <Alert color="green" role="status">
          <strong>Added.</strong> Ask {u.displayName} to sign in with Google using {u.email}.
        </Alert>
      )}
      <Group gap="xs">
        <Title order={2}>{u.displayName}</Title>
        {u.isAdmin && <Badge variant="outline">Admin</Badge>}
      </Group>
      <StatusActions user={u} />
      <Table variant="vertical" withTableBorder>
        <Table.Tbody>
          {rows.map(([label, value]) => (
            <Table.Tr key={label}>
              <Table.Th w={140}>{label}</Table.Th>
              <Table.Td>{value}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Anchor
        renderRoot={(props) => <Link to="/members/$id" params={{ id: u.personId }} {...props} />}
      >
        Open member profile
      </Anchor>
    </Stack>
  );
}
