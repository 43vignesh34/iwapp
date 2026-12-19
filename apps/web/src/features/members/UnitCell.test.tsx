import { MantineProvider } from '@mantine/core';
import { render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it } from 'vitest';
import { UnitCell } from './UnitCell';

// Read only the cell's wrapper: MantineProvider also injects a <style> tag into the container.
const textOf = (member: ComponentProps<typeof UnitCell>['member']) =>
  render(
    <MantineProvider>
      <div data-testid="cell">
        <UnitCell member={member} />
      </div>
    </MantineProvider>,
  ).getByTestId('cell').textContent;

describe('UnitCell (the Unit column)', () => {
  it('shows a plain member their BV', () => {
    expect(textOf({ bhaktiVriksha: 'Dwarka Bhakti Vriksha', leads: null })).toBe(
      'Dwarka Bhakti Vriksha',
    );
  });

  it('shows a Circle-Servant who is in no BV the circle they lead, with their title', () => {
    expect(
      textOf({ bhaktiVriksha: null, leads: { name: 'Circle 1', kind: 'circle', role: 'leader' } }),
    ).toBe('Circle 1Circle-Servant');
  });

  it("shows a BV's own leader the BV once, with the title under it", () => {
    expect(
      textOf({
        bhaktiVriksha: 'Dwarka Bhakti Vriksha',
        leads: { name: 'Dwarka Bhakti Vriksha', kind: 'bhakti_vriksha', role: 'leader' },
      }),
    ).toBe('Dwarka Bhakti VrikshaServant-Leader');
  });

  it('names the unit when someone leads a different unit from their BV', () => {
    expect(
      textOf({
        bhaktiVriksha: 'Puri Bhakti Vriksha',
        leads: { name: 'Sector 1.2', kind: 'sector', role: 'co_leader' },
      }),
    ).toBe('Puri Bhakti VrikshaCo-leader, Sector 1.2');
  });

  it('says "No unit" when they are in no BV and lead nothing', () => {
    expect(textOf({ bhaktiVriksha: null, leads: null })).toBe('No unit');
  });
});
