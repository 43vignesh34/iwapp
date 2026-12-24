import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, server } from '../../test/msw';
import { show } from './AuditPage';

const admin = meAs(['profile.view', 'members.view', 'units.view', 'users.manage', 'audit.view'], {
  isAdmin: true,
});
const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

describe('Admin → Audit (M1 B5)', () => {
  it('lists who changed what, and narrows to one record via ?entityId', async () => {
    const asked: (string | null)[] = [];
    server.use(
      handlers.me(admin),
      http.get('*/api/v1/audit', ({ request }) => {
        asked.push(new URL(request.url).searchParams.get('entityId'));
        return HttpResponse.json({
          items: [
            {
              id: id(1),
              at: '2026-12-23T10:00:00.000Z',
              actor: { userId: id(2), displayName: 'Admin' },
              action: 'member.update',
              entity: 'person',
              entityId: id(3),
              changes: { locality: { old: 'Hoodi', new: 'Varthur' } },
              requestId: 'r1',
            },
          ],
          nextCursor: null,
        });
      }),
    );
    render(
      <App history={createMemoryHistory({ initialEntries: [`/admin/audit?entityId=${id(3)}`] })} />,
    );
    expect(await screen.findByRole('link', { name: 'Profile edited' })).toHaveAttribute(
      'href',
      `/members/${id(3)}`,
    );
    expect(screen.getByText('Hoodi → Varthur', { exact: false })).toBeInTheDocument();
    expect(asked).toEqual([id(3)]);
  });

  it('keeps non-admins out', async () => {
    server.use(handlers.me(meAs(['profile.view', 'units.view'])), handlers.member());
    const history = createMemoryHistory({ initialEntries: ['/admin/audit'] });
    render(<App history={history} />);
    await screen.findByRole('heading', { level: 2 });
    expect(history.location.pathname).toBe('/profile');
  });
});

describe('show', () => {
  it('writes empty values as a dash and shortens long ones', () => {
    expect(show(null)).toBe('—');
    expect(show({ method: 'self' })).toBe('{"method":"self"}');
    expect(show('x'.repeat(80))).toHaveLength(58);
  });
});
