import { Alert, Button, Divider, Group, Paper, Select, Stack, Text, Title } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState, type CSSProperties } from 'react';
import { brand } from '../../brand/brand';
import { ApiError } from '../../lib/api';
import { BrandFooter } from '../brand/BrandFooter';
import { BrandLogo } from '../brand/BrandLogo';
import { Darshan } from '../brand/Darshan';
import { MantraStrip } from '../brand/MantraStrip';
import classes from '../brand/brand.module.css';
import { requestKeys } from '../requests/api';
import { signInWithGoogle, signInWithTestAccount } from './api';
import { GoogleButton } from './GoogleButton';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

/** The seeded test accounts (synthetic, @iwapp.test). Only offered in dev and test builds;
 *  the API side only exists when AUTH_TEST_MODE is on, which production refuses. */
const SHOW_TEST_SIGN_IN = import.meta.env.DEV || import.meta.env.VITE_TEST_SIGN_IN === 'true';
/** The lotus watermark's path comes from brand.ts, handed to the CSS as a custom property. */
const WATERMARK = { '--watermark': `url(${brand.images.lotusWatermark})` } as CSSProperties;

const TEST_ACCOUNTS = [
  { value: 'member@iwapp.test', label: 'Member (Dwarka BV)' },
  { value: 'leader@iwapp.test', label: 'BV leader (Dwarka)' },
  { value: 'circle-leader@iwapp.test', label: 'Circle leader (Circle 1)' },
  { value: 'other-leader@iwapp.test', label: 'BV leader (Srirangam, Circle 2)' },
  { value: 'preacher@iwapp.test', label: 'Supervising Preacher (whole tree)' },
  { value: 'admin@iwapp.test', label: 'Admin' },
  { value: 'newcomer@iwapp.test', label: 'Someone new (no login)' },
];

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'ACCOUNT_DISABLED') return 'This account has been disabled.';
    return error.message;
  }
  return 'Sign-in failed. Please try again.';
}

export function SignInPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testEmail, setTestEmail] = useState<string | null>(TEST_ACCOUNTS[0]?.value ?? null);

  const finish = useCallback(
    async (signIn: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      try {
        await signIn();
        await navigate({ to: '/' });
      } catch (e) {
        if (e instanceof ApiError && e.code === 'NOT_INVITED') {
          // No login: they can ask for one (ADR 0025). Drop what an earlier account may have left.
          queryClient.removeQueries({ queryKey: requestKeys.applicant });
          await navigate({ to: '/request-access' });
          return;
        }
        setError(messageFor(e));
      } finally {
        setBusy(false);
      }
    },
    [navigate, queryClient],
  );

  const onGoogleCredential = useCallback(
    (credential: string) => void finish(() => signInWithGoogle(queryClient, credential)),
    [finish, queryClient],
  );

  return (
    <div className={classes.signInPage}>
      <MantraStrip />
      <main className={classes.split}>
        <Darshan />
        <div className={classes.cardArea} style={WATERMARK}>
          <Paper
            withBorder
            shadow="sm"
            p={{ base: 'lg', xs: 'xl' }}
            w="100%"
            maw={400}
            className={classes.card}
          >
            <Stack>
              <Stack gap={4} align="center" ta="center">
                <BrandLogo height={110} />
                <Title order={1} size="h2" c="maroon.8">
                  {brand.appName}
                </Title>
                <Text size="xs" c="dimmed" tt="uppercase" lts="0.05em">
                  {brand.orgFullName}
                </Text>
              </Stack>
              <Divider color="coral.2" />
              {error && (
                <Alert color="red" role="alert" title="Could not sign you in">
                  {error}
                </Alert>
              )}
              {GOOGLE_CLIENT_ID ? (
                <Group justify="center">
                  <GoogleButton clientId={GOOGLE_CLIENT_ID} onCredential={onGoogleCredential} />
                </Group>
              ) : (
                <Text size="sm" c="dimmed">
                  Google sign-in isn&apos;t configured here (set VITE_GOOGLE_CLIENT_ID).
                </Text>
              )}
              {SHOW_TEST_SIGN_IN && (
                <>
                  <Divider label="Test accounts (development only)" />
                  <Select
                    label="Sign in as"
                    data={TEST_ACCOUNTS}
                    value={testEmail}
                    onChange={setTestEmail}
                    allowDeselect={false}
                  />
                  <Button
                    loading={busy}
                    onClick={() => {
                      if (testEmail)
                        void finish(() => signInWithTestAccount(queryClient, testEmail));
                    }}
                  >
                    Sign in
                  </Button>
                </>
              )}
              <Text ta="center" size="xs" c="dimmed">
                For temple volunteers and leaders. New here? Sign in with Google to ask for access.
              </Text>
              <Text ta="center" ff="heading" fz="lg" c="maroon.8" lang="sa-Latn">
                {brand.greeting}
              </Text>
            </Stack>
          </Paper>
        </div>
      </main>
      <BrandFooter />
    </div>
  );
}
