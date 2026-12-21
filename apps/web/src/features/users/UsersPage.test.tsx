import type { UserDetail, UserListResponse } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, server } from '../../test/msw';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const RADHA: UserDetail = {
  id: id(10),
  personId: id(20),
  displayName: 'Radha',
  email: 'radha@gmail.com',
  isAdmin: false,
  status: 'invited',
  lastLoginAt: null,
  createdAt: '2026-12-20T10:00:00.000Z',
  locality: 'Hoodi',
  version: 1,
};
const GOPAL = {
  ...RADHA,
  id: id(11),
  personId: id(21),
  displayName: 'Gopal',
  email: 'gopal@example.org',
  isAdmin: true,
  status: 'active' as const,
  lastLoginAt: '2026-12-19T08:30:00.000Z',
};

/** Answers GET /users like the API: filters by q, and records each q it was asked. */
function usersApi(asked: string[] = []) {
  return http.get('*/api/v1/users', ({ request }) => {
    const q = new URL(request.url).searchParams.get('q') ?? '';
    asked.push(q);
    const items = [GOPAL, RADHA].filter((u) => u.displayName.toLowerCase().includes(q));
    const body: UserListResponse = { items, nextCursor: null };
    return HttpResponse.json(body);
  });
}
const problem = (status: number, code: string) =>
  HttpResponse.json({ type: 'about:blank', title: code, status, code, requestId: 'r' }, { status });

function renderAt(path: string) {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App history={history} />);
  return history;
}
const leader = meAs(['profile.view', 'members.view', 'units.view', 'users.manage']);

describe('the Users list', () => {
  it('shows each login with its status, Admin badge and last login', async () => {
    server.use(handlers.me(leader), usersApi());
    renderAt('/admin/users');

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Users with app access' }),
    ).toBeInTheDocument();
    const radha = (await screen.findByRole('rowheader', { name: /Radha/ })).closest('tr');
    const gopal = screen.getByRole('rowheader', { name: /Gopal/ }).closest('tr');
    if (!radha || !gopal) throw new Error('rows missing');
    expect(within(radha).getByText('invited')).toBeInTheDocument();
    expect(within(radha).getByText('Never')).toBeInTheDocument();
    expect(within(radha).queryByText('Admin')).toBeNull();
    expect(within(gopal).getByText('Admin')).toBeInTheDocument();
    expect(within(gopal).getByText('active')).toBeInTheDocument();
  });

  it('searches through the API and keeps the term in the URL', async () => {
    const asked: string[] = [];
    server.use(handlers.me(leader), usersApi(asked));
    const history = renderAt('/admin/users');

    await userEvent.type(await screen.findByRole('textbox', { name: /Search/ }), 'rad');
    // Both at once: while the new search loads, neither row is on screen.
    await waitFor(() => {
      expect(screen.getByText('radha@gmail.com')).toBeInTheDocument();
      expect(screen.queryByText('gopal@example.org')).toBeNull();
    });
    expect(asked).toContain('rad');
    expect(history.location.search).toBe('?q=rad');
  });

  it('says when a search matches nothing', async () => {
    server.use(handlers.me(leader), usersApi());
    renderAt('/admin/users?q=zzz');
    expect(await screen.findByText('No users match “zzz”.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Search/ })).toHaveValue('zzz');
  });

  it('opens a login’s detail page from its name', async () => {
    server.use(
      handlers.me(leader),
      usersApi(),
      http.get('*/api/v1/users/:id', () => HttpResponse.json(RADHA)),
    );
    renderAt('/admin/users');
    await userEvent.click(await screen.findByRole('link', { name: 'Radha' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Radha' })).toBeInTheDocument();
    expect(screen.getByText('Hoodi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open member profile' })).toHaveAttribute(
      'href',
      `/members/${RADHA.personId}`,
    );
  });
});

describe('the User detail page', () => {
  it('says "No such user" for a login that does not exist', async () => {
    server.use(
      handlers.me(leader),
      http.get('*/api/v1/users/:id', () => problem(404, 'USER_NOT_FOUND')),
    );
    renderAt(`/admin/users/${id(99)}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('No such user');
    expect(screen.getByRole('link', { name: 'Back to Users' })).toBeInTheDocument();
  });

  it('keeps members out: no users.manage, no page', async () => {
    server.use(handlers.me(meAs(['profile.view', 'units.view'])), handlers.member());
    const history = renderAt('/admin/users');
    await screen.findByRole('heading', { level: 2 });
    expect(history.location.pathname).toBe('/profile');
  });
});
