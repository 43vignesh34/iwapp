import {
  FIELD_GROUPS,
  type FieldGroup,
  type MemberDetail,
  type VisibilityLevel,
} from '@iwapp/shared';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useMe } from '../auth/api';
import { recordConsent, setVisibility, withdrawConsent } from './api';

const GROUP_LABEL: Record<FieldGroup, string> = {
  contact: 'Contact (email, phone, WhatsApp)',
  personal: 'Personal (gender, birth, hometown)',
  work: 'Work',
  spiritual: 'Spiritual (initiated name, year connected)',
};
const LEVEL_LABEL: Record<VisibilityLevel, string> = {
  leaders: 'My leaders and admins',
  admins: 'Admins only',
  private: 'Only me',
};
const METHOD_LABEL = {
  self: 'online',
  paper: 'paper form',
  leader: 'recorded by a leader',
  guardian: 'online, by their guardian',
} as const;

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '';

/**
 * Consent and "who sees my details" (spec §6, ADR 0023, ADR 0024). The member gives or withdraws
 * consent and chooses visibility; a leader in scope records paper consent or a withdrawal the
 * member asked for. A child's guardian does both for them (ADR 0031). The API checks every rule again.
 */
export function PrivacyPanel({ member }: { member: MemberDetail }) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const isSelf = me?.person.id === member.id;
  const isAdmin = me?.user.isAdmin === true;
  // A guardian gives consent for their child, and chooses who sees what (ADR 0031).
  const isGuardian = member.isMinor && member.guardian?.id === me?.person.id;
  const canRecordForThem = !isSelf && !isGuardian && member.editable === 'all';
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [levels, setLevels] = useState(member.visibility);

  async function run(action: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setPending(false);
      setNoticeOpen(false);
      setWithdrawOpen(false);
    }
  }

  const { consent } = member;
  const minorSelf = isSelf && member.isMinor; // a guardian consents for a minor
  return (
    <Card withBorder>
      <Stack gap="sm">
        <Title order={3} size="h5">
          Privacy and consent
        </Title>
        {error && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        <Group gap="xs">
          {consent.status === 'none' && (
            <Badge color="yellow" variant="filled" autoContrast>
              No consent recorded
            </Badge>
          )}
          {consent.status === 'given' && (
            <Text>
              Consent given {when(consent.grantedAt)}
              {consent.method ? ` (${METHOD_LABEL[consent.method]})` : ''}.
            </Text>
          )}
          {consent.status === 'withdrawn' && (
            <Badge color="gray.8" variant="filled">
              Consent withdrawn {when(consent.withdrawnAt)}
            </Badge>
          )}
        </Group>
        <Group>
          {consent.status !== 'given' && ((isSelf && !minorSelf) || isGuardian) && (
            <Button
              size="sm"
              onClick={() => {
                setNoticeOpen(true);
              }}
            >
              Read the notice and consent
            </Button>
          )}
          {consent.status !== 'given' && canRecordForThem && (
            <Button
              size="sm"
              variant="light"
              loading={pending}
              onClick={() => void run(() => recordConsent(queryClient, member.id, 'paper'))}
            >
              Record consent from a paper form
            </Button>
          )}
          {consent.status === 'given' && (isSelf || isGuardian || canRecordForThem) && (
            <Button
              size="sm"
              variant="outline"
              color="red.9"
              onClick={() => {
                setWithdrawOpen(true);
              }}
            >
              Withdraw consent
            </Button>
          )}
        </Group>

        {(isSelf || isGuardian || isAdmin) && (
          <Stack gap="xs" mt="sm">
            <Title order={4} size="h6">
              Who can see {isSelf ? 'my' : 'their'} details
            </Title>
            {FIELD_GROUPS.map((group) => (
              <NativeSelect
                key={group}
                label={GROUP_LABEL[group]}
                description={
                  group === 'contact' && member.isMinor
                    ? 'Leaders never see the contact details of someone under 18.'
                    : undefined
                }
                value={levels[group]}
                data={(Object.keys(LEVEL_LABEL) as VisibilityLevel[]).map((l) => ({
                  value: l,
                  label: LEVEL_LABEL[l],
                }))}
                onChange={(e) => {
                  setLevels({ ...levels, [group]: e.currentTarget.value as VisibilityLevel });
                }}
              />
            ))}
            <Group justify="flex-end">
              <Button
                size="sm"
                loading={pending}
                disabled={JSON.stringify(levels) === JSON.stringify(member.visibility)}
                onClick={() => void run(() => setVisibility(queryClient, member.id, levels))}
              >
                Save choices
              </Button>
            </Group>
          </Stack>
        )}
      </Stack>

      <Modal
        opened={noticeOpen}
        onClose={() => {
          setNoticeOpen(false);
        }}
        title="Privacy notice"
        closeButtonProps={{ 'aria-label': 'Close' }}
        centered
      >
        <Stack>
          <Text>
            ISKCON Whitefield keeps your details to care for the congregation: your leaders can
            reach you, and admins keep the records. You choose who sees each group of details, and
            you can withdraw consent at any time.
          </Text>
          <Anchor renderRoot={(props) => <Link to="/privacy" {...props} />}>
            Read the full notice
          </Anchor>
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                setNoticeOpen(false);
              }}
            >
              Not now
            </Button>
            <Button
              loading={pending}
              onClick={() =>
                void run(() =>
                  recordConsent(queryClient, member.id, isGuardian ? 'guardian' : 'self'),
                )
              }
            >
              I agree
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={withdrawOpen}
        onClose={() => {
          setWithdrawOpen(false);
        }}
        title="Withdraw consent?"
        closeButtonProps={{ 'aria-label': 'Close' }}
        centered
      >
        <Stack>
          <Text>
            Leaders will stop seeing the optional details at once. Admins will review the profile.
          </Text>
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                setWithdrawOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              color="red.9"
              loading={pending}
              onClick={() => void run(() => withdrawConsent(queryClient, member.id))}
            >
              Withdraw
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}
