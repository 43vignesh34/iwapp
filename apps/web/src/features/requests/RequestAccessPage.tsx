import type { ApplicantState } from '@iwapp/shared';
import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  NativeSelect,
  Paper,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '../../lib/api';
import { zodResolver } from '../../lib/zod-resolver';
import { BrandFooter } from '../brand/BrandFooter';
import { BrandLogo } from '../brand/BrandLogo';
import { MantraStrip } from '../brand/MantraStrip';
import classes from '../brand/brand.module.css';
import { PrivacyNoticeText } from '../members/PrivacyNoticePage';
import { applicantQuery, requestKeys, submitRequest, withdrawRequest } from './api';

const FormSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(100),
  locality: z.string().trim().min(1, 'Enter your area').max(100),
  unitId: z.string(),
  agreed: z.boolean().refine((v) => v, 'You need to agree before you can ask for access'),
});
type FormValues = z.infer<typeof FormSchema>;

function RequestForm({ applicant }: { applicant: ApplicantState }) {
  const queryClient = useQueryClient();
  const [noticeOpen, setNoticeOpen] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { name: '', locality: '', unitId: '', agreed: false },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ name, locality, unitId }) => {
    try {
      await submitRequest({ name, locality, agreed: true, ...(unitId ? { unitId } : {}) });
      await queryClient.invalidateQueries({ queryKey: requestKeys.applicant });
    } catch (error) {
      // Sent twice, or approved meanwhile: the page shows where they stand now.
      if (error instanceof ApiError && error.status === 409) {
        await queryClient.invalidateQueries({ queryKey: requestKeys.applicant });
        return;
      }
      const expired = error instanceof ApiError && error.status === 401;
      form.setError('root', {
        message: expired
          ? 'That took a while, so please sign in with Google again.'
          : error instanceof Error
            ? error.message
            : 'Something went wrong',
      });
    }
  });

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate>
      <Stack>
        <Text>
          <b>{applicant.email}</b> doesn&apos;t have access yet. Ask for it here, and a leader or an
          admin will answer.
        </Text>
        {errors.root && (
          <Alert color="red" role="alert">
            {errors.root.message}
          </Alert>
        )}
        <TextInput
          label="Your name"
          autoComplete="name"
          {...form.register('name')}
          error={errors.name?.message}
        />
        <TextInput
          label="Area you live in"
          placeholder="e.g. Hoodi"
          {...form.register('locality')}
          error={errors.locality?.message}
        />
        <NativeSelect
          label="Bhakti Vriksha you attend"
          description="Optional. Its leaders can then answer your request."
          data={[
            { value: '', label: 'None, or not sure' },
            ...applicant.bhaktiVrikshas.map((bv) => ({ value: bv.id, label: bv.name })),
          ]}
          {...form.register('unitId')}
        />
        <div>
          <Checkbox
            label="I agree to the privacy notice"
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
        <Button type="submit" loading={isSubmitting}>
          Ask for access
        </Button>
      </Stack>
      <Modal
        opened={noticeOpen}
        onClose={() => {
          setNoticeOpen(false);
        }}
        title="Privacy notice"
        closeButtonProps={{ 'aria-label': 'Close' }}
        size="lg"
      >
        <PrivacyNoticeText />
      </Modal>
    </form>
  );
}

function Pending({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function withdraw() {
    setPending(true);
    setError(null);
    try {
      await withdrawRequest();
    } catch (e) {
      // 404: answered a moment ago. Either way, show where they stand now.
      if (!(e instanceof ApiError && e.status === 404)) {
        setError(e instanceof Error ? e.message : 'Something went wrong');
      }
    }
    await queryClient.invalidateQueries({ queryKey: requestKeys.applicant });
    setPending(false);
  }

  return (
    <Stack>
      <Text role="status">
        <b>Your request is pending.</b> Once a leader or an admin approves it, sign in with {email}{' '}
        to get in.
      </Text>
      {error && (
        <Alert color="red" role="alert">
          {error}
        </Alert>
      )}
      <Group>
        <Button variant="default" loading={pending} onClick={() => void withdraw()}>
          Withdraw my request
        </Button>
      </Group>
    </Stack>
  );
}

function Body() {
  const applicant = useQuery(applicantQuery);
  if (applicant.isPending) return <Loader aria-label="Loading" />;
  if (applicant.error) {
    const signedOut = applicant.error instanceof ApiError && applicant.error.status === 401;
    return signedOut ? (
      <Text>Sign in with Google first, so we know who is asking.</Text>
    ) : (
      <Alert color="red" role="alert" title="Could not load">
        {applicant.error.message}
      </Alert>
    );
  }
  switch (applicant.data.status) {
    case 'pending':
      return <Pending email={applicant.data.email} />;
    case 'has_login':
      return <Text role="status">You have access now. Sign in to open the app.</Text>;
    case 'none':
      return <RequestForm applicant={applicant.data} />;
  }
}

/**
 * Where someone with no login lands after Google confirms who they are (ADR 0025, 0028). Outside
 * the signed-in app: nothing here may call an API that needs a session.
 */
export function RequestAccessPage() {
  return (
    <div className={classes.signInPage}>
      <MantraStrip />
      <main style={{ flex: 1, padding: 'var(--mantine-spacing-md)' }}>
        <Paper withBorder shadow="sm" p={{ base: 'lg', xs: 'xl' }} maw={480} mx="auto">
          <Stack>
            <Group justify="center">
              <BrandLogo height={72} />
            </Group>
            <Title order={1} size="h2" ta="center">
              Ask for access
            </Title>
            <Body />
            <Anchor size="sm" renderRoot={(props) => <Link to="/sign-in" {...props} />}>
              Back to sign-in
            </Anchor>
          </Stack>
        </Paper>
      </main>
      <BrandFooter />
    </div>
  );
}
