import type { MemberDetail } from '@iwapp/shared';
import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../lib/api';
import { memberKeys, setArchived } from './api';

/**
 * Archive / Unarchive on a profile (ADR 0021), for whoever may change every field. Archiving asks
 * first; the API explains a refusal (they lead something, or can still sign in).
 */
export function ArchiveActions({ member }: { member: MemberDetail }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (member.editable !== 'all') return null;

  async function run(action: 'archive' | 'unarchive') {
    setPending(true);
    setError(null);
    try {
      await setArchived(queryClient, member, action);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
      if (e instanceof ApiError && e.status === 412) {
        await queryClient.invalidateQueries({ queryKey: memberKeys.detail(member.id) });
      }
    } finally {
      setPending(false);
      setConfirming(false);
    }
  }

  const archived = member.status === 'archived';
  return (
    <Stack gap="xs">
      {error && (
        <Alert color="red" role="alert">
          {error}
        </Alert>
      )}
      <Group>
        {archived ? (
          <Button variant="light" loading={pending} onClick={() => void run('unarchive')}>
            Unarchive
          </Button>
        ) : (
          <Button
            variant="outline"
            color="red.9"
            onClick={() => {
              setConfirming(true);
            }}
          >
            Archive
          </Button>
        )}
      </Group>
      <Modal
        opened={confirming}
        onClose={() => {
          setConfirming(false);
        }}
        title={`Archive ${member.displayName}?`}
        closeButtonProps={{ 'aria-label': 'Close' }}
        centered
      >
        <Stack>
          <Text>
            They’ll disappear from member and unit lists. Their history is kept, and you can
            unarchive them later.
          </Text>
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Cancel
            </Button>
            <Button color="red.9" loading={pending} onClick={() => void run('archive')}>
              Archive
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
