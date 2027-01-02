import type { MemberDetail } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, memberDetail, server } from '../../test/msw';
import { birthLabel } from './MemberProfile';

describe('birthLabel', () => {
  const today = new Date('2026-12-23T12:00:00');

  it('shows the date and the age, counting this year’s birthday only once it has passed', () => {
    expect(birthLabel('1992-03-14', 1992, today)).toBe('14 Mar 1992 (34)');
    expect(birthLabel('1992-12-24', 1992, today)).toBe('24 Dec 1992 (33)');
  });

  it('says "about" when only the year is known, and nothing when neither is', () => {
    expect(birthLabel(null, 1985, today)).toBe('about 1985');
    expect(birthLabel(null, null, today)).toBeNull();
  });
});

describe('units on the profile', () => {
  const dwarka = { id: '0193a000-0000-7000-8000-0000000000d1', name: 'Dwarka' };
  const sector = { id: '0193a000-0000-7000-8000-0000000000c1', name: 'Sector 1.1' };

  async function unitsShown(units: MemberDetail['units']) {
    server.use(
      handlers.me(meAs(['profile.view', 'units.view'])),
      http.get('*/api/v1/members/:id', () => HttpResponse.json(memberDetail({ units }))),
    );
    render(<App history={createMemoryHistory({ initialEntries: ['/profile'] })} />);
    const heading = await screen.findByRole('heading', { name: 'Units' });
    return [...(heading.nextElementSibling?.children ?? [])].map((row) => row.textContent);
  }

  it.each(['leader first', 'member first'])('lists a BV they lead once (%s)', async (order) => {
    const units: MemberDetail['units'] = [
      { ...dwarka, kind: 'bhakti_vriksha', role: 'leader' },
      { ...dwarka, kind: 'bhakti_vriksha', role: 'member' },
    ];
    expect(await unitsShown(order === 'leader first' ? units : units.reverse())).toEqual([
      'DwarkaLeader',
    ]);
  });

  it('still shows the BV a sector leader belongs to', async () => {
    expect(
      await unitsShown([
        { ...sector, kind: 'sector', role: 'leader' },
        { ...dwarka, kind: 'bhakti_vriksha', role: 'member' },
      ]),
    ).toEqual(['Sector 1.1Leader', 'DwarkaMember']);
  });
});
