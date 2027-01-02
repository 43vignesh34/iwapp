import type { UnitListResponse } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, server } from '../../test/msw';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const TREE: UnitListResponse = {
  items: [
    {
      id: id(1),
      kind: 'circle',
      name: 'Circle 1',
      parentId: null,
      parentName: null,
      leaderNames: ['Gopal'],
      memberCount: 12,
    },
    {
      id: id(2),
      kind: 'sector',
      name: 'Sector 1.1',
      parentId: id(1),
      parentName: 'Circle 1',
      leaderNames: ['Meera'],
      memberCount: 12,
    },
    {
      id: id(3),
      kind: 'bhakti_vriksha',
      name: 'Dwarka Bhakti Vriksha',
      parentId: id(2),
      parentName: 'Sector 1.1',
      leaderNames: ['Asha', 'Bhima'],
      memberCount: 7,
    },
    {
      id: id(4),
      kind: 'bhakti_vriksha',
      name: 'Puri Bhakti Vriksha',
      parentId: id(2),
      parentName: 'Sector 1.1',
      leaderNames: ['Ravi'],
      memberCount: 5,
    },
  ],
};

const unitsReturn = (body: UnitListResponse) =>
  http.get('*/api/v1/units', () => HttpResponse.json(body));

function renderUnits() {
  render(<App history={createMemoryHistory({ initialEntries: ['/units'] })} />);
}

describe('the Units screen', () => {
  it('shows circles, sectors and BVs in separate tabs, each with its count', async () => {
    server.use(handlers.me(meAs(['profile.view', 'units.view'])), unitsReturn(TREE));
    renderUnits();

    const circles = await screen.findByRole('tab', { name: /Circles/ });
    expect(circles).toHaveAttribute('aria-selected', 'true');
    expect(within(circles).getByText('1')).toBeInTheDocument();
    // Two-digit counts must show in full (the old `circle` badge clipped them).
    const bvBadge = within(screen.getByRole('tab', { name: /Bhakti Vrikshas/ })).getByText('2');
    expect(bvBadge.closest('[class*="Badge-root"]')).not.toHaveAttribute('data-circle');
    expect(screen.getByRole('rowheader', { name: 'Circle 1' })).toBeInTheDocument();
    expect(screen.queryByRole('rowheader', { name: 'Dwarka Bhakti Vriksha' })).toBeNull();

    await userEvent.click(screen.getByRole('tab', { name: /Bhakti Vrikshas/ }));
    const rows = screen.getAllByRole('row').slice(1); // skip the header row
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      'Dwarka Bhakti Vriksha',
      'Puri Bhakti Vriksha',
    ]);
    expect(screen.getByRole('columnheader', { name: 'Servant-Leader' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Asha, Bhima' })).toBeInTheDocument(); // several leaders
    expect(screen.getByRole('columnheader', { name: 'Sector' })).toBeInTheDocument();
  });

  it('opens on the first level that has units, and says so when a level is empty', async () => {
    server.use(
      handlers.me(meAs(['profile.view', 'units.view'])),
      unitsReturn({ items: TREE.items.filter((u) => u.id === id(3)) }),
    );
    renderUnits();

    const bvTab = await screen.findByRole('tab', { name: /Bhakti Vrikshas/ });
    expect(bvTab).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('tab', { name: /Circles/ }));
    expect(screen.getByText('No circles yet.')).toBeInTheDocument();
  });

  it("opens a BV's members from its name: names and roles, nothing else", async () => {
    server.use(
      handlers.me(meAs(['profile.view', 'units.view'])),
      unitsReturn(TREE),
      http.get('*/api/v1/units/:id/members', () =>
        HttpResponse.json({
          unit: TREE.items[2],
          items: [
            { personId: id(10), displayName: 'Asha', role: 'leader' },
            { personId: id(11), displayName: 'Bhima', role: 'member' },
          ],
          nextCursor: null,
        }),
      ),
    );
    renderUnits();
    await userEvent.click(await screen.findByRole('tab', { name: /Bhakti Vrikshas/ }));
    await userEvent.click(screen.getByRole('link', { name: 'Dwarka Bhakti Vriksha' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Dwarka Bhakti Vriksha' }),
    ).toBeInTheDocument();
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual(['AshaServant-Leader', 'BhimaMember']);
    // Names aren't links: full profiles stay scoped.
    expect(screen.queryByRole('link', { name: 'Bhima' })).toBeNull();
  });

  it('sends a user without units.view back to their profile', async () => {
    server.use(handlers.me(meAs(['profile.view'])), handlers.member());
    renderUnits();
    expect(await screen.findByRole('heading', { name: 'Asha' })).toBeInTheDocument();
    // Level 2 = the page title. The profile has its own "Units" section (h3), which is fine.
    expect(screen.queryByRole('heading', { level: 2, name: 'Units' })).toBeNull();
  });
});
