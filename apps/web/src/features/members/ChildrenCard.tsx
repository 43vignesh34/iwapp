import { AddChildBodySchema, type AddChildBody, type MemberDetail } from '@iwapp/shared';
import {
  Alert,
  Anchor,
  Button,
  Card,
  Checkbox,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../../lib/api';
import { zodResolver } from '../../lib/zod-resolver';
import { useMe } from '../auth/api';
import { addChild, childrenQuery } from './api';
import { PrivacyNoticeText } from './PrivacyNoticePage';

/** Your children, on your own profile, with a way to add one (ADR 0031). Adults only. */
export function ChildrenCard({ member }: { member: MemberDetail }) {
  const { data: me } = useMe();
  if (me?.person.id !== member.id || member.isMinor) return null;
  return (
    <Card withBorder component="section" aria-label="My children">
      <Stack gap="sm">
        <Title order={3} size="h5">
          My children
        </Title>
        <Children />
      </Stack>
    </Card>
  );
}

function Children() {
  const children = useQuery(childrenQuery);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<MemberDetail | null>(null);
  const bv = added?.units[0]?.name;

  if (children.isPending) return <Loader size="sm" aria-label="Loading children" />;
  return (
    <>
      {children.error && (
        <Alert color="red" role="alert">
          {children.error.message}
        </Alert>
      )}
      {added && (
        // No `title`: Mantine's green title text on the pale green box fails WCAG contrast (axe).
        <Alert color="green" role="status">
          <strong>{added.displayName} was added.</strong>
          {bv ? ` They are in ${bv}, and its leaders have been told.` : ''}
        </Alert>
      )}
      {children.data?.items.map((c) => (
        <div key={c.id}>
          <Anchor
            renderRoot={(props) => <Link to="/members/$id" params={{ id: c.id }} {...props} />}
          >
            {c.displayName}
          </Anchor>
          <Text size="sm" c="dimmed">
            {c.bhaktiVriksha ?? 'No unit'}
          </Text>
        </div>
      ))}
      {adding ? (
        <AddChildForm
          onAdded={(child) => {
            setAdded(child);
            setAdding(false);
          }}
          onCancel={() => {
            setAdding(false);
          }}
        />
      ) : (
        <>
          {children.data?.items.length === 0 && (
            <Text c="dimmed">Add your children under 18. They don’t need a login.</Text>
          )}
          <Group>
            <Button
              variant="light"
              onClick={() => {
                setAdded(null);
                setAdding(true);
              }}
            >
              Add my child
            </Button>
          </Group>
        </>
      )}
    </>
  );
}

// The API's rules, except that an unticked box is `false` until you tick it.
const FormSchema = z.object({
  ...AddChildBodySchema.pick({ name: true, dob: true }).shape,
  agreed: z.boolean().refine((v) => v, 'You need to agree before you can add your child'),
});
type FormValues = z.infer<typeof FormSchema>;

function AddChildForm({
  onAdded,
  onCancel,
}: {
  onAdded: (child: MemberDetail) => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const [noticeOpen, setNoticeOpen] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { name: '', dob: '', agreed: false },
  });
  const { errors, isSubmitting } = form.formState;
  // The name and date the API said may already be here. Change either, and it's asked again.
  const [double, setDouble] = useState<{ for: string; message: string } | null>(null);
  const [name, dob] = form.watch(['name', 'dob']);
  const warning = double?.for === `${name}|${dob}` ? double.message : null;

  // One Idempotency-Key per distinct add (ADR 0019), so a retry or a double click adds one child.
  const attempt = useRef<{ body: string; key: string } | null>(null);
  function keyFor(body: AddChildBody): string {
    const json = JSON.stringify(body);
    if (attempt.current?.body !== json) attempt.current = { body: json, key: crypto.randomUUID() };
    return attempt.current.key;
  }

  const onSubmit = form.handleSubmit(async (values) => {
    const body: AddChildBody = {
      name: values.name,
      dob: values.dob,
      agreed: true,
      ...(warning ? { addAnyway: true } : {}),
    };
    try {
      onAdded(await addChild(queryClient, body, keyFor(body)));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Save failed';
      const code = error instanceof ApiError ? error.code : undefined;
      if (code === 'CHILD_MAY_EXIST') {
        const typed = form.getValues();
        setDouble({ for: `${typed.name}|${typed.dob}`, message });
      } else if (code === 'NOT_A_CHILD' || code === 'DOB_IN_FUTURE') {
        form.setError('dob', { message });
      } else form.setError('root', { message });
    }
  });

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      <Stack gap="sm">
        {errors.root && (
          <Alert color="red" role="alert">
            {errors.root.message}
          </Alert>
        )}
        <TextInput
          label="Child’s name"
          autoComplete="off"
          {...form.register('name')}
          error={errors.name?.message}
        />
        <TextInput
          label="Date of birth"
          type="date"
          {...form.register('dob')}
          error={errors.dob?.message}
        />
        <div>
          <Checkbox
            label="I am their parent or guardian, and I agree to the privacy notice for them"
            {...form.register('agreed')}
            error={errors.agreed?.message}
          />
          <Anchor
            component="button"
            type="button"
            size="sm"
            mt={4}
            onClick={() => {
              setNoticeOpen(true);
            }}
          >
            Read the privacy notice
          </Anchor>
        </div>
        {warning && (
          <Alert color="yellow" role="status">
            {warning} If the other parent already added them, press Cancel.
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {warning ? 'Add anyway' : 'Add child'}
          </Button>
        </Group>
      </Stack>
      <Modal
        opened={noticeOpen}
        onClose={() => {
          setNoticeOpen(false);
        }}
        title="Privacy notice"
        closeButtonProps={{ 'aria-label': 'Close' }}
      >
        <PrivacyNoticeText />
      </Modal>
    </form>
  );
}
