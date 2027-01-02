import type { MemberDetail } from '@iwapp/shared';
import { Alert, Badge, Button, Card, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useMe } from '../auth/api';
import { AddLoginForm } from './AddLoginForm';
import { loginQuery } from './api';
import { formatWhen, StatusBadge } from './format';
import { StatusActions } from './StatusActions';

/**
 * Whether this member can sign in, on their profile (ADR 0030). For admins, and leaders with the
 * member in their scope: the same people who may edit every field. Members never see it.
 */
export function LoginCard({ member }: { member: MemberDetail }) {
  const { data: me } = useMe();
  if (member.editable !== 'all' || !me?.capabilities.includes('users.manage')) return null;
  return (
    <Card withBorder component="section" aria-label="Login">
      <Stack gap="sm">
        <Title order={3} size="h5">
          Login
        </Title>
        <LoginDetails member={member} />
      </Stack>
    </Card>
  );
}

function LoginDetails({ member }: { member: MemberDetail }) {
  const { data: login, isPending, error } = useQuery(loginQuery(member.id));
  const [adding, setAdding] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  if (isPending) return <Loader size="sm" aria-label="Loading login" />;
  if (error) {
    return (
      <Alert color="red" role="alert">
        {error.message}
      </Alert>
    );
  }
  if (!login) {
    if (adding) {
      return (
        <AddLoginForm
          member={member}
          onAdded={() => {
            setJustAdded(true);
          }}
          onCancel={() => {
            setAdding(false);
          }}
        />
      );
    }
    return (
      <>
        <Text>No login, so they can’t sign in.</Text>
        {member.status !== 'archived' && (
          <Group>
            <Button
              variant="light"
              onClick={() => {
                setAdding(true);
              }}
            >
              Add login
            </Button>
          </Group>
        )}
      </>
    );
  }
  return (
    <>
      {justAdded && login.status === 'invited' && (
        // Nothing is emailed (ADR 0017 #5): this tells the adder what to do next.
        // No `title`: Mantine's green title text on the pale green box fails WCAG contrast (axe).
        <Alert color="green" role="status">
          <strong>Added.</strong> Ask {member.displayName} to sign in with Google using{' '}
          {login.email}.
        </Alert>
      )}
      <Group gap="xs">
        {/* A long address wraps instead of widening the page at 360 px. */}
        <Text style={{ overflowWrap: 'anywhere' }}>{login.email}</Text>
        <StatusBadge status={login.status} />
        {login.isAdmin && <Badge variant="outline">Admin</Badge>}
      </Group>
      <Text size="sm" c="dimmed">
        Last sign-in: {formatWhen(login.lastLoginAt)}
      </Text>
      <StatusActions user={login} />
    </>
  );
}
