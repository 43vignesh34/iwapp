import {
  CreateUnitBodySchema,
  UnitKindSchema,
  type CreateUnitBody,
  type UnitKind,
} from '@iwapp/shared';
import { Alert, Button, Group, NativeSelect, Stack, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../../lib/api';
import { zodResolver } from '../../lib/zod-resolver';
import { createUnit, unitsQuery } from './api';
import { LeaderPicker } from './LeaderPicker';
import { KIND_LABEL, LEADER_TITLE } from './titles';

/** The kind of unit each kind sits in. */
const PARENT_KIND: Record<UnitKind, UnitKind | null> = {
  circle: null,
  sector: 'circle',
  bhakti_vriksha: 'sector',
};

const FormSchema = z
  .object({
    kind: UnitKindSchema,
    name: CreateUnitBodySchema.shape.name,
    parentId: z.string(),
    leaderId: z.string().min(1, 'Choose a leader'),
  })
  .refine((v) => v.kind === 'circle' || v.parentId !== '', {
    path: ['parentId'],
    message: 'Choose where it belongs',
  });
type FormValues = z.infer<typeof FormSchema>;

/** API error codes, shown under the field they're about. */
const FIELD_FOR_CODE: Record<string, keyof FormValues> = {
  UNIT_NAME_TAKEN: 'name',
  PARENT_NOT_FOUND: 'parentId',
  WRONG_PARENT_KIND: 'parentId',
  PERSON_NOT_FOUND: 'leaderId',
  LEADER_ARCHIVED: 'leaderId',
  LEADER_LOGIN_DISABLED: 'leaderId',
  LEADER_NEVER_SIGNED_IN: 'leaderId',
  ALREADY_LEADS: 'leaderId',
};

/** Creates a unit together with its first leader (journey 1, ADR 0026). */
export function AddUnitForm({ onAdded }: { onAdded: (id: string) => void }) {
  const queryClient = useQueryClient();
  const units = useQuery(unitsQuery);
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { kind: 'bhakti_vriksha', name: '', parentId: '', leaderId: '' },
  });
  const { errors, isSubmitting } = form.formState;
  const kind = useWatch({ control: form.control, name: 'kind' });
  const parentKind = PARENT_KIND[kind];

  // One Idempotency-Key per distinct add (ADR 0019): the same values again reuse it.
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const keyFor = (body: CreateUnitBody) => {
    const json = JSON.stringify(body);
    if (attempt.current?.body !== json) attempt.current = { body: json, key: crypto.randomUUID() };
    return attempt.current.key;
  };

  const onSubmit = form.handleSubmit(async ({ parentId, ...v }) => {
    const body: CreateUnitBody = { ...v, ...(v.kind === 'circle' ? {} : { parentId }) };
    try {
      const unit = await createUnit(body, keyFor(body));
      // The new leader may have left another BV, so member lists are out of date too.
      await queryClient.invalidateQueries();
      onAdded(unit.id);
    } catch (error) {
      const field =
        error instanceof ApiError && error.code ? FIELD_FOR_CODE[error.code] : undefined;
      form.setError(field ?? 'root', {
        message: error instanceof Error ? error.message : 'Save failed',
      });
    }
  });

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      <Stack maw={480}>
        <Title order={2}>Add unit</Title>
        {errors.root && (
          <Alert color="red" role="alert">
            {errors.root.message}
          </Alert>
        )}
        <NativeSelect
          label="Kind"
          data={UnitKindSchema.options.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          {...form.register('kind', {
            // Who may lead, and where it belongs, both depend on the kind.
            onChange: () => {
              form.setValue('parentId', '');
              form.setValue('leaderId', '');
            },
          })}
        />
        <TextInput label="Name" {...form.register('name')} error={errors.name?.message} />
        {parentKind && (
          <NativeSelect
            label={KIND_LABEL[parentKind]}
            data={[
              { value: '', label: 'Choose…' },
              ...(units.data?.items ?? [])
                .filter((u) => u.kind === parentKind)
                .map((u) => ({ value: u.id, label: u.name })),
            ]}
            {...form.register('parentId')}
            error={errors.parentId?.message}
          />
        )}
        <Controller
          control={form.control}
          name="leaderId"
          render={({ field }) => (
            <LeaderPicker
              key={kind}
              kind={kind}
              label={LEADER_TITLE[kind]}
              value={field.value}
              onChange={field.onChange}
              error={errors.leaderId?.message}
            />
          )}
        />
        <Group justify="flex-end">
          <Button type="submit" loading={isSubmitting}>
            Add unit
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
