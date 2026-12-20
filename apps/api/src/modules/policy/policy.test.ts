import { describe, expect, it } from 'vitest';
import { authorize, capabilitiesFor, type PersonResource, type PolicyActor } from './policy.ts';

const DWARKA = 'unit-dwarka';
const UDUPI = 'unit-udupi';

const member: PolicyActor = { personId: 'p-member', isAdmin: false, scopeUnitIds: new Set() };
const dwarkaLeader: PolicyActor = {
  personId: 'p-leader',
  isAdmin: false,
  scopeUnitIds: new Set([DWARKA]),
};
const admin: PolicyActor = { personId: 'p-admin', isAdmin: true, scopeUnitIds: new Set() };

const memberProfile: PersonResource = { type: 'person', id: 'p-member', unitIds: [DWARKA] };
const udupiPerson: PersonResource = { type: 'person', id: 'p-x', unitIds: [UDUPI] };

describe('authorize', () => {
  it('lets anyone read their own profile', () => {
    expect(authorize(member, 'member.read', memberProfile)).toBe(true);
  });

  it('lets a leader read members inside their scope, and only those', () => {
    expect(authorize(dwarkaLeader, 'member.read', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'member.read', udupiPerson)).toBe(false);
  });

  it('does not let a member read someone else', () => {
    expect(authorize(member, 'member.read', udupiPerson)).toBe(false);
  });

  it('lets members edit their own contact details, not others', () => {
    expect(authorize(member, 'member.update', memberProfile)).toBe(true);
    expect(authorize(member, 'member.update', udupiPerson)).toBe(false);
  });

  it('lets a leader edit members in their scope, and only those (Q2, ADR 0015)', () => {
    expect(authorize(dwarkaLeader, 'member.update', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'member.update', udupiPerson)).toBe(false);
  });

  it('lets everyone see the unit tree and its member names (ADR 0015)', () => {
    for (const actor of [member, dwarkaLeader, admin]) {
      expect(authorize(actor, 'unit.list')).toBe(true);
      expect(authorize(actor, 'unit.members')).toBe(true);
    }
  });

  it('still keeps full profiles scoped: a member cannot read another member', () => {
    expect(authorize(member, 'member.read', udupiPerson)).toBe(false);
  });

  it('denies by default: user management is admin-only', () => {
    expect(authorize(member, 'user.invite')).toBe(false);
    expect(authorize(dwarkaLeader, 'user.invite')).toBe(false);
    expect(authorize(admin, 'user.invite')).toBe(true);
  });

  it('lets only leaders and admins list members', () => {
    expect(authorize(member, 'member.list')).toBe(false);
    expect(authorize(dwarkaLeader, 'member.list')).toBe(true);
    expect(authorize(admin, 'member.list')).toBe(true);
  });
});

describe('capabilitiesFor', () => {
  it('gives each role the menus its permissions allow', () => {
    expect(capabilitiesFor(member)).toEqual(['profile.view', 'units.view']);
    expect(capabilitiesFor(dwarkaLeader)).toEqual(['profile.view', 'members.view', 'units.view']);
    expect(capabilitiesFor(admin)).toEqual([
      'profile.view',
      'members.view',
      'units.view',
      'members.create',
      'users.manage',
      'audit.view',
    ]);
  });
});
