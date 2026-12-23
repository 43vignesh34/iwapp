import type { CreateMemberBody, DuplicatesResponse } from '@iwapp/shared';
import {
  Alert,
  Anchor,
  Button,
  Group,
  List,
  NativeSelect,
  SimpleGrid,
  Stack,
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
import { unitsQuery } from '../units/api';
import { createMember, findDuplicates } from './api';

const FormSchema = z.object({
  legalName: z.string().trim().min(1, 'Required').max(100),
  displayName: z.string().trim().min(1, 'Required').max(100),
  locality: z.string().trim().min(1, 'Required').max(100),
  phone: z.union([z.literal(''), z.string().trim().min(7, 'Too short').max(25)]),
  email: z.union([z.literal(''), z.email('Enter a valid email')]),
  unitId: z.string(),
});
type FormValues = z.infer<typeof FormSchema>;

const REASON = { phone: 'phone number', email: 'email', name: 'name' } as const;

/** API error codes, shown under the field they're about. */
const FIELD_FOR_CODE: Record<string, keyof FormValues> = {
  INVALID_PHONE: 'phone',
  UNIT_REQUIRED: 'unitId',
  UNIT_NOT_A_BV: 'unitId',
  UNIT_NOT_FOUND: 'unitId',
};

/**
 * Adds a member (ADR 0021). Leaders add into a Bhakti Vriksha they lead: with just one, they can
 * leave "Bhakti Vriksha" empty. Admins may leave it empty for someone in no unit. The rest of the
 * profile is filled in afterwards on the profile page.
 */
export function AddMemberForm({ onAdded }: { onAdded: (id: string) => void }) {
  const queryClient = useQueryClient();
  const units = useQuery(unitsQuery);
  const bvs = (units.data?.items ?? []).filter((u) => u.kind === 'bhakti_vriksha');
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      legalName: '',
      displayName: '',
      locality: '',
      phone: '',
      email: '',
      unitId: '',
    },
  });
  const { errors, isSubmitting } = form.formState;

  // Duplicate check (ADR 0022): before the first save of these details, look for likely
  // duplicates; if there are any, show them and save only when the adder says "Add anyway".
  const [dupes, setDupes] = useState<DuplicatesResponse['items']>([]);
  const checkedFor = useRef<string | null>(null);

  // One Idempotency-Key per distinct add (ADR 0019): the same values again reuse it.
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const keyFor = (body: CreateMemberBody) => {
    const json = JSON.stringify(body);
    if (attempt.current?.body !== json) attempt.current = { body: json, key: crypto.randomUUID() };
    return attempt.current.key;
  };

  const onSubmit = form.handleSubmit(async (v) => {
    const body: CreateMemberBody = {
      legalName: v.legalName,
      displayName: v.displayName,
      locality: v.locality,
      ...(v.phone ? { phone: v.phone } : {}),
      ...(v.email ? { email: v.email.toLowerCase() } : {}),
      ...(v.unitId ? { unitId: v.unitId } : {}),
    };
    const probe = {
      legalName: body.legalName,
      phone: body.phone ?? undefined,
      email: body.email ?? undefined,
    };
    const probeKey = JSON.stringify(probe);
    if (checkedFor.current !== probeKey) {
      checkedFor.current = probeKey;
      try {
        const found = (await findDuplicates(probe)).items;
        setDupes(found);
        if (found.length > 0) return; // show the warning; "Add anyway" submits again
      } catch {
        // The check is a help, not a gate: if it fails, carry on and save.
      }
    }
    try {
      const created = await createMember(queryClient, body, keyFor(body));
      onAdded(created.id);
    } catch (error) {
      const field =
        error instanceof ApiError && error.code ? FIELD_FOR_CODE[error.code] : undefined;
      if (field && error instanceof Error) form.setError(field, { message: error.message });
      else if (error instanceof ApiError && error.status === 403)
        form.setError('unitId', {
          message: 'You can only add people to a Bhakti Vriksha you lead.',
        });
      else
        form.setError('root', { message: error instanceof Error ? error.message : 'Save failed' });
    }
  });

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      <Stack maw={640}>
        <Title order={2}>Add member</Title>
        {errors.root && (
          <Alert color="red" role="alert">
            {errors.root.message}
          </Alert>
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput
            label="Legal name"
            {...form.register('legalName')}
            error={errors.legalName?.message}
          />
          <TextInput
            label="Display name"
            description="What people call them"
            {...form.register('displayName')}
            error={errors.displayName?.message}
          />
          <TextInput
            label="Locality"
            {...form.register('locality')}
            error={errors.locality?.message}
          />
          <TextInput
            label="Phone"
            type="tel"
            description="Optional. Any format, e.g. 98765 43210"
            {...form.register('phone')}
            error={errors.phone?.message}
          />
          <TextInput
            label="Email"
            type="email"
            description="Optional"
            {...form.register('email')}
            error={errors.email?.message}
          />
          <NativeSelect
            label="Bhakti Vriksha"
            description="Leave empty to use your own BV"
            data={[{ value: '', label: '—' }, ...bvs.map((u) => ({ value: u.id, label: u.name }))]}
            {...form.register('unitId')}
            error={errors.unitId?.message}
          />
        </SimpleGrid>
        {dupes.length > 0 && (
          // No `title`: Mantine colours a light Alert's title in a shade that fails contrast (axe).
          <Alert color="yellow" role="status">
            <strong>This person may already be here.</strong>
            <List size="sm" spacing={4}>
              {dupes.map((d) => (
                <List.Item key={d.id}>
                  {d.canOpen ? (
                    <Anchor
                      renderRoot={(props) => (
                        <Link to="/members/$id" params={{ id: d.id }} {...props} />
                      )}
                    >
                      {d.displayName}
                    </Anchor>
                  ) : (
                    d.displayName
                  )}
                  {d.bhaktiVriksha ? `, ${d.bhaktiVriksha}` : ''} · same {REASON[d.reason]}
                  {d.archived ? ' (archived)' : ''}
                </List.Item>
              ))}
            </List>
          </Alert>
        )}
        <Group justify="flex-end">
          <Button type="submit" loading={isSubmitting}>
            {dupes.length > 0 ? 'Add anyway' : 'Add member'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
