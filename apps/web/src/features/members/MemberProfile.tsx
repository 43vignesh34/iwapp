import type { FieldGroup, MemberDetail } from '@iwapp/shared';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { ArchiveActions } from './ArchiveActions';
import { ChildrenCard } from './ChildrenCard';
import { useMe } from '../auth/api';
import { MemberEditForm } from './MemberEditForm';
import { LoginCard } from '../users/LoginCard';
import { PrivacyPanel } from './PrivacyPanel';

const ROLE_LABEL = { member: 'Member', leader: 'Leader' } as const;
const GENDER_LABEL = { male: 'Male', female: 'Female' } as const;

function Field({
  label,
  value,
  hidden = false,
}: {
  label: string;
  value: string | number | null;
  hidden?: boolean;
}) {
  return (
    <div>
      <Text size="xs" c="dimmed" tt="uppercase">
        {label}
      </Text>
      {/* Masked by the API (ADR 0023): say so, rather than look empty. */}
      {hidden ? <Text fs="italic">Hidden by the member</Text> : <Text>{value ?? '—'}</Text>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Stack gap="xs">
      <Title order={3} size="h5">
        {title}
      </Title>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
        {children}
      </SimpleGrid>
    </Stack>
  );
}

/** "14 Mar 1992 (34)", or "about 1985" when only the year is known (spec A7). */
export function birthLabel(dob: string | null, birthYear: number | null, today = new Date()) {
  if (dob) {
    const born = new Date(`${dob}T00:00:00`);
    let age = today.getFullYear() - born.getFullYear();
    const hadBirthday =
      today.getMonth() > born.getMonth() ||
      (today.getMonth() === born.getMonth() && today.getDate() >= born.getDate());
    if (!hadBirthday) age -= 1;
    const date = born.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    return `${date} (${String(age)})`;
  }
  return birthYear ? `about ${String(birthYear)}` : null;
}

/** Leading a BV includes being a member of it (two records): list that unit once, as Leader. */
function unitsToShow(units: MemberDetail['units']): MemberDetail['units'] {
  const led = new Set(units.filter((u) => u.role === 'leader').map((u) => u.id));
  return units.filter((u) => u.role === 'leader' || !led.has(u.id));
}

/** Whether the edit form is open, when the page keeps that in its address (`/profile?edit=true`). */
export interface EditState {
  on: boolean;
  set: (on: boolean) => void;
}

export function MemberProfile({ member, edit }: { member: MemberDetail; edit?: EditState }) {
  const [localOn, setLocalOn] = useState(false);
  const canEdit = member.editable !== 'none';
  const editing = canEdit && (edit ? edit.on : localOn);
  const setEditing = edit ? edit.set : setLocalOn;
  const hid = (g: FieldGroup) => member.hidden.includes(g);
  return (
    <Stack maw={640}>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div>
          <Group gap="xs">
            <Title order={2}>{member.displayName}</Title>
            {member.status === 'archived' && (
              <Badge color="gray.8" variant="filled">
                Archived
              </Badge>
            )}
            {member.isMinor && (
              <Badge color="indigo.9" variant="filled">
                Minor
              </Badge>
            )}
          </Group>
          <Text c="dimmed">{member.legalName}</Text>
          {member.initiatedName && <Text c="dimmed">{member.initiatedName}</Text>}
        </div>
        {canEdit && !editing && (
          <Button
            variant="light"
            onClick={() => {
              setEditing(true);
            }}
          >
            Edit
          </Button>
        )}
      </Group>
      {member.isMinor && (
        // A minor needs a linked guardian, whose consent counts (spec §6, ADR 0024).
        <Alert color={member.guardian ? 'blue' : 'yellow'} role="status">
          {member.guardian ? (
            <>
              Guardian:{' '}
              {/* Underlined: inside a sentence, colour alone doesn't mark a link (WCAG 1.4.1). */}
              <Anchor
                underline="always"
                renderRoot={(props) => (
                  <Link to="/members/$id" params={{ id: member.guardian?.id ?? '' }} {...props} />
                )}
              >
                {member.guardian.displayName}
              </Anchor>
            </>
          ) : (
            <strong>Under 18 with no guardian linked yet.</strong>
          )}
        </Alert>
      )}
      <Card withBorder>
        {editing ? (
          <MemberEditForm
            member={member}
            onDone={() => {
              setEditing(false);
            }}
          />
        ) : (
          <Stack gap="lg">
            <Section title="Contact">
              <Field hidden={hid('contact')} label="Email" value={member.email} />
              <Field hidden={hid('contact')} label="Phone" value={member.phoneE164} />
              <Field hidden={hid('contact')} label="WhatsApp" value={member.whatsappE164} />
              <Field label="Locality" value={member.locality} />
            </Section>
            <Section title="Personal">
              <Field
                hidden={hid('personal')}
                label="Gender"
                value={member.gender ? GENDER_LABEL[member.gender] : null}
              />
              <Field
                hidden={hid('personal')}
                label="Born"
                value={birthLabel(member.dob, member.birthYear)}
              />
              <Field hidden={hid('personal')} label="Hometown" value={member.hometown} />
              <Field label="Status" value={member.status} />
            </Section>
            <Section title="Spiritual and work">
              <Field
                hidden={hid('spiritual')}
                label="Connected to KC since"
                value={member.kcSinceYear}
              />
              <Field hidden={hid('work')} label="Workplace" value={member.workplace} />
            </Section>
            {member.notes && (
              <Stack gap="xs">
                <Title order={3} size="h5">
                  Notes
                </Title>
                <Text style={{ whiteSpace: 'pre-wrap' }}>{member.notes}</Text>
              </Stack>
            )}
          </Stack>
        )}
      </Card>
      {!editing && <ChildrenCard member={member} />}
      {!editing && <LoginCard member={member} />}
      {!editing && <PrivacyPanel member={member} />}
      {!editing && <HistoryLink memberId={member.id} />}
      {!editing && <ArchiveActions member={member} />}
      <Card withBorder>
        <Title order={3} size="h5" mb="xs">
          Units
        </Title>
        {member.units.length === 0 && <Text c="dimmed">Not in any unit yet.</Text>}
        <Stack gap={6}>
          {unitsToShow(member.units).map((u) => (
            <Group key={`${u.id}-${u.role}`} justify="space-between" wrap="nowrap">
              <Text truncate>{u.name}</Text>
              <Badge variant="light">{ROLE_LABEL[u.role]}</Badge>
            </Group>
          ))}
        </Stack>
      </Card>
    </Stack>
  );
}

/** Admins see a member's change history (B5). */
function HistoryLink({ memberId }: { memberId: string }) {
  const { data: me } = useMe();
  if (!me?.capabilities.includes('audit.view')) return null;
  return (
    <Anchor
      renderRoot={(props) => <Link to="/admin/audit" search={{ entityId: memberId }} {...props} />}
    >
      Change history
    </Anchor>
  );
}
