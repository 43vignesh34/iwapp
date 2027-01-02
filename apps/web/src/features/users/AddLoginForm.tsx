import type { InviteUserBody, MemberDetail } from '@iwapp/shared';
import { Alert, Button, Checkbox, Group, Stack, TextInput } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../../lib/api';
import { zodResolver } from '../../lib/zod-resolver';
import { useMe } from '../auth/api';
import { addLogin, loginKey } from './api';

const FormSchema = z.object({
  email: z.email('Enter a valid email'),
  isAdmin: z.boolean(),
});
type FormValues = z.infer<typeof FormSchema>;

/**
 * Lets a member sign in (ADR 0017), on their profile (ADR 0030). Only admins see the Admin
 * checkbox; the API checks that too.
 */
export function AddLoginForm({
  member,
  onAdded,
  onCancel,
}: {
  member: MemberDetail;
  onAdded: () => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const canGrantAdmin = me?.capabilities.includes('users.grantAdmin') === true;
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    // Their contact email is a good guess. Empty if they have none, or hide it from you.
    defaultValues: { email: member.email ?? '', isAdmin: false },
  });
  const { errors, isSubmitting } = form.formState;

  // One Idempotency-Key per distinct add (ADR 0019): pressing Add login again with the same
  // values (a retry after a lost answer, or a double click) reuses it, so the login is added
  // once. Change anything and it's a different request, so it gets a new key.
  const attempt = useRef<{ body: string; key: string } | null>(null);
  function keyFor(body: InviteUserBody): string {
    const json = JSON.stringify(body);
    if (attempt.current?.body !== json) attempt.current = { body: json, key: crypto.randomUUID() };
    return attempt.current.key;
  }

  const onSubmit = form.handleSubmit(async (values) => {
    const body: InviteUserBody = {
      personId: member.id,
      email: values.email.trim().toLowerCase(),
      isAdmin: canGrantAdmin && values.isAdmin,
    };
    try {
      await addLogin(queryClient, body, keyFor(body));
      onAdded();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'EMAIL_TAKEN')
        form.setError('email', { message: 'Another login already uses this email.' });
      else if (error instanceof ApiError && error.code === 'PERSON_HAS_ACCOUNT')
        // Someone else added it meanwhile: show theirs instead of this form.
        await queryClient.invalidateQueries({ queryKey: loginKey(member.id) });
      else if (error instanceof ApiError && error.status === 403)
        form.setError('root', { message: 'You can only add logins for members in your units.' });
      else
        form.setError('root', { message: error instanceof Error ? error.message : 'Save failed' });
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
          label="Login email"
          description="The Google account they will sign in with. Any address works."
          type="email"
          autoComplete="off"
          {...form.register('email')}
          error={errors.email?.message}
        />
        {canGrantAdmin && (
          <Checkbox
            label="Admin"
            description="Admins can see and change everything, and add other admins."
            {...form.register('isAdmin')}
          />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Add login
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
