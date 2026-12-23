import type { InviteUserBody, MemberSummary } from '@iwapp/shared';
import { Alert, Button, Checkbox, Group, Select, Stack, TextInput, Title } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../../lib/api';
import { zodResolver } from '../../lib/zod-resolver';
import { useMe } from '../auth/api';
import { memberQuery, membersListQuery } from '../members/api';
import { addUser } from './api';

const FormSchema = z.object({
  personId: z.string().min(1, 'Pick a member'),
  email: z.email('Enter a valid email'),
  isAdmin: z.boolean(),
});
type FormValues = z.infer<typeof FormSchema>;

/** "Radha (Dwarka Bhakti Vriksha)": the BV, or the unit they lead, so namesakes can be told apart. */
const labelOf = (m: MemberSummary) => {
  const unit = m.bhaktiVriksha ?? m.leads?.name;
  return unit ? `${m.displayName} (${unit})` : m.displayName;
};

/** Error codes from POST /users, shown next to the field they're about (spec §6). */
const FIELD_ERRORS: Record<string, { field: 'email' | 'personId'; message: string }> = {
  EMAIL_TAKEN: { field: 'email', message: 'Another user already has this email.' },
  PERSON_HAS_ACCOUNT: { field: 'personId', message: 'This member already has a login.' },
  PERSON_NOT_FOUND: { field: 'personId', message: 'This member no longer exists. Pick again.' },
};

/**
 * Lets a member sign in (ADR 0017). Leaders pick from their own scope, because the member search
 * is the scoped GET /members; only admins see the Admin checkbox. The API checks both anyway.
 */
export function AddUserForm({ onAdded }: { onAdded: (userId: string) => void }) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const canGrantAdmin = me?.capabilities.includes('users.grantAdmin') === true;

  // The member picker searches the API as you type; the picked member stays in its options.
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 300);
  const members = useInfiniteQuery(membersListQuery(q));
  const [picked, setPicked] = useState<MemberSummary | null>(null);
  const found = members.data?.pages.flatMap((p) => p.items) ?? [];
  const options = [...(picked ? [picked] : []), ...found.filter((m) => m.id !== picked?.id)];

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { personId: '', email: '', isAdmin: false },
  });
  const { errors, isSubmitting } = form.formState;

  // One Idempotency-Key per distinct add (ADR 0019): pressing Add user again with the same
  // values (a retry after a lost answer, or a double click) reuses it, so the login is added
  // once. Change anything and it's a different request, so it gets a new key.
  const attempt = useRef<{ body: string; key: string } | null>(null);
  function keyFor(body: InviteUserBody): string {
    const json = JSON.stringify(body);
    if (attempt.current?.body !== json) attempt.current = { body: json, key: crypto.randomUUID() };
    return attempt.current.key;
  }

  /** Prefill the login email from the member's contact email, unless you've typed one. */
  async function prefillEmail(personId: string) {
    if (form.getFieldState('email').isDirty) return;
    try {
      const detail = await queryClient.query(memberQuery(personId));
      if (!form.getFieldState('email').isDirty) form.setValue('email', detail.email ?? '');
    } catch {
      // No prefill is fine: the field just stays empty.
    }
  }

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const body: InviteUserBody = {
        personId: values.personId,
        email: values.email.trim().toLowerCase(),
        isAdmin: canGrantAdmin && values.isAdmin,
      };
      const user = await addUser(queryClient, body, keyFor(body));
      onAdded(user.id);
    } catch (error) {
      const mapped = error instanceof ApiError && error.code ? FIELD_ERRORS[error.code] : undefined;
      if (mapped) form.setError(mapped.field, { message: mapped.message });
      else if (error instanceof ApiError && error.status === 403)
        form.setError('root', { message: 'You can only add logins for members in your units.' });
      else if (error instanceof ApiError && error.problem?.errors?.length) {
        for (const e of error.problem.errors) {
          const field = e.path.replace(/^\//, '');
          if (field === 'email' || field === 'personId')
            form.setError(field, { message: e.message });
        }
      } else
        form.setError('root', { message: error instanceof Error ? error.message : 'Save failed' });
    }
  });

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      <Stack maw={480}>
        <Title order={2}>Add user</Title>
        {errors.root && (
          <Alert color="red" role="alert">
            {errors.root.message}
          </Alert>
        )}
        <Controller
          control={form.control}
          name="personId"
          render={({ field }) => (
            <Select
              label="Member"
              description="Search by name"
              placeholder="Start typing a name"
              searchable
              // The API already filtered by name; don't filter again by the label.
              filter={({ options: all }) => all}
              data={options.map((m) => ({ value: m.id, label: labelOf(m) }))}
              searchValue={search}
              onSearchChange={setSearch}
              value={field.value || null}
              onChange={(value) => {
                field.onChange(value ?? '');
                setPicked(options.find((m) => m.id === value) ?? null);
                if (value) void prefillEmail(value);
              }}
              onBlur={field.onBlur}
              nothingFoundMessage={members.isFetching ? 'Searching…' : 'No members found'}
              error={errors.personId?.message}
            />
          )}
        />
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
          <Button type="submit" loading={isSubmitting}>
            Add user
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
