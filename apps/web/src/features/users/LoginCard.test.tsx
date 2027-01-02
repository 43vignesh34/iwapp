import type { MemberDetail, UserDetail } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, memberDetail, server } from '../../test/msw';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const RADHA: MemberDetail = memberDetail({
  id: id(20),
  legalName: 'Radha Krishnan',
  displayName: 'Radha',
  email: 'radha.k@yahoo.com',
  editable: 'all',
});
const LOGIN: UserDetail = {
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

/** Radha's profile and login, plus whatever POST /users should answer. */
function api({
  member = RADHA,
  login = null,
  post = () => HttpResponse.json(LOGIN, { status: 201 }),
  sent = [],
}: {
  member?: MemberDetail;
  login?: UserDetail | null;
  post?: () => Response;
  sent?: unknown[];
} = {}) {
  return [
    http.get('*/api/v1/members/:id', () => HttpResponse.json(member)),
    http.get('*/api/v1/members/:id/login', () => HttpResponse.json({ login })),
    http.post('*/api/v1/users', async ({ request }) => {
      sent.push(await request.json());
      return post();
    }),
  ];
}
const renderProfile = () =>
  render(<App history={createMemoryHistory({ initialEntries: [`/members/${RADHA.id}`] })} />);
const openForm = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'Add login' }));
/** In the open form. */
const save = () => userEvent.click(screen.getByRole('button', { name: 'Add login' }));
const emailField = () => screen.getByRole('textbox', { name: 'Login email' });

describe('the Login card on a profile (ADR 0030)', () => {
  it('shows the login email, status, Admin badge and last sign-in', async () => {
    const login: UserDetail = { ...LOGIN, email: 'radha@gmail.com', isAdmin: true };
    server.use(handlers.me(leader), ...api({ login }));
    renderProfile();
    const card = await screen.findByRole('region', { name: 'Login' });
    await screen.findByText('radha@gmail.com');
    expect(card).toHaveTextContent('invited');
    expect(card).toHaveTextContent('Admin');
    expect(card).toHaveTextContent('Last sign-in: Never');
  });

  it('is not there for a member on their own profile, and the login is not asked for', async () => {
    let asked = false;
    server.use(
      handlers.me(meAs(['profile.view', 'units.view'])),
      http.get('*/api/v1/members/:id/login', () => {
        asked = true;
        return problem(403, 'FORBIDDEN');
      }),
      ...api({ member: { ...RADHA, editable: 'own' } }),
    );
    renderProfile();
    await screen.findByRole('heading', { level: 2, name: 'Radha' });
    expect(screen.queryByRole('region', { name: 'Login' })).toBeNull();
    expect(asked).toBe(false);
  });

  it('does not offer a login for an archived member', async () => {
    server.use(handlers.me(leader), ...api({ member: { ...RADHA, status: 'archived' } }));
    renderProfile();
    await screen.findByText(/No login/);
    expect(screen.queryByRole('button', { name: 'Add login' })).toBeNull();
  });
});

describe('Add login', () => {
  it('a leader gets the contact email prefilled, adds the login and is told what to do next', async () => {
    const sent: unknown[] = [];
    server.use(handlers.me(leader), ...api({ sent }));
    renderProfile();
    await openForm();
    expect(emailField()).toHaveValue('radha.k@yahoo.com');
    expect(screen.queryByRole('checkbox', { name: /Admin/ })).toBeNull(); // leaders never grant Admin
    await save();

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Ask Radha to sign in with Google using radha.k@yahoo.com.',
    );
    expect(sent).toEqual([{ personId: id(20), email: 'radha.k@yahoo.com', isAdmin: false }]);
  });

  it('shows admins the Admin checkbox, unticked', async () => {
    server.use(handlers.me(admin), ...api());
    renderProfile();
    await openForm();
    expect(screen.getByRole('checkbox', { name: /Admin/ })).not.toBeChecked();
  });

  it('checks the email before sending anything', async () => {
    const sent: unknown[] = [];
    server.use(handlers.me(leader), ...api({ member: { ...RADHA, email: null }, sent }));
    renderProfile();
    await openForm();
    await save();
    expect(await screen.findByText('Enter a valid email')).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('puts EMAIL_TAKEN under the email', async () => {
    server.use(handlers.me(leader), ...api({ post: () => problem(409, 'EMAIL_TAKEN') }));
    renderProfile();
    await openForm();
    await save();
    await screen.findByText('Another login already uses this email.');
    expect(emailField()).toHaveAccessibleDescription(
      expect.stringContaining('Another login already uses this email.') as string,
    );
  });

  it('shows the login someone else added meanwhile', async () => {
    let login: UserDetail | null = null;
    server.use(
      handlers.me(leader),
      http.get('*/api/v1/members/:id/login', () => HttpResponse.json({ login })),
      ...api({
        post: () => {
          login = { ...LOGIN, email: 'theirs@gmail.com' };
          return problem(409, 'PERSON_HAS_ACCOUNT');
        },
      }),
    );
    renderProfile();
    await openForm();
    await save();
    expect(await screen.findByText('theirs@gmail.com')).toBeInTheDocument();
  });

  it('sends the same Idempotency-Key when retrying the same add, a new one when it changes', async () => {
    const keys: (string | null)[] = [];
    server.use(
      handlers.me(leader),
      // MSW tries handlers in the order listed, so this one sees the request first. It returns
      // nothing, which falls through to the next match (the 503).
      http.post('*/api/v1/users', ({ request }) => {
        keys.push(request.headers.get('idempotency-key'));
      }),
      ...api({ post: () => problem(503, 'SERVICE_UNAVAILABLE') }),
    );
    renderProfile();
    await openForm();
    const press = async () => {
      await save();
      await screen.findByRole('alert');
    };
    await press();
    await press(); // the same values again: a retry
    await userEvent.clear(emailField());
    await userEvent.type(emailField(), 'radha@gmail.com');
    await press(); // a different request now

    expect(keys).toHaveLength(3);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('explains a 403 at the top of the form', async () => {
    server.use(handlers.me(leader), ...api({ post: () => problem(403, 'FORBIDDEN') }));
    renderProfile();
    await openForm();
    await save();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You can only add logins for members in your units.',
    );
  });
});
