import type { MemberDetail } from '@iwapp/shared';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { memberDetail, server } from '../../test/msw';
import { MemberEditForm } from './MemberEditForm';

const member: MemberDetail = memberDetail({ version: 4 });
const leaderView: MemberDetail = memberDetail({ version: 4, editable: 'all' });

function renderForm(onDone = vi.fn(), who: MemberDetail = member) {
  render(
    <MantineProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemberEditForm member={who} onDone={onDone} />
      </QueryClientProvider>
    </MantineProvider>,
  );
  return onDone;
}

describe('MemberEditForm', () => {
  it('sends only the changed field, with If-Match set to the version being edited', async () => {
    let sent: { body: unknown; ifMatch: string | null } | undefined;
    server.use(
      http.patch('*/api/v1/members/:id', async ({ request }) => {
        sent = { body: await request.json(), ifMatch: request.headers.get('if-match') };
        return HttpResponse.json({ ...member, phoneE164: '+919876543210', version: 5 });
      }),
      http.get('*/api/v1/members', () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    const onDone = renderForm();
    await userEvent.type(screen.getByLabelText('Phone'), '98765 43210');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
    expect(sent).toEqual({ body: { phone: '98765 43210' }, ifMatch: '"4"' });
  });

  it('shows a clear message when someone else saved first (412)', async () => {
    server.use(
      http.patch('*/api/v1/members/:id', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Precondition Failed',
            status: 412,
            code: 'VERSION_MISMATCH',
            requestId: 'r',
          },
          { status: 412 },
        ),
      ),
    );
    renderForm();
    await userEvent.clear(screen.getByLabelText('Locality'));
    await userEvent.type(screen.getByLabelText('Locality'), 'Varthur');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this profile');
  });

  it('validates with the shared rules before sending anything', async () => {
    renderForm(); // no PATCH handler: if the form sent a request, MSW would fail the test
    await userEvent.clear(screen.getByLabelText('Display name'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Required')).toBeInTheDocument();
  });

  it('a member sees only their own fields: no legal name, workplace or notes', () => {
    renderForm();
    expect(screen.getByLabelText('Hometown')).toBeInTheDocument();
    expect(screen.queryByLabelText('Legal name')).toBeNull();
    expect(screen.queryByLabelText('Workplace')).toBeNull();
    expect(screen.queryByLabelText(/^Notes/)).toBeNull();
  });

  it('a leader sees every field, and years go out as numbers', async () => {
    let sent: unknown;
    server.use(
      http.patch('*/api/v1/members/:id', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ ...leaderView, kcSinceYear: 2015, version: 5 });
      }),
      http.get('*/api/v1/members', () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    const onDone = renderForm(vi.fn(), leaderView);
    expect(screen.getByLabelText(/^Notes/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Connected to KC since (year)'), '2015');
    await userEvent.type(screen.getByLabelText(/^Notes/), 'Plays mridanga');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => {
      expect(onDone).toHaveBeenCalled();
    });
    expect(sent).toEqual({ kcSinceYear: 2015, notes: 'Plays mridanga' });
  });

  it('puts a birth-year mismatch under the birth year', async () => {
    server.use(
      http.patch('*/api/v1/members/:id', () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Bad Request',
            status: 400,
            code: 'BIRTH_YEAR_MISMATCH',
            detail: 'The birth year does not match the date of birth.',
            requestId: 'r',
          },
          { status: 400 },
        ),
      ),
    );
    renderForm();
    await userEvent.type(screen.getByLabelText('Birth year'), '1990');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('The birth year does not match the date of birth.'),
    ).toBeInTheDocument();
  });
});
