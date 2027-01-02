import type { UnitDetail } from '@iwapp/shared';
import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { handlers, meAs, server } from '../../test/msw';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const ASHA = { personId: id(20), displayName: 'Asha' };
const BHIMA = { personId: id(21), displayName: 'Bhima' };
const DWARKA: UnitDetail = {
  id: id(3),
  kind: 'bhakti_vriksha',
  name: 'Dwarka',
  parentId: id(2),
  parentName: 'Sector 1.1',
  leaderNames: ['Asha', 'Bhima'],
  memberCount: 7,
  version: 4,
  leaders: [ASHA, BHIMA],
  can: { manage: true, leaders: true },
};
const sector = (n: number, name: string): UnitDetail => ({
  ...DWARKA,
  id: id(n),
  kind: 'sector',
  name,
  parentId: id(1),
  parentName: 'Circle 1',
});
const problem = (status: number, code: string, detail: string) =>
  HttpResponse.json(
    { type: 'about:blank', title: code, status, code, detail, requestId: 'r' },
    { status },
  );

interface Sent {
  call: string;
  ifMatch: string | null;
  body: unknown;
}

/** A stand-in API for one unit. `answer` replies to each change; every change is recorded. */
function unitApi(
  unit: UnitDetail,
  answer: (sent: Sent) => Response = () => HttpResponse.json(unit),
): Sent[] {
  const sent: Sent[] = [];
  const change = async ({ request }: { request: Request }) => {
    const text = await request.text();
    const entry: Sent = {
      call: `${request.method} ${new URL(request.url).pathname.replace('/api/v1', '')}`,
      ifMatch: request.headers.get('if-match'),
      body: text ? (JSON.parse(text) as unknown) : null,
    };
    sent.push(entry);
    return answer(entry);
  };
  server.use(
    handlers.me(meAs(['profile.view', 'units.view', 'units.manage'])),
    http.get('*/api/v1/units', () =>
      HttpResponse.json({ items: [unit, sector(2, 'Sector 1.1'), sector(5, 'Sector 1.2')] }),
    ),
    http.get('*/api/v1/units/:id', () => HttpResponse.json(unit)),
    http.get('*/api/v1/units/:id/members', () =>
      HttpResponse.json({ unit, items: [], nextCursor: null }),
    ),
    http.get('*/api/v1/members/leader-candidates', () =>
      HttpResponse.json({ items: [{ id: id(30), displayName: 'Chitra', bhaktiVriksha: 'Puri' }] }),
    ),
    http.post('*/api/v1/units', change),
    http.patch('*/api/v1/units/:id', change),
    http.post('*/api/v1/units/:id/:action', change),
    http.delete('*/api/v1/units/:id/leaders/:personId', change),
  );
  return sent;
}
const open = (path = `/units/${DWARKA.id}`) =>
  render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const inDialog = async (name: string) =>
  userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));
async function pickChitra(label: string) {
  await userEvent.type(await screen.findByRole('combobox', { name: label }), 'chi');
  // hidden: Mantine fades the dropdown in, and jsdom never finishes the fade.
  await userEvent.click(await screen.findByRole('option', { name: 'Chitra (Puri)', hidden: true }));
}

describe('managing a unit (ADR 0026)', () => {
  it('offers nothing to someone who may not change the unit', async () => {
    unitApi({ ...DWARKA, can: { manage: false, leaders: false } });
    open();
    await screen.findByRole('heading', { level: 2, name: 'Dwarka' });
    expect(screen.queryByRole('button', { name: /Add leader|Rename|Move|Archive/ })).toBeNull();
  });

  it('offers a leader only what concerns leaders', async () => {
    unitApi({ ...DWARKA, can: { manage: false, leaders: true } });
    open();
    expect(await screen.findByRole('button', { name: 'Add leader' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Asha' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hand over|Rename|Move|Archive/ })).toBeNull();
  });

  it('H28: does not offer to remove the only leader, and says why', async () => {
    unitApi({ ...DWARKA, leaders: [ASHA] });
    open();
    expect(await screen.findByText(/A unit always has a leader/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Asha' })).toBeNull();
  });

  it('hands over to someone picked from any BV, sending If-Match', async () => {
    const sent = unitApi(DWARKA);
    open();
    await press('Hand over from Asha');
    await pickChitra('New leader');
    await inDialog('Hand over');
    await expect
      .poll(() => sent)
      .toEqual([
        {
          call: `POST /units/${DWARKA.id}/handover`,
          ifMatch: '"4"',
          body: { fromPersonId: ASHA.personId, toPersonId: id(30) },
        },
      ]);
  });

  it('removes a leader after a confirm', async () => {
    const sent = unitApi(DWARKA);
    open();
    await press('Remove Bhima');
    expect(sent).toEqual([]);
    await inDialog('Remove');
    await expect
      .poll(() => sent.map((s) => s.call))
      .toEqual([`DELETE /units/${DWARKA.id}/leaders/${BHIMA.personId}`]);
  });

  it('shows a taken name in the dialog, which stays open', async () => {
    unitApi(DWARKA, () => problem(409, 'UNIT_NAME_TAKEN', 'That name is taken.'));
    open();
    await press('Rename');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Name' }), ' 2');
    await inDialog('Rename');
    expect(await screen.findByRole('alert')).toHaveTextContent('That name is taken.');
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Dwarka 2');
  });

  it('H20: says so when someone else changed the unit first', async () => {
    unitApi(DWARKA, () => problem(412, 'VERSION_MISMATCH', 'x'));
    open();
    await press('Remove Bhima');
    await inDialog('Remove');
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this unit');
  });

  it('H14: a move asks about the sector, then the circle, and sends every answer', async () => {
    const sent = unitApi(DWARKA, ({ body }) => {
      const b = body as Record<string, string>;
      if (!b.emptySector) return problem(409, 'SECTOR_WOULD_BE_EMPTY', 'Sector empty?');
      if (!b.emptyCircle) return problem(409, 'CIRCLE_WOULD_BE_EMPTY', 'Circle empty?');
      return HttpResponse.json(DWARKA);
    });
    open();
    await press('Move');
    const select = await screen.findByRole('combobox', { name: 'New sector' });
    await within(select).findByRole('option', { name: 'Sector 1.2' });
    expect(within(select).queryByRole('option', { name: 'Sector 1.1' })).toBeNull(); // it's there
    await userEvent.selectOptions(select, 'Sector 1.2');
    await inDialog('Move');
    expect(await screen.findByText('Sector empty?')).toBeInTheDocument();
    await inDialog('Archive it');
    expect(await screen.findByText('Circle empty?')).toBeInTheDocument();
    await inDialog('Keep it');
    await expect.poll(() => sent).toHaveLength(3);
    expect(sent[2]?.body).toEqual({
      parentId: id(5),
      emptySector: 'archive',
      emptyCircle: 'keep',
    });
  });

  it('H36: archiving the last BV asks about its sector, then returns to the list', async () => {
    const sent = unitApi(DWARKA, ({ body }) =>
      (body as Record<string, string>).emptySector
        ? HttpResponse.json({ archived: [] })
        : problem(409, 'SECTOR_WOULD_BE_EMPTY', 'Sector empty?'),
    );
    open();
    await press('Archive');
    expect(sent).toEqual([]); // nothing until you confirm
    await inDialog('Archive');
    await screen.findByText('Sector empty?');
    await inDialog('Keep it');
    expect(await screen.findByRole('heading', { level: 2, name: 'Units' })).toBeInTheDocument();
    expect(sent.at(-1)?.body).toEqual({ emptySector: 'keep' });
  });
});

describe('adding a unit', () => {
  it('H2: needs a name, a place and a leader; then saves them together', async () => {
    const sent = unitApi(DWARKA);
    open('/units/new');
    await userEvent.selectOptions(await screen.findByLabelText('Kind'), 'Bhakti Vriksha');
    await press('Add unit');
    expect(await screen.findByText('Choose a leader')).toBeInTheDocument();
    expect(screen.getByText('Enter a name')).toBeInTheDocument();
    expect(screen.getByText('Choose where it belongs')).toBeInTheDocument();
    expect(sent).toEqual([]);

    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Mathura');
    await userEvent.selectOptions(screen.getByLabelText('Sector'), 'Sector 1.2');
    await pickChitra('Servant-Leader');
    await press('Add unit');
    expect(await screen.findByRole('heading', { level: 2, name: 'Dwarka' })).toBeInTheDocument();
    expect(sent[0]?.body).toEqual({
      kind: 'bhakti_vriksha',
      name: 'Mathura',
      parentId: id(5),
      leaderId: id(30),
    });
  });

  it('sends people who may not manage units back to the list', async () => {
    unitApi(DWARKA);
    server.use(handlers.me(meAs(['profile.view', 'units.view'])));
    open('/units/new');
    expect(await screen.findByRole('heading', { level: 2, name: 'Units' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add unit' })).toBeNull();
  });
});
