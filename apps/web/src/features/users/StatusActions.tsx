import type { UserDetail } from '@iwapp/shared';
import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../lib/api';
import { useMe } from '../auth/api';
import { changeLoginStatus, loginKey } from './api';

const STALE =
  'Someone else changed this login. It now shows the latest; try again if you still need to.';

/** What a failed disable or enable means to the person who pressed it (spec §6). */
function messageFor(error: unknown): { text: string; reload: boolean } {
  if (error instanceof ApiError) {
    // 412: someone saved first. 409 (already disabled / not disabled): same story, as seen
    // from a page that was out of date.
    if (
      error.status === 412 ||
      error.code === 'USER_ALREADY_DISABLED' ||
      error.code === 'USER_NOT_DISABLED'
    )
      return { text: STALE, reload: true };
    if (error.status === 403)
      return { text: 'You can only change logins for members in your units.', reload: false };
  }
  return { text: error instanceof Error ? error.message : 'Something went wrong', reload: false };
}

/**
 * Disable / Enable on the Login card (ADR 0018, 0030). Hidden on your own login, and on an admin's
 * unless you're an admin. The API checks every rule again; this only avoids offering a button
 * that can't work.
 */
export function StatusActions({ user }: { user: UserDetail }) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSelf = me?.user.id === user.id;
  const mayTouchAdmins = me?.capabilities.includes('users.grantAdmin') === true;
  if (!me || isSelf || (user.isAdmin && !mayTouchAdmins)) return null;

  async function run(action: 'disable' | 'enable') {
    setPending(true);
    setError(null);
    try {
      await changeLoginStatus(queryClient, user, action);
    } catch (e) {
      const { text, reload } = messageFor(e);
      setError(text);
      if (reload) await queryClient.invalidateQueries({ queryKey: loginKey(user.personId) });
    } finally {
      setPending(false);
      setConfirming(false);
    }
  }

  const disabled = user.status === 'disabled';
  return (
    <Stack gap="xs">
      {error && (
        <Alert color="red" role="alert">
          {error}
        </Alert>
      )}
      <Group>
        {disabled ? (
          <Button onClick={() => void run('enable')} loading={pending}>
            Enable
          </Button>
        ) : (
          // red.9, not the default red.6: #fa5252 on white is ~3.6:1, below WCAG AA's 4.5:1 (axe).
          <Button
            color="red.9"
            variant="outline"
            onClick={() => {
              setConfirming(true);
            }}
          >
            Disable
          </Button>
        )}
      </Group>
      <Modal
        opened={confirming}
        onClose={() => {
          setConfirming(false);
        }}
        title={`Disable ${user.displayName}'s login?`}
        // The ✕ is an icon only: without a label, axe flags it (button-name).
        closeButtonProps={{ 'aria-label': 'Close' }}
        centered
      >
        <Stack>
          <Text>
            They'll be signed out everywhere and can't sign in until someone enables it. If they
            lead a unit, they stop leading it.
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
            <Button color="red.9" onClick={() => void run('disable')} loading={pending}>
              Disable
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
