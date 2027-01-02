import { Alert, Anchor, Button, Card, Stack, Text, Title } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ApiError } from '../../lib/api';
import { markNoticeRead, noticesQuery, requestKeys } from './api';

/**
 * What a BV's leaders are told: a member left to lead another BV (ADR 0026), or a parent added
 * their child (ADR 0031). Shows nothing when there are none.
 */
export function Notices() {
  const queryClient = useQueryClient();
  const notices = useQuery(noticesQuery);
  const read = useMutation({
    mutationFn: async (id: string) => {
      try {
        await markNoticeRead(id);
      } catch (error) {
        // Already read, in another tab: that's what they wanted.
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: requestKeys.notices }),
  });
  const error = notices.error ?? read.error;
  const items = notices.data?.items ?? [];
  if (!error && items.length === 0) return null;

  return (
    <Stack component="section" aria-label="Notices">
      <Title order={3} size="h4">
        Notices
      </Title>
      {error && (
        <Alert color="red" role="alert">
          {error.message}
        </Alert>
      )}
      {items.map((n) => (
        <Card key={n.id} withBorder>
          <Stack gap="xs" align="flex-start">
            {n.from ? (
              <Text>
                <b>{n.person.displayName}</b> left {n.from.name} to lead {n.to.name}.
              </Text>
            ) : (
              // Linked, so the leader can check the entry, or archive a wrong one.
              <Text>
                {n.guardian?.displayName ?? 'A parent'} added their child{' '}
                <Anchor
                  underline="always" // colour alone doesn't mark a link in a sentence (WCAG 1.4.1)
                  renderRoot={(props) => (
                    <Link to="/members/$id" params={{ id: n.person.id }} {...props} />
                  )}
                >
                  {n.person.displayName}
                </Anchor>{' '}
                to {n.to.name}.
              </Text>
            )}
            <Text size="sm" c="dimmed">
              {new Date(n.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
            </Text>
            <Button
              size="sm"
              variant="default"
              aria-label={`Mark as read: ${n.person.displayName}`}
              loading={read.isPending && read.variables === n.id}
              onClick={() => {
                read.mutate(n.id);
              }}
            >
              Mark as read
            </Button>
          </Stack>
        </Card>
      ))}
    </Stack>
  );
}
