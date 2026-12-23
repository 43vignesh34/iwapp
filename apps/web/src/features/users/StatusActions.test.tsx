import type { UserDetail } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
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
  status: 'active',
  lastLoginAt: '2026-12-19T08:30:00.000Z',
  createdAt: '2026-12-01T10:00:00.000Z',
  locality: 'Hoodi',
  version: 3,
};
const leader = meAs(['profile.view', 'members.view', 'units.view', 'users.manage']);
const admin = meAs(
  ['profile.view', 'members.view', 'units.view', 'users.manage', 'users.grantAdmin'],
  { isAdmin: true },
);
const problem = (status: number, code: string) =>
  HttpResponse.json({ type: 'about:blank', title: code, status, code, requestId: 'r' }, { status });

/** A tiny stand-in for the API: one login, whose status the POSTs change. Records what was sent. */
function loginApi(start: UserDetail, sent: { action: string; ifMatch: string | null }[] = []) {
  let user = start;
  return [
    http.get('*/api/v1/users/:id', () => HttpResponse.json(user)),
    http.post('*/api/v1/users/:id/:action', ({ params, request }) => {
      const action = String(params.action);
      sent.push({ action, ifMatch: request.headers.get('if-match') });
      user = {
        ...user,
        status: action === 'disable' ? 'disabled' : 'active',
        version: user.version + 1,
      };
      return HttpResponse.json(user);
    }),
  ];
}
const renderLogin = (userId: string) =>
  render(<App history={createMemoryHistory({ initialEntries: [`/admin/users/${userId}`] })} />);

describe('Disable and Enable on a login (ADR 0018)', () => {
  it('disables after a confirm, sending If-Match, then offers Enable', async () => {
    const sent: { action: string; ifMatch: string | null }[] = [];
    server.use(handlers.me(leader), ...loginApi(RADHA, sent));
    renderLogin(RADHA.id);

    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }));
    const dialog = await screen.findByRole('dialog', { name: "Disable Radha's login?" });
    expect(sent).toEqual([]); // nothing happens until you confirm
    await userEvent.click(within(dialog).getByRole('button', { name: 'Disable' }));

    expect(await screen.findByRole('button', { name: 'Enable' })).toBeInTheDocument();
    expect(screen.getByText('disabled')).toBeInTheDocument();
    expect(sent).toEqual([{ action: 'disable', ifMatch: '"3"' }]);
  });

  it('Cancel closes the dialog and changes nothing', async () => {
    const sent: { action: string; ifMatch: string | null }[] = [];
    server.use(handlers.me(leader), ...loginApi(RADHA, sent));
    renderLogin(RADHA.id);

    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(sent).toEqual([]);
    expect(screen.getByText('active')).toBeInTheDocument();
  });

  it('enables a disabled login straight away (no confirm needed)', async () => {
    server.use(handlers.me(leader), ...loginApi({ ...RADHA, status: 'disabled' }));
    renderLogin(RADHA.id);
    await userEvent.click(await screen.findByRole('button', { name: 'Enable' }));
    expect(await screen.findByRole('button', { name: 'Disable' })).toBeInTheDocument();
    expect(screen.getByText('active')).toBeInTheDocument();
  });

  it('offers nothing on your own login', async () => {
    server.use(handlers.me(leader), ...loginApi({ ...RADHA, id: leader.user.id }));
    renderLogin(leader.user.id);
    await screen.findByRole('heading', { level: 2, name: 'Radha' });
    expect(screen.queryByRole('button', { name: /Disable|Enable/ })).toBeNull();
  });

  it("offers Disable on an admin's login to admins only", async () => {
    const adminLogin = { ...RADHA, isAdmin: true };
    server.use(handlers.me(leader), ...loginApi(adminLogin));
    const { unmount } = renderLogin(RADHA.id);
    await screen.findByRole('heading', { level: 2, name: 'Radha' });
    expect(screen.queryByRole('button', { name: 'Disable' })).toBeNull();
    unmount();

    server.use(handlers.me(admin), ...loginApi(adminLogin));
    renderLogin(RADHA.id);
    expect(await screen.findByRole('button', { name: 'Disable' })).toBeInTheDocument();
  });

  it('on 412, says someone else changed it and reloads the login', async () => {
    let gets = 0;
    server.use(
      handlers.me(leader),
      http.get('*/api/v1/users/:id', () => {
        gets += 1;
        // The second load shows what the other person did.
        return HttpResponse.json(gets === 1 ? RADHA : { ...RADHA, status: 'disabled', version: 4 });
      }),
      http.post('*/api/v1/users/:id/disable', () => problem(412, 'VERSION_MISMATCH')),
    );
    renderLogin(RADHA.id);

    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Disable' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this login');
    expect(await screen.findByRole('button', { name: 'Enable' })).toBeInTheDocument();
    expect(gets).toBe(2);
  });
});
