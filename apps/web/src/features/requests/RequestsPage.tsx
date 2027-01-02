import type { AccountRequest, DuplicatesResponse } from '@iwapp/shared';
import {
  Alert,
  Anchor,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  Radio,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiError } from '../../lib/api';
import { findDuplicates } from '../members/api';
import { Notices } from './Notices';
import { accountRequestsQuery, approveRequest, declineRequest, requestKeys } from './api';

type Match = DuplicatesResponse['items'][number];
const REASON = { phone: 'same phone number', email: 'same email', name: 'similar name' } as const;
const NEW = 'new';

/** What a failed answer means to the person who pressed the button. */
function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'EMAIL_TAKEN')
      return 'This email already has a login. Decline the request to remove it.';
    if (error.code === 'PERSON_HAS_ACCOUNT') return 'That member already has a login.';
  }
  return error instanceof Error ? error.message : 'Something went wrong';
}

/** Why a match can't be picked, if it can't. The API checks the same rules. */
function blockedBecause(match: Match): string | null {
  if (match.archived) return 'archived: unarchive them first';
  if (!match.canOpen) return 'outside your units: ask an admin';
  return null;
}

/** Who the login is for: someone we already have, or a new member. */
function ApproveDialog({
  request,
  onApprove,
  pending,
}: {
  request: AccountRequest;
  onApprove: (personId: string | undefined) => void;
  pending: boolean;
}) {
  const matches = useQuery({
    queryKey: [...requestKeys.list, 'matches', request.id],
    queryFn: () => findDuplicates({ legalName: request.name, email: request.email }),
    retry: false,
  });
  const [picked, setPicked] = useState<string | null>(null);
  if (matches.isPending) return <Loader aria-label="Looking for matches" />;
  const found = matches.data?.items ?? [];
  // Nothing to choose between: a new member. Otherwise the approver has to decide.
  const choice = picked ?? (found.length === 0 ? NEW : null);

  return (
    <Stack>
      {matches.error && (
        <Alert color="yellow" role="status">
          Could not check whether they are already a member. Search the member list first.
        </Alert>
      )}
      {found.length > 0 ? (
        <Radio.Group label="Is this someone we already have?" value={choice} onChange={setPicked}>
          <Stack gap="xs" mt="xs">
            {found.map((m) => {
              const blocked = blockedBecause(m);
              return (
                <Radio
                  key={m.id}
                  value={m.id}
                  disabled={blocked !== null}
                  label={`${m.displayName}${m.bhaktiVriksha ? `, ${m.bhaktiVriksha}` : ''}`}
                  description={blocked ?? REASON[m.reason]}
                />
              );
            })}
            <Radio value={NEW} label="No, add a new member" />
          </Stack>
        </Radio.Group>
      ) : (
        <Text>Nobody like them was found, so they will be added as a new member.</Text>
      )}
      {choice === NEW && (
        <Text size="sm">
          {request.bhaktiVriksha
            ? `They join ${request.bhaktiVriksha.name}.`
            : 'They join no Bhakti Vriksha for now.'}
        </Text>
      )}
      <Group justify="flex-end">
        <Button
          loading={pending}
          disabled={choice === null}
          onClick={() => {
            onApprove(choice === NEW ? undefined : (choice ?? undefined));
          }}
        >
          Approve
        </Button>
      </Group>
    </Stack>
  );
}

/** People asking for access whom this user may answer (ADR 0025). */
export function RequestsPage() {
  const queryClient = useQueryClient();
  const list = useInfiniteQuery(accountRequestsQuery);
  const requests = list.data?.pages.flatMap((p) => p.items) ?? [];
  const [open, setOpen] = useState<{ request: AccountRequest; to: 'approve' | 'decline' } | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approved, setApproved] = useState<{ request: AccountRequest; personId: string } | null>(
    null,
  );

  async function answer(run: () => Promise<void>) {
    setPending(true);
    setError(null);
    setApproved(null);
    try {
      await run();
    } catch (e) {
      setError(messageFor(e));
    }
    // After a failure too: someone else may have answered it. Members and logins changed as well.
    setOpen(null);
    setPending(false);
    await queryClient.invalidateQueries();
  }

  return (
    <Stack maw={720}>
      <Title order={2}>Requests</Title>
      {error && (
        <Alert color="red" role="alert">
          {error}
        </Alert>
      )}
      {approved && (
        <Alert color="green" role="status">
          <Text>
            {approved.request.name} can now sign in with Google using {approved.request.email}.
            Please tell them: the app doesn&apos;t send emails.{' '}
            <Anchor
              c="maroon.8"
              td="underline"
              renderRoot={(props) => (
                <Link to="/members/$id" params={{ id: approved.personId }} {...props} />
              )}
            >
              Open their profile
            </Anchor>
          </Text>
        </Alert>
      )}
      <Notices />
      {list.isPending && <Loader aria-label="Loading requests" />}
      {list.error && (
        <Alert color="red" role="alert" title="Could not load">
          {list.error.message}
        </Alert>
      )}
      {list.isSuccess && requests.length === 0 && (
        <Text c="dimmed">Nobody is asking for access right now.</Text>
      )}
      {requests.map((r) => (
        <Card key={r.id} withBorder component="section" aria-label={`Request from ${r.name}`}>
          <Stack gap="xs">
            <Title order={3} size="h5">
              {r.name}
            </Title>
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              {r.email}
            </Text>
            <Text size="sm">
              {r.locality} · {r.bhaktiVriksha?.name ?? 'No Bhakti Vriksha chosen'}
            </Text>
            <Text size="sm" c="dimmed">
              Asked on{' '}
              {new Date(r.requestedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
            </Text>
            <Group>
              <Button
                size="sm"
                onClick={() => {
                  setOpen({ request: r, to: 'approve' });
                }}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                color="red.9"
                onClick={() => {
                  setOpen({ request: r, to: 'decline' });
                }}
              >
                Decline
              </Button>
            </Group>
          </Stack>
        </Card>
      ))}
      {list.hasNextPage && (
        <Button
          variant="light"
          loading={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          Load more
        </Button>
      )}
      <Modal
        opened={open !== null}
        onClose={() => {
          setOpen(null);
        }}
        title={
          open && `${open.to === 'approve' ? 'Approve' : 'Decline'} ${open.request.name}'s request`
        }
        closeButtonProps={{ 'aria-label': 'Close' }}
        centered
      >
        {open?.to === 'approve' && (
          <ApproveDialog
            request={open.request}
            pending={pending}
            onApprove={(personId) =>
              void answer(async () => {
                const done = await approveRequest(open.request.id, personId ? { personId } : {});
                setApproved({ request: open.request, personId: done.personId });
              })
            }
          />
        )}
        {open?.to === 'decline' && (
          <Stack>
            <Text>
              Their request is deleted. The app doesn&apos;t tell them, and they can ask again.
            </Text>
            <Group justify="flex-end">
              <Button
                color="red.9"
                loading={pending}
                onClick={() =>
                  void answer(async () => {
                    await declineRequest(open.request.id);
                  })
                }
              >
                Decline
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
