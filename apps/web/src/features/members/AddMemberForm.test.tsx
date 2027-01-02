import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, memberDetail, server } from '../../test/msw';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const leader = meAs([
  'profile.view',
  'members.view',
  'units.view',
  'users.manage',
  'members.create',
]);
const UNITS = {
  items: [
    {
      id: id(1),
      kind: 'sector',
      name: 'Sector 1.1',
      parentId: null,
      parentName: null,
      leaderNames: ['L'],
      memberCount: 9,
    },
    {
      id: id(2),
      kind: 'bhakti_vriksha',
      name: 'Dwarka Bhakti Vriksha',
      parentId: id(1),
      parentName: 'Sector 1.1',
      leaderNames: ['L'],
      memberCount: 9,
    },
  ],
};
const problem = (status: number, code: string, detail: string) =>
  HttpResponse.json(
    { type: 'about:blank', title: code, status, code, detail, requestId: 'r' },
    { status },
  );

const noDuplicates = http.get('*/api/v1/members/duplicates', () =>
  HttpResponse.json({ items: [] }),
);

function renderAt(path: string) {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(<App history={history} />);
  return history;
}

async function fillBasics() {
  await userEvent.type(await screen.findByLabelText('Legal name'), 'Gopal Rao');
  await userEvent.type(screen.getByLabelText(/^Display name/), 'Gopal');
  await userEvent.type(screen.getByLabelText('Locality'), 'Hoodi');
}

describe('Add member (ADR 0021)', () => {
  it('adds a member with an Idempotency-Key, then opens their profile', async () => {
    const sent: { body: unknown; key: string | null }[] = [];
    server.use(
      handlers.me(leader),
      http.get('*/api/v1/units', () => HttpResponse.json(UNITS)),
      noDuplicates,
      http.post('*/api/v1/members', async ({ request }) => {
        sent.push({ body: await request.json(), key: request.headers.get('idempotency-key') });
        return HttpResponse.json(memberDetail({ id: id(9), displayName: 'Gopal' }), {
          status: 201,
        });
      }),
      http.get('*/api/v1/members/:id', () =>
        HttpResponse.json(memberDetail({ id: id(9), displayName: 'Gopal' })),
      ),
    );
    const history = renderAt('/members/new');
    await fillBasics();
    await userEvent.click(screen.getByRole('button', { name: 'Add member' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Gopal' })).toBeInTheDocument();
    expect(history.location.pathname).toBe(`/members/${id(9)}`);
    expect(sent).toEqual([
      {
        body: { legalName: 'Gopal Rao', displayName: 'Gopal', locality: 'Hoodi' },
        key: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
      },
    ]);
  });

  it('asks for a BV under the field when the leader has several', async () => {
    server.use(
      handlers.me(leader),
      http.get('*/api/v1/units', () => HttpResponse.json(UNITS)),
      noDuplicates,
      http.post('*/api/v1/members', () =>
        problem(400, 'UNIT_REQUIRED', 'Pick the Bhakti Vriksha they join.'),
      ),
    );
    renderAt('/members/new');
    await fillBasics();
    await userEvent.click(screen.getByRole('button', { name: 'Add member' }));
    expect(await screen.findByText('Pick the Bhakti Vriksha they join.')).toBeInTheDocument();
    // Only BVs are offered.
    const select = screen.getByLabelText(/^Bhakti Vriksha/);
    expect(select).toHaveTextContent('Dwarka Bhakti Vriksha');
    expect(select).not.toHaveTextContent('Sector 1.1');
  });

  it('warns about likely duplicates first, and adds only on "Add anyway"', async () => {
    let posts = 0;
    server.use(
      handlers.me(leader),
      http.get('*/api/v1/units', () => HttpResponse.json(UNITS)),
      http.get('*/api/v1/members/duplicates', () =>
        HttpResponse.json({
          items: [
            {
              id: id(7),
              displayName: 'Gopal',
              bhaktiVriksha: 'Puri Bhakti Vriksha',
              reason: 'name',
              archived: false,
              canOpen: false,
            },
          ],
        }),
      ),
      http.post('*/api/v1/members', () => {
        posts += 1;
        return HttpResponse.json(memberDetail({ id: id(9), displayName: 'Gopal' }), {
          status: 201,
        });
      }),
      http.get('*/api/v1/members/:id', () =>
        HttpResponse.json(memberDetail({ id: id(9), displayName: 'Gopal' })),
      ),
    );
    renderAt('/members/new');
    await fillBasics();
    await userEvent.click(screen.getByRole('button', { name: 'Add member' }));

    const warning = await screen.findByRole('status');
    expect(warning).toHaveTextContent('Gopal, Puri Bhakti Vriksha · same name');
    expect(posts).toBe(0); // nothing saved yet
    await userEvent.click(screen.getByRole('button', { name: 'Add anyway' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Gopal' })).toBeInTheDocument();
    expect(posts).toBe(1);
  });

  it('keeps people without members.create away from the form', async () => {
    server.use(handlers.me(meAs(['profile.view', 'units.view'])), handlers.member());
    const history = renderAt('/members/new');
    await screen.findByRole('heading', { level: 2 });
    expect(history.location.pathname).toBe('/profile');
  });
});

describe('Archive on a profile (ADR 0021)', () => {
  it('archives after a confirm, then offers Unarchive', async () => {
    let current = memberDetail({ id: id(5), displayName: 'Radha', editable: 'all', version: 3 });
    const ifMatch: (string | null)[] = [];
    server.use(
      handlers.me(leader),
      http.get('*/api/v1/members/:id', () => HttpResponse.json(current)),
      http.post('*/api/v1/members/:id/:action', ({ params, request }) => {
        ifMatch.push(request.headers.get('if-match'));
        current = {
          ...current,
          status: params.action === 'archive' ? 'archived' : 'active',
          version: current.version + 1,
        };
        return HttpResponse.json(current);
      }),
    );
    renderAt(`/members/${id(5)}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    const dialog = await screen.findByRole('dialog', { name: 'Archive Radha?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));
    expect(await screen.findByRole('button', { name: 'Unarchive' })).toBeInTheDocument();
    expect(screen.getByText('Archived')).toBeInTheDocument();
    expect(ifMatch).toEqual(['"3"']);
  });

  it('shows why archiving was refused', async () => {
    server.use(
      handlers.me(leader),
      http.get('*/api/v1/members/:id', () =>
        HttpResponse.json(memberDetail({ id: id(6), displayName: 'Lead', editable: 'all' })),
      ),
      http.post('*/api/v1/members/:id/archive', () =>
        problem(409, 'MEMBER_LEADS', 'They lead a unit or hold a post: hand it over first.'),
      ),
    );
    renderAt(`/members/${id(6)}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Archive' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('hand it over first');
  });

  it('is not offered to a member on their own profile', async () => {
    server.use(handlers.me(meAs(['profile.view', 'units.view'])), handlers.member());
    renderAt('/profile');
    await screen.findByRole('heading', { level: 2, name: 'Asha' });
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
  });
});
