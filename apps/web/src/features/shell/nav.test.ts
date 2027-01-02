import { describe, expect, it } from 'vitest';
import { navItemsFor } from './nav';

describe('navItemsFor', () => {
  it('a member sees Units, and not their profile: that is in the account menu', () => {
    expect(navItemsFor(['profile.view', 'units.view']).map((i) => i.label)).toEqual(['Units']);
  });

  it('a leader also sees Members and Units', () => {
    expect(navItemsFor(['profile.view', 'members.view', 'units.view']).map((i) => i.label)).toEqual(
      ['Members', 'Units'],
    );
  });

  it('an admin sees everything, in a fixed order', () => {
    expect(
      navItemsFor([
        'users.manage',
        'audit.view',
        'members.create',
        'units.view',
        'members.view',
        'profile.view',
      ]).map((i) => i.label),
    ).toEqual(['Members', 'Units', 'Users', 'Audit']);
  });
});
