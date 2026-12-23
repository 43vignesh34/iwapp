import type { MemberDetail } from '@iwapp/shared';
import { Badge, Button, Card, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { ArchiveActions } from './ArchiveActions';
import { MemberEditForm } from './MemberEditForm';

const ROLE_LABEL = { member: 'Member', leader: 'Leader', co_leader: 'Co-leader' } as const;
const GENDER_LABEL = { male: 'Male', female: 'Female' } as const;

function Field({ label, value }: { label: string; value: string | number | null }) {
  return (
    <div>
      <Text size="xs" c="dimmed" tt="uppercase">
        {label}
      </Text>
      <Text>{value ?? '—'}</Text>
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

export function MemberProfile({ member }: { member: MemberDetail }) {
  const [editing, setEditing] = useState(false);
  const canEdit = member.editable !== 'none';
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
              <Field label="Email" value={member.email} />
              <Field label="Phone" value={member.phoneE164} />
              <Field label="WhatsApp" value={member.whatsappE164} />
              <Field label="Locality" value={member.locality} />
            </Section>
            <Section title="Personal">
              <Field label="Gender" value={member.gender ? GENDER_LABEL[member.gender] : null} />
              <Field label="Born" value={birthLabel(member.dob, member.birthYear)} />
              <Field label="Hometown" value={member.hometown} />
              <Field label="Status" value={member.status} />
            </Section>
            <Section title="Spiritual and work">
              <Field label="Connected to KC since" value={member.kcSinceYear} />
              <Field label="Workplace" value={member.workplace} />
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
      {!editing && <ArchiveActions member={member} />}
      <Card withBorder>
        <Title order={3} size="h5" mb="xs">
          Units
        </Title>
        {member.units.length === 0 && <Text c="dimmed">Not in any unit yet.</Text>}
        <Stack gap={6}>
          {member.units.map((u) => (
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
