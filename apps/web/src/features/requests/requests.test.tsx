import type { AccountRequest, ApplicantState, DuplicatesResponse } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, memberDetail, server } from '../../test/msw';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const DWARKA = { id: id(1), name: 'Dwarka' };
const problem = (status: number, code: string, detail = code) =>
  HttpResponse.json(
    { type: 'about:blank', title: code, status, code, detail, requestId: 'r' },
    { status },
  );
const open = (path: string) =>
  render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

/** A stand-in for the person's own request. Records what was sent. */
function applicantApi(start: ApplicantState['status']) {
  let status = start;
  const sent: unknown[] = [];
  server.use(
    http.get('*/api/v1/account-request', () =>
      HttpResponse.json({ email: 'nitya@gmail.com', status, bhaktiVrikshas: [DWARKA] }),
    ),
    http.post('*/api/v1/account-request', async ({ request }) => {
      sent.push(await request.json());
      status = 'pending';
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete('*/api/v1/account-request', () => {
      status = 'none';
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

describe('asking for access', () => {
  it('sends someone without a login from the sign-in page to the form', async () => {
    applicantApi('none');
    server.use(http.post('*/api/v1/auth/test-login', () => problem(403, 'NOT_INVITED')));
    open('/sign-in');
    await press('Sign in');
    expect(await screen.findByRole('heading', { name: 'Ask for access' })).toBeInTheDocument();
    expect(await screen.findByText('nitya@gmail.com')).toBeInTheDocument();
  });

  it('A2, A3: needs a name, an area and agreement; a BV is optional', async () => {
    const sent = applicantApi('none');
    open('/request-access');
    await press('Ask for access');
    expect(await screen.findByText('Enter your name')).toBeInTheDocument();
    expect(screen.getByText('Enter your area')).toBeInTheDocument();
    expect(screen.getByText(/You need to agree/)).toBeInTheDocument();
    expect(sent).toEqual([]);

    await userEvent.type(screen.getByLabelText('Your name'), 'Nitya');
    await userEvent.type(screen.getByLabelText('Area you live in'), 'Hoodi');
    await userEvent.click(screen.getByRole('checkbox', { name: 'I agree to the privacy notice' }));
    await press('Ask for access');
    expect(await screen.findByText('Your request is pending.')).toBeInTheDocument();
    expect(sent).toEqual([{ name: 'Nitya', locality: 'Hoodi', agreed: true }]);
  });

  it('A6, A14: while pending there is no form; withdrawing brings it back', async () => {
    applicantApi('pending');
    open('/request-access');
    await screen.findByText('Your request is pending.');
    expect(screen.queryByLabelText('Your name')).toBeNull();
    await press('Withdraw my request');
    expect(await screen.findByLabelText('Your name')).toBeInTheDocument();
  });

  it('asks someone who opens the page directly to sign in first', async () => {
    server.use(
      http.get('*/api/v1/account-request', () => problem(401, 'UNAUTHENTICATED')),
      handlers.refreshFails(),
    );
    open('/request-access');
    expect(await screen.findByText(/Sign in with Google first/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to sign-in' })).toBeInTheDocument();
  });
});

const NITYA: AccountRequest = {
  id: id(50),
  name: 'Nitya',
  locality: 'Hoodi',
  email: 'nitya@gmail.com',
  bhaktiVriksha: DWARKA,
  requestedAt: '2027-01-02T08:00:00.000Z',
};
const match = (over: Partial<DuplicatesResponse['items'][number]>) => ({
  id: id(60),
  displayName: 'Nithya',
  bhaktiVriksha: 'Dwarka',
  reason: 'name' as const,
  archived: false,
  canOpen: true,
  ...over,
});

/** A stand-in for the approver's side: one request, until it's answered. */
function answerApi(matches: DuplicatesResponse['items'], refuse?: () => Response) {
  let items = [NITYA];
  const sent: unknown[] = [];
  server.use(
    handlers.me(meAs(['profile.view', 'units.view', 'requests.answer'])),
    http.get('*/api/v1/account-requests', () =>
      HttpResponse.json({ items, nextCursor: null, total: items.length }),
    ),
    http.get('*/api/v1/notices', () => HttpResponse.json({ items: [] })),
    http.get('*/api/v1/members/duplicates', () => HttpResponse.json({ items: matches })),
    http.get('*/api/v1/members/:id', () => HttpResponse.json(memberDetail())),
    http.post('*/api/v1/account-requests/:id/:action', async ({ params, request }) => {
      sent.push([params.action, JSON.parse((await request.text()) || 'null')]);
      if (refuse) return refuse();
      items = [];
      return params.action === 'approve'
        ? HttpResponse.json({ personId: id(70), userId: id(71) })
        : new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

describe('the Requests page', () => {
  it('shows who is asking, and how many in the menu', async () => {
    answerApi([]);
    open('/requests');
    const card = await screen.findByRole('region', { name: 'Request from Nitya' });
    expect(card).toHaveTextContent('nitya@gmail.com');
    expect(card).toHaveTextContent('Hoodi · Dwarka');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: /Requests/ })).toHaveTextContent('1');
  });

  it('A8: with no matches, approving adds a new member', async () => {
    const sent = answerApi([]);
    open('/requests');
    await press('Approve');
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('They join Dwarka.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Nitya can now sign in with Google using nitya@gmail.com',
    );
    expect(sent).toEqual([['approve', {}]]);
    expect(await screen.findByText('Nobody is asking for access right now.')).toBeInTheDocument();
  });

  it('A7, A9: with matches, the approver must choose; some cannot be picked', async () => {
    const sent = answerApi([
      match({}),
      match({ id: id(61), displayName: 'Nitya P', canOpen: false }),
      match({ id: id(62), displayName: 'Nitya Old', archived: true }),
    ]);
    open('/requests');
    await press('Approve');
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('radio', { name: /Nitya P/ })).toBeDisabled();
    expect(within(dialog).getByRole('radio', { name: /Nitya Old/ })).toBeDisabled();
    const approve = within(dialog).getByRole('button', { name: 'Approve' });
    expect(approve).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('radio', { name: /Nithya/ }));
    await userEvent.click(approve);
    await screen.findByRole('status');
    expect(sent).toEqual([['approve', { personId: id(60) }]]);
  });

  it('declines after a confirm that says the person is not told', async () => {
    const sent = answerApi([]);
    open('/requests');
    await press('Decline');
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent("doesn't tell them");
    expect(sent).toEqual([]);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText('Nobody is asking for access right now.')).toBeInTheDocument();
    expect(sent).toEqual([['decline', null]]);
  });

  it('H42: shows a notice, counts it in the menu, and drops it once read', async () => {
    answerApi([]);
    let items = [
      {
        id: id(80),
        person: { id: id(81), displayName: 'Madhava' },
        from: DWARKA,
        to: { id: id(2), name: 'Puri' },
        guardian: null,
        createdAt: '2027-01-02T08:00:00.000Z',
      },
    ];
    server.use(
      http.get('*/api/v1/notices', () => HttpResponse.json({ items })),
      http.post('*/api/v1/notices/:id/read', () => {
        items = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    open('/requests');
    const notices = await screen.findByRole('region', { name: 'Notices' });
    expect(notices).toHaveTextContent('Madhava left Dwarka to lead Puri.');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: /Requests/ })).toHaveTextContent('2 waiting');
    await press('Mark as read: Madhava');
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Notices' })).toBeNull();
    });
  });

  it('tells a leader that a parent added their child, with a link to the child (ADR 0031)', async () => {
    answerApi([]);
    const notice = {
      id: id(82),
      person: { id: id(83), displayName: 'Gopal' },
      from: null,
      to: DWARKA,
      guardian: { id: id(84), displayName: 'Radha' },
      createdAt: '2027-01-02T08:00:00.000Z',
    };
    server.use(http.get('*/api/v1/notices', () => HttpResponse.json({ items: [notice] })));
    open('/requests');
    const notices = await screen.findByRole('region', { name: 'Notices' });
    expect(notices).toHaveTextContent('Radha added their child Gopal to Dwarka.');
    expect(within(notices).getByRole('link', { name: 'Gopal' })).toHaveAttribute(
      'href',
      `/members/${id(83)}`,
    );
  });

  it('says so when someone else answered first', async () => {
    answerApi([], () => problem(404, 'REQUEST_NOT_FOUND', 'This request was already answered.'));
    open('/requests');
    await press('Decline');
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Decline' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('already answered');
  });
});
