import { describe, expect, it } from 'vitest';
import { navItemsFor } from './nav';

describe('navItemsFor', () => {
  it('a member sees their profile and Units (ADR 0015)', () => {
    expect(navItemsFor(['profile.view', 'units.view']).map((i) => i.label)).toEqual([
      'My profile',
      'Units',
    ]);
  });

  it('a leader also sees Members and Units', () => {
    expect(navItemsFor(['profile.view', 'members.view', 'units.view']).map((i) => i.label)).toEqual(
      ['My profile', 'Members', 'Units'],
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
    ).toEqual(['My profile', 'Members', 'Units', 'Users', 'Audit']);
  });
});
