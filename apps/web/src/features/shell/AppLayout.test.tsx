import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { brand } from '../../brand/brand';
import { handlers, meAs, memberDetail, server } from '../../test/msw';

function renderAt(path: string) {
  return render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
}

describe('the app shell', () => {
  it('sends a signed-out visitor to the sign-in page', async () => {
    server.use(handlers.me(null), handlers.refreshFails());
    renderAt('/profile');
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('builds the menu from /me capabilities: a member gets only "Units"', async () => {
    server.use(handlers.me(meAs(['profile.view', 'units.view'])), handlers.member());
    renderAt('/profile');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Units']);
    expect(await screen.findByRole('heading', { name: 'Asha' })).toBeInTheDocument();
  });

  it('an admin gets Members, Users and Audit too', async () => {
    server.use(
      handlers.me(
        meAs(
          [
            'profile.view',
            'members.view',
            'units.view',
            'members.create',
            'users.manage',
            'audit.view',
          ],
          { isAdmin: true },
        ),
      ),
      handlers.member(),
    );
    renderAt('/profile');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Members', 'Units', 'Users', 'Audit']);
  });

  it('keeps everything about you top right: profile, editing and signing out', async () => {
    server.use(
      handlers.me(meAs(['profile.view', 'units.view'])),
      http.get('*/api/v1/members/:id', () => HttpResponse.json(memberDetail())),
      http.get('*/api/v1/units', () => HttpResponse.json({ items: [] })),
    );
    renderAt('/units');
    const header = await screen.findByRole('banner');
    await userEvent.click(await within(header).findByRole('button', { name: 'Account: Asha' }));
    // hidden: Mantine fades the menu in, and jsdom never finishes the fade.
    const items = await screen.findAllByRole('menuitem', { hidden: true });
    expect(items.map((i) => i.textContent)).toEqual(['My profile', 'Edit my profile', 'Sign out']);

    // "Edit my profile" opens the form straight away; Cancel goes back to reading.
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit my profile', hidden: true }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('shows the ISKCON Whitefield banner and footer, with names from brand.ts', async () => {
    server.use(handlers.me(meAs(['profile.view'])), handlers.member());
    renderAt('/profile');
    const header = await screen.findByRole('banner');
    expect(within(header).getByText(brand.appName)).toBeInTheDocument();
    expect(within(header).getByRole('img', { name: brand.images.logo.alt })).toBeInTheDocument();
    expect(within(header).getByText(brand.mantra)).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toHaveTextContent(brand.founderLineShort);
  });

  it('a member who types /members into the address bar is sent to their profile', async () => {
    server.use(handlers.me(meAs(['profile.view'])), handlers.member());
    renderAt('/members');
    expect(await screen.findByRole('heading', { name: 'Asha' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Members' })).not.toBeInTheDocument();
  });
});
