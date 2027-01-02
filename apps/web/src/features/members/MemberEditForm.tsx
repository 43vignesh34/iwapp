import { UpdateMemberBodySchema, type FieldGroup, type MemberDetail } from '@iwapp/shared';
import {
  Alert,
  Button,
  Group,
  NativeSelect,
  SimpleGrid,
  Stack,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../../lib/api';
import { zodResolver } from '../../lib/zod-resolver';
import { memberKeys, updateMember } from './api';
import { GuardianPicker } from './GuardianPicker';

const optional = (max: number) => z.string().trim().max(max);
const yearOrEmpty = z.union([z.literal(''), z.string().regex(/^\d{4}$/, 'A 4-digit year')]);

/** What the form holds: plain strings, '' meaning "empty". Converted to the API's body below. */
const FormSchema = z.object({
  legalName: z.string().trim().min(1, 'Required').max(100),
  displayName: z.string().trim().min(1, 'Required').max(100),
  initiatedName: optional(100),
  locality: z.string().trim().min(1, 'Required').max(100),
  email: z.union([z.literal(''), z.email('Enter a valid email')]),
  phone: z.union([z.literal(''), z.string().trim().min(7, 'Too short').max(25)]),
  whatsapp: z.union([z.literal(''), z.string().trim().min(7, 'Too short').max(25)]),
  gender: z.enum(['', 'male', 'female']),
  dob: z.union([z.literal(''), z.iso.date('Pick a date')]),
  birthYear: yearOrEmpty,
  hometown: optional(100),
  workplace: optional(100),
  kcSinceYear: yearOrEmpty,
  notes: optional(2000),
  guardianPersonId: z.string(),
});
type FormValues = z.infer<typeof FormSchema>;
type Field = keyof FormValues;

const YEARS: Field[] = ['birthYear', 'kcSinceYear'];

/** API error codes, shown under the field they're about. */
const FIELD_FOR_CODE: Record<string, Field> = {
  INVALID_PHONE: 'phone',
  INVALID_WHATSAPP: 'whatsapp',
  DOB_IN_FUTURE: 'dob',
  NOT_A_CHILD: 'dob',
  YEAR_IN_FUTURE: 'birthYear',
  BIRTH_YEAR_MISMATCH: 'birthYear',
};

/**
 * Edits a profile. Shows only what the viewer may change (`editable`, ADR 0020): a member their
 * own contact and personal fields, a leader in scope or an admin everything. Sends only the
 * fields that changed, with If-Match, so a concurrent edit is reported (412), not overwritten.
 */
export function MemberEditForm({ member, onDone }: { member: MemberDetail; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [conflict, setConflict] = useState(false);
  const all = member.editable === 'all';
  const shown = (group: FieldGroup) => !member.hidden.includes(group);
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      legalName: member.legalName,
      displayName: member.displayName,
      initiatedName: member.initiatedName ?? '',
      locality: member.locality,
      email: member.email ?? '',
      phone: member.phoneE164 ?? '',
      whatsapp: member.whatsappE164 ?? '',
      gender: member.gender ?? '',
      dob: member.dob ?? '',
      birthYear: member.birthYear ? String(member.birthYear) : '',
      hometown: member.hometown ?? '',
      workplace: member.workplace ?? '',
      kcSinceYear: member.kcSinceYear ? String(member.kcSinceYear) : '',
      notes: member.notes ?? '',
      guardianPersonId: member.guardian?.id ?? '',
    },
  });
  const { errors, isSubmitting, dirtyFields } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setConflict(false);
    const changes: Record<string, string | number | null> = {};
    for (const key of Object.keys(dirtyFields) as Field[]) {
      const value = values[key].trim();
      changes[key] = value === '' ? null : YEARS.includes(key) ? Number(value) : value;
    }
    const body = UpdateMemberBodySchema.safeParse(changes);
    if (!body.success) {
      onDone(); // nothing changed
      return;
    }
    try {
      await updateMember(queryClient, member, body.data);
      onDone();
    } catch (error) {
      const field =
        error instanceof ApiError && error.code ? FIELD_FOR_CODE[error.code] : undefined;
      if (error instanceof ApiError && error.code === 'VERSION_MISMATCH') setConflict(true);
      else if (field && error instanceof Error) form.setError(field, { message: error.message });
      else
        form.setError('root', { message: error instanceof Error ? error.message : 'Save failed' });
    }
  });

  const text = (name: Field, label: string, extra: Record<string, unknown> = {}) => (
    <TextInput label={label} {...form.register(name)} error={errors[name]?.message} {...extra} />
  );

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      <Stack>
        {conflict && (
          <Alert color="yellow" title="Someone else changed this profile" role="alert">
            Your changes were not saved.{' '}
            <Button
              variant="subtle"
              size="compact-sm"
              onClick={() =>
                void queryClient
                  .invalidateQueries({ queryKey: memberKeys.detail(member.id) })
                  .then(onDone)
              }
            >
              Load the latest version
            </Button>
          </Alert>
        )}
        {errors.root && (
          <Alert color="red" role="alert">
            {errors.root.message}
          </Alert>
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          {all && text('legalName', 'Legal name')}
          {text('displayName', 'Display name')}
          {all && shown('spiritual') && text('initiatedName', 'Initiated name')}
          {text('locality', 'Locality')}
          {/* Groups the member hid from this viewer aren't offered (the API refuses them). */}
          {shown('contact') && text('email', 'Email', { type: 'email', autoComplete: 'email' })}
          {shown('contact') &&
            text('phone', 'Phone', {
              type: 'tel',
              autoComplete: 'tel',
              description: 'Any format, e.g. 98765 43210',
            })}
          {shown('contact') && text('whatsapp', 'WhatsApp', { type: 'tel' })}
          {shown('personal') && (
            <NativeSelect
              label="Gender"
              data={[
                { value: '', label: 'Not recorded' },
                { value: 'male', label: 'Male' },
                { value: 'female', label: 'Female' },
              ]}
              {...form.register('gender')}
            />
          )}
          {shown('personal') && text('dob', 'Date of birth', { type: 'date' })}
          {shown('personal') &&
            text('birthYear', 'Birth year', {
              inputMode: 'numeric',
              description: 'Only if the exact date isn’t known',
            })}
          {shown('personal') && text('hometown', 'Hometown')}
          {all && shown('work') && text('workplace', 'Workplace')}
          {all &&
            shown('spiritual') &&
            text('kcSinceYear', 'Connected to KC since (year)', { inputMode: 'numeric' })}
        </SimpleGrid>
        {all && member.isMinor && (
          <GuardianPicker
            current={member.guardian}
            value={form.watch('guardianPersonId')}
            onChange={(id) => {
              form.setValue('guardianPersonId', id, { shouldDirty: true });
            }}
            excludeId={member.id}
          />
        )}
        {all && !member.hidden.includes('notes') && (
          <Textarea
            label="Notes"
            description="Visible to this member and their leaders"
            rows={3}
            {...form.register('notes')}
            error={errors.notes?.message}
          />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Save
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
