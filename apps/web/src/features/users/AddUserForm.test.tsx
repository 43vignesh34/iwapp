import type { MemberDetail, MemberListResponse, UserDetail } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, server } from '../../test/msw';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const RADHA_MEMBER: MemberListResponse['items'][number] = {
  id: id(20),
  displayName: 'Radha',
  legalName: 'Radha Krishnan',
  locality: 'Hoodi',
  status: 'active',
  bhaktiVriksha: 'Dwarka Bhakti Vriksha',
  leads: null,
};
const RADHA_DETAIL: MemberDetail = {
  id: id(20),
  legalName: 'Radha Krishnan',
  displayName: 'Radha',
  locality: 'Hoodi',
  email: 'radha.k@yahoo.com',
  phoneE164: null,
  status: 'active',
  units: [],
  version: 1,
};
const ADDED: UserDetail = {
  id: id(30),
  personId: id(20),
  displayName: 'Radha',
  email: 'radha.k@yahoo.com',
  isAdmin: false,
  status: 'invited',
  lastLoginAt: null,
  createdAt: '2026-12-21T10:00:00.000Z',
  locality: 'Hoodi',
  version: 1,
};
const leader = meAs(['profile.view', 'members.view', 'units.view', 'users.manage']);
const admin = meAs(
  ['profile.view', 'members.view', 'units.view', 'users.manage', 'users.grantAdmin'],
  { isAdmin: true },
);
const problem = (status: number, code: string) =>
  HttpResponse.json({ type: 'about:blank', title: code, status, code, requestId: 'r' }, { status });

/** The member search and profile the picker uses, plus whatever POST /users should answer. */
function api(post: (body: unknown) => Response, sent: unknown[] = []) {
  return [
    http.get('*/api/v1/members', () =>
      HttpResponse.json({ items: [RADHA_MEMBER], nextCursor: null }),
    ),
    http.get('*/api/v1/members/:id', () => HttpResponse.json(RADHA_DETAIL)),
    http.post('*/api/v1/users', async ({ request }) => {
      const body = await request.json();
      sent.push(body);
      return post(body);
    }),
    http.get('*/api/v1/users/:id', () => HttpResponse.json(ADDED)),
  ];
}

function renderForm() {
  const history = createMemoryHistory({ initialEntries: ['/admin/users/new'] });
  render(<App history={history} />);
  return history;
}

async function pickRadha() {
  // A searchable picker is a combobox in ARIA, not a plain textbox.
  await userEvent.click(await screen.findByRole('combobox', { name: 'Member' }));
  // hidden: true because Mantine's dropdown fades in, and jsdom never finishes the transition,
  // so the options count as hidden even though they are rendered and clickable.
  await userEvent.click(
    await screen.findByRole('option', { name: 'Radha (Dwarka Bhakti Vriksha)', hidden: true }),
  );
}

describe('Add user', () => {
  it('a leader picks a member, gets the email prefilled, and lands on the new login', async () => {
    const sent: unknown[] = [];
    server.use(handlers.me(leader), ...api(() => HttpResponse.json(ADDED, { status: 201 }), sent));
    const history = renderForm();

    expect(await screen.findByRole('heading', { name: 'Add user' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Admin/ })).toBeNull(); // leaders never grant Admin
    await pickRadha();
    expect(await screen.findByDisplayValue('radha.k@yahoo.com')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add user' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Ask Radha to sign in with Google using radha.k@yahoo.com.',
    );
    expect(history.location.pathname).toBe(`/admin/users/${ADDED.id}`);
    expect(sent).toEqual([{ personId: id(20), email: 'radha.k@yahoo.com', isAdmin: false }]);
  });

  it('keeps an email you typed, instead of overwriting it with the contact email', async () => {
    server.use(handlers.me(leader), ...api(() => HttpResponse.json(ADDED, { status: 201 })));
    renderForm();
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Login email' }),
      'radha@gmail.com',
    );
    await pickRadha();
    expect(screen.getByRole('textbox', { name: 'Login email' })).toHaveValue('radha@gmail.com');
  });

  it('shows admins the Admin checkbox', async () => {
    server.use(handlers.me(admin), ...api(() => HttpResponse.json(ADDED, { status: 201 })));
    renderForm();
    expect(await screen.findByRole('checkbox', { name: /Admin/ })).not.toBeChecked();
  });

  it('checks the form before sending anything', async () => {
    const sent: unknown[] = [];
    server.use(handlers.me(leader), ...api(() => HttpResponse.json(ADDED, { status: 201 }), sent));
    renderForm();
    await userEvent.click(await screen.findByRole('button', { name: 'Add user' }));
    expect(await screen.findByText('Pick a member')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email')).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it.each([
    ['EMAIL_TAKEN', 409, 'Another user already has this email.', 'textbox', 'Login email'],
    ['PERSON_HAS_ACCOUNT', 409, 'This member already has a login.', 'combobox', 'Member'],
  ] as const)('puts %s under the field it is about', async (code, status, message, role, field) => {
    server.use(handlers.me(leader), ...api(() => problem(status, code)));
    renderForm();
    await pickRadha();
    await screen.findByDisplayValue('radha.k@yahoo.com');
    await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
    const input = await screen.findByRole(role, { name: field });
    await screen.findByText(message);
    expect(input).toHaveAccessibleDescription(expect.stringContaining(message) as string);
  });

  it('sends the same Idempotency-Key when retrying the same add, a new one when it changes', async () => {
    const keys: (string | null)[] = [];
    server.use(
      handlers.me(leader),
      // MSW tries handlers in the order listed, so this one sees the request first. It returns
      // nothing, which falls through to the next match (the stub's 503).
      http.post('*/api/v1/users', ({ request }) => {
        keys.push(request.headers.get('idempotency-key'));
      }),
      ...api(() => problem(503, 'SERVICE_UNAVAILABLE')),
    );
    renderForm();
    await pickRadha();
    await screen.findByDisplayValue('radha.k@yahoo.com');
    const press = async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
      await screen.findByRole('alert');
    };

    await press();
    await press(); // the same values again: a retry
    const email = screen.getByRole('textbox', { name: 'Login email' });
    await userEvent.clear(email);
    await userEvent.type(email, 'radha@gmail.com');
    await press(); // a different request now

    expect(keys).toHaveLength(3);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('explains a 403 at the top of the form', async () => {
    server.use(handlers.me(leader), ...api(() => problem(403, 'FORBIDDEN')));
    renderForm();
    await pickRadha();
    await screen.findByDisplayValue('radha.k@yahoo.com');
    await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You can only add logins for members in your units.',
    );
  });
});
