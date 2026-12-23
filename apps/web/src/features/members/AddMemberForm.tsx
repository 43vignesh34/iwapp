import type { CreateMemberBody } from '@iwapp/shared';
import {
  Alert,
  Button,
  Group,
  NativeSelect,
  SimpleGrid,
  Stack,
  TextInput,
  Title,
} from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../../lib/api';
import { zodResolver } from '../../lib/zod-resolver';
import { unitsQuery } from '../units/api';
import { createMember } from './api';

const FormSchema = z.object({
  legalName: z.string().trim().min(1, 'Required').max(100),
  displayName: z.string().trim().min(1, 'Required').max(100),
  locality: z.string().trim().min(1, 'Required').max(100),
  phone: z.union([z.literal(''), z.string().trim().min(7, 'Too short').max(25)]),
  email: z.union([z.literal(''), z.email('Enter a valid email')]),
  unitId: z.string(),
});
type FormValues = z.infer<typeof FormSchema>;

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
        <Group justify="flex-end">
          <Button type="submit" loading={isSubmitting}>
            Add member
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
