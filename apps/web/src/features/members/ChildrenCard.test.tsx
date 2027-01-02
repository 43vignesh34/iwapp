import type { Child, MemberDetail } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, memberDetail, server } from '../../test/msw';

const me = meAs(['profile.view', 'units.view']); // Asha, an ordinary member
const DWARKA = '0193a000-0000-7000-8000-0000000000d1';
const GOPAL: MemberDetail = memberDetail({
  id: '0193a000-0000-7000-8000-0000000000c1',
  displayName: 'Gopal',
  dob: '2018-05-04',
  isMinor: true,
  guardian: { id: me.person.id, displayName: 'Asha' },
  units: [{ id: DWARKA, name: 'Dwarka', kind: 'bhakti_vriksha', role: 'member' }],
});
const problem = (status: number, code: string, detail: string) =>
  HttpResponse.json(
    { type: 'about:blank', title: code, status, code, detail, requestId: 'r' },
    { status },
  );

/** Asha's own profile, and her children. `post` answers each POST /children. */
function api(post: (body: Record<string, unknown>) => Response, sent: unknown[] = []) {
  let items: Child[] = [];
  server.use(
    handlers.me(me),
    http.get('*/api/v1/members/:id', ({ params }) =>
      HttpResponse.json(params.id === GOPAL.id ? GOPAL : memberDetail()),
    ),
    http.get('*/api/v1/children', () => HttpResponse.json({ items })),
    http.post('*/api/v1/children', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      sent.push(body);
      const res = post(body);
      if (res.ok) items = [{ id: GOPAL.id, displayName: 'Gopal', bhaktiVriksha: 'Dwarka' }];
      return res;
    }),
  );
  return sent;
}
const open = (path: string) =>
  render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
async function fillIn() {
  await userEvent.click(await screen.findByRole('button', { name: 'Add my child' }));
  await userEvent.type(screen.getByLabelText('Child’s name'), 'Gopal');
  // A date input: jsdom takes the whole value at once.
  fireEvent.change(screen.getByLabelText('Date of birth'), { target: { value: '2018-05-04' } });
}
const agree = () => userEvent.click(screen.getByRole('checkbox', { name: /I am their parent/ }));
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('My children (ADR 0031)', () => {
  it('a parent adds a child, and sees them listed with their BV', async () => {
    const sent = api(() => HttpResponse.json(GOPAL, { status: 201 }));
    open('/profile');
    await fillIn();
    await agree();
    await press('Add child');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Gopal was added. They are in Dwarka, and its leaders have been told.',
    );
    expect(sent).toEqual([{ name: 'Gopal', dob: '2018-05-04', agreed: true }]);
    const card = screen.getByRole('region', { name: 'My children' });
    expect(await within(card).findByRole('link', { name: 'Gopal' })).toHaveAttribute(
      'href',
      `/members/${GOPAL.id}`,
    );
  });

  it('sends nothing until the parent agrees', async () => {
    const sent = api(() => HttpResponse.json(GOPAL, { status: 201 }));
    open('/profile');
    await fillIn();
    await press('Add child');
    expect(await screen.findByText(/You need to agree/)).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('asks about a likely double, and adds anyway only for that same child', async () => {
    const sent = api((body) =>
      body.addAnyway
        ? HttpResponse.json(GOPAL, { status: 201 })
        : problem(409, 'CHILD_MAY_EXIST', 'Gopala is already here in Dwarka.'),
    );
    open('/profile');
    await fillIn();
    await agree();
    await press('Add child');
    expect(await screen.findByRole('status')).toHaveTextContent('Gopala is already here');

    await userEvent.type(screen.getByLabelText('Child’s name'), ' Das'); // someone else now
    expect(screen.queryByRole('status')).toBeNull();
    await press('Add child');
    await userEvent.click(await screen.findByRole('button', { name: 'Add anyway' }));
    expect(await screen.findByText(/was added/)).toBeInTheDocument();
    expect(sent).toMatchObject([
      { name: 'Gopal' },
      { name: 'Gopal Das' },
      { name: 'Gopal Das', addAnyway: true },
    ]);
  });

  it('puts an age problem under the date of birth', async () => {
    api(() => problem(400, 'NOT_A_CHILD', 'The date of birth must be of someone under 18.'));
    open('/profile');
    await fillIn();
    await agree();
    await press('Add child');
    await screen.findByText(/must be of someone under 18/);
    expect(screen.getByLabelText('Date of birth')).toHaveAccessibleDescription(/under 18/);
  });

  it('is only on your own profile; on your child’s you can give consent for them', async () => {
    api(() => HttpResponse.json(GOPAL));
    let method: unknown;
    server.use(
      http.post('*/api/v1/members/:id/consent', async ({ request }) => {
        method = ((await request.json()) as { method: string }).method;
        return HttpResponse.json(GOPAL);
      }),
    );
    open(`/members/${GOPAL.id}`);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Read the notice and consent' }),
    );
    expect(screen.queryByRole('region', { name: 'My children' })).toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'I agree' }));
    expect(method).toBe('guardian');
    expect(screen.getByText('Who can see their details')).toBeInTheDocument();
  });
});
