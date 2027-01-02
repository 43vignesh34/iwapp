import type { MemberSummary } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, server } from '../../test/msw';

const member = (n: number, displayName: string): MemberSummary => ({
  id: `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`,
  displayName,
  legalName: displayName,
  locality: 'Hoodi',
  status: 'active',
  bhaktiVriksha: 'Dwarka Bhakti Vriksha',
  leads: null,
});

/** Answers GET /members like the API: only Gopal has no login. Records each query. */
function renderAt(path: string) {
  const asked: string[] = [];
  server.use(
    handlers.me(meAs(['profile.view', 'members.view', 'units.view', 'users.manage'])),
    http.get('*/api/v1/members', ({ request }) => {
      const params = new URL(request.url).searchParams;
      asked.push(`${params.get('q') ?? ''}/${params.get('login') ?? ''}`);
      const items = [member(1, 'Gopal')];
      if (params.get('login') !== 'none') items.push(member(2, 'Radha'));
      return HttpResponse.json({ items, nextCursor: null });
    }),
  );
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App history={history} />);
  return { asked, history };
}

describe('the member list by login (ADR 0030)', () => {
  it('filters by login, and keeps the filter and the search in the URL', async () => {
    const { asked, history } = renderAt('/members');
    await screen.findByRole('link', { name: 'Radha' });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Login' }), 'No login');
    await vi.waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Radha' })).toBeNull();
    });
    expect(screen.getByRole('link', { name: 'Gopal' })).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/^Search/), 'gop');
    await vi.waitFor(() => {
      expect(asked.at(-1)).toBe('gop/none');
    });
    expect(history.location.search).toBe('?login=none&q=gop');
  });

  it('opens with what the URL says, and ignores a filter it does not know', async () => {
    const { asked } = renderAt('/members?q=rad&login=maybe');
    expect(await screen.findByLabelText(/^Search/)).toHaveValue('rad');
    expect(screen.getByRole('combobox', { name: 'Login' })).toHaveValue('');
    await screen.findByRole('link', { name: 'Radha' });
    expect(asked).toEqual(['rad/']);
  });
});
