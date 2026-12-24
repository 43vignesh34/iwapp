import type { MemberDetail } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, memberDetail, server } from '../../test/msw';

const SELF_ID = '0193a000-0000-7000-8000-000000000002'; // meAs() person id
const OTHER_ID = '0193a000-0000-7000-8000-000000000009';
const memberMe = meAs(['profile.view', 'units.view']);
const leader = meAs(['profile.view', 'members.view', 'units.view'], {});
leader.person = { id: '0193a000-0000-7000-8000-000000000003', displayName: 'Leader' };

/** One profile whose consent and visibility change as the POST/PUT calls arrive. */
function profileApi(start: MemberDetail, calls: { url: string; body: unknown }[] = []) {
  let current = start;
  return [
    http.get('*/api/v1/members/:id', () => HttpResponse.json(current)),
    http.post('*/api/v1/members/:id/consent', async ({ request }) => {
      const body = (await request.json()) as { method: 'self' | 'paper' };
      calls.push({ url: 'consent', body });
      current = {
        ...current,
        consent: {
          status: 'given',
          method: body.method,
          noticeVersion: 'v1',
          grantedAt: '2026-12-23T10:00:00.000Z',
          withdrawnAt: null,
        },
      };
      return HttpResponse.json(current);
    }),
    http.put('*/api/v1/members/:id/visibility', async ({ request }) => {
      const body = await request.json();
      calls.push({ url: 'visibility', body });
      current = { ...current, visibility: { ...current.visibility, ...(body as object) } };
      return HttpResponse.json(current);
    }),
  ];
}
const renderAt = (path: string) =>
  render(<App history={createMemoryHistory({ initialEntries: [path] })} />);

describe('Privacy and consent on a profile (ADR 0023, 0024)', () => {
  it('a member reads the notice and consents online', async () => {
    const calls: { url: string; body: unknown }[] = [];
    server.use(handlers.me(memberMe), ...profileApi(memberDetail(), calls));
    renderAt('/profile');
    expect(await screen.findByText('No consent recorded')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Read the notice and consent' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'Privacy notice' })).getByRole('button', {
        name: 'I agree',
      }),
    );
    expect(await screen.findByText(/Consent given .* \(online\)/)).toBeInTheDocument();
    expect(calls).toEqual([{ url: 'consent', body: { method: 'self' } }]);
  });

  it('a leader records consent from a paper form, and can’t change visibility', async () => {
    const calls: { url: string; body: unknown }[] = [];
    server.use(
      handlers.me(leader),
      ...profileApi(memberDetail({ id: OTHER_ID, editable: 'all' }), calls),
    );
    renderAt(`/members/${OTHER_ID}`);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Record consent from a paper form' }),
    );
    expect(await screen.findByText(/paper form/)).toBeInTheDocument();
    expect(calls).toEqual([{ url: 'consent', body: { method: 'paper' } }]);
    expect(screen.queryByText(/Who can see/)).toBeNull();
  });

  it('a member chooses who sees their contact details', async () => {
    const calls: { url: string; body: unknown }[] = [];
    server.use(handlers.me(memberMe), ...profileApi(memberDetail({ id: SELF_ID }), calls));
    renderAt('/profile');
    await userEvent.selectOptions(await screen.findByLabelText(/^Contact/), 'admins');
    await userEvent.click(screen.getByRole('button', { name: 'Save choices' }));
    await screen.findByRole('button', { name: 'Save choices' });
    expect(calls[0]).toEqual({
      url: 'visibility',
      body: { contact: 'admins', personal: 'leaders', work: 'leaders', spiritual: 'leaders' },
    });
  });

  it('says "Hidden by the member", and the edit form doesn’t offer hidden fields', async () => {
    server.use(
      handlers.me(leader),
      ...profileApi(memberDetail({ id: OTHER_ID, editable: 'all', hidden: ['contact'] })),
    );
    renderAt(`/members/${OTHER_ID}`);
    expect(await screen.findAllByText('Hidden by the member')).toHaveLength(3); // email, phone, WhatsApp
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByLabelText(/^Phone/)).toBeNull();
    expect(screen.getByLabelText('Hometown')).toBeInTheDocument();
  });

  it('flags a minor with no guardian, and offers the guardian picker when editing', async () => {
    server.use(
      handlers.me(leader),
      ...profileApi(memberDetail({ id: OTHER_ID, editable: 'all', isMinor: true, guardian: null })),
      http.get('*/api/v1/members', () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    renderAt(`/members/${OTHER_ID}`);
    expect(await screen.findByText('Minor')).toBeInTheDocument();
    expect(screen.getByText('Under 18 with no guardian linked yet.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(await screen.findByRole('combobox', { name: 'Guardian' })).toBeInTheDocument();
  });
});
