import type { AuditEntry } from '@iwapp/shared';
import { Alert, Anchor, Button, Loader, Stack, Table, Text, Title } from '@mantine/core';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { auditQuery } from './api';

const ACTION_LABEL: Record<string, string> = {
  'member.create': 'Member added',
  'member.update': 'Profile edited',
  'member.archive': 'Archived',
  'member.unarchive': 'Unarchived',
  'consent.give': 'Consent given',
  'consent.withdraw': 'Consent withdrawn',
  'visibility.set': 'Visibility changed',
  'user.invite': 'Login added',
  'user.disable': 'Login disabled',
  'user.enable': 'Login enabled',
  'accountRequest.create': 'Access requested',
  'accountRequest.withdraw': 'Access request withdrawn',
  'accountRequest.approve': 'Access request approved',
  'accountRequest.decline': 'Access request declined',
  'unit.create': 'Unit added',
  'unit.rename': 'Unit renamed',
  'unit.move': 'Unit moved',
  'unit.archive': 'Unit archived',
  'unit.addLeader': 'Leader added',
  'unit.removeLeader': 'Leader removed',
  'unit.handover': 'Leadership handed over',
  'member.changeBv': 'Bhakti Vriksha changed',
};

/** A value as a short readable string: "—" for empty, JSON for objects, cut at 60 characters. */
export function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

function Changes({ changes }: { changes: AuditEntry['changes'] }) {
  if (!changes || Object.keys(changes).length === 0) return <Text c="dimmed">—</Text>;
  return (
    <Stack gap={2}>
      {Object.entries(changes).map(([field, c]) => (
        <Text key={field} size="sm">
          <b>{field}</b>: {show(c.old)} → {show(c.new)}
        </Text>
      ))}
    </Stack>
  );
}

/** Admin → Audit (spec §7 screens, M1 B5): who changed what and when. */
export function AuditPage({ entityId }: { entityId?: string }) {
  const log = useInfiniteQuery(auditQuery(entityId));
  const entries = log.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Stack maw={980}>
      <Title order={2}>Audit log</Title>
      {entityId ? (
        <Text>
          History of one record.{' '}
          <Anchor renderRoot={(props) => <Link to="/admin/audit" {...props} />}>
            Show everything
          </Anchor>
        </Text>
      ) : (
        <Text c="dimmed">Every change to personal data, newest first. Visible to admins only.</Text>
      )}
      {log.isPending && <Loader aria-label="Loading the audit log" />}
      {log.error && (
        <Alert color="red" role="alert">
          {log.error.message}
        </Alert>
      )}
      {log.isSuccess && entries.length === 0 && <Text c="dimmed">No entries.</Text>}
      {entries.length > 0 && (
        <Table.ScrollContainer minWidth={640}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th scope="col">When</Table.Th>
                <Table.Th scope="col">Who</Table.Th>
                <Table.Th scope="col">What</Table.Th>
                <Table.Th scope="col">Changes</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {entries.map((e) => (
                <Table.Tr key={e.id}>
                  <Table.Td>
                    {new Date(e.at).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </Table.Td>
                  <Table.Td>{e.actor?.displayName ?? 'System'}</Table.Td>
                  <Table.Td>
                    {e.entity === 'person' ? (
                      <Anchor
                        renderRoot={(props) => (
                          <Link to="/members/$id" params={{ id: e.entityId }} {...props} />
                        )}
                      >
                        {ACTION_LABEL[e.action] ?? e.action}
                      </Anchor>
                    ) : (
                      (ACTION_LABEL[e.action] ?? e.action)
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Changes changes={e.changes} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {log.hasNextPage && (
        <Button
          variant="light"
          loading={log.isFetchingNextPage}
          onClick={() => void log.fetchNextPage()}
        >
          Load more
        </Button>
      )}
    </Stack>
  );
}
