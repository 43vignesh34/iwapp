import { describe, expect, it } from 'vitest';
import { authorize, capabilitiesFor, type PersonResource, type PolicyActor } from './policy.ts';

const DWARKA = 'unit-dwarka';
const UDUPI = 'unit-udupi';

const member: PolicyActor = {
  personId: 'p-member',
  isAdmin: false,
  scopeUnitIds: new Set(),
  holdsPost: false,
};
const dwarkaLeader: PolicyActor = {
  personId: 'p-leader',
  isAdmin: false,
  scopeUnitIds: new Set([DWARKA]),
  holdsPost: false,
};
const admin: PolicyActor = {
  personId: 'p-admin',
  isAdmin: true,
  scopeUnitIds: new Set(),
  holdsPost: false,
};

const preacher: PolicyActor = {
  personId: 'p-preacher',
  isAdmin: false,
  scopeUnitIds: new Set([DWARKA, UDUPI]),
  holdsPost: true,
};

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

  it('lets a guardian look after their child’s profile as a member does their own (ADR 0031)', () => {
    const child: PersonResource = {
      type: 'person',
      id: 'p-c',
      unitIds: [UDUPI],
      guardianId: 'p-member',
    };
    for (const action of [
      'member.read',
      'member.update',
      'member.consent',
      'member.visibility',
    ] as const) {
      expect(authorize(member, action, child), action).toBe(true);
      expect(authorize(dwarkaLeader, action, child), action).toBe(false);
    }
    expect(authorize(member, 'member.updateAll', child)).toBe(false);
    expect(authorize(member, 'member.archive', child)).toBe(false);
    expect(authorize(member, 'user.invite', child)).toBe(false);
  });

  it('lets members edit their own contact details, not others', () => {
    expect(authorize(member, 'member.update', memberProfile)).toBe(true);
    expect(authorize(member, 'member.update', udupiPerson)).toBe(false);
  });

  it('lets a leader edit members in their scope, and only those (Q2, ADR 0015)', () => {
    expect(authorize(dwarkaLeader, 'member.update', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'member.update', udupiPerson)).toBe(false);
  });

  it('lets only leaders in scope change every field; a member only their own basics (ADR 0020)', () => {
    expect(authorize(dwarkaLeader, 'member.updateAll', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'member.updateAll', udupiPerson)).toBe(false);
    expect(authorize(member, 'member.updateAll', memberProfile)).toBe(false);
    expect(authorize(member, 'member.update', memberProfile)).toBe(true);
    expect(authorize(admin, 'member.updateAll', udupiPerson)).toBe(true);
  });

  it('lets leaders add and archive members only in their scope (ADR 0021)', () => {
    const intoDwarka: PersonResource = { type: 'person', id: '', unitIds: [DWARKA] };
    const intoNoUnit: PersonResource = { type: 'person', id: '', unitIds: [] };
    expect(authorize(dwarkaLeader, 'member.create', intoDwarka)).toBe(true);
    expect(authorize(dwarkaLeader, 'member.create', intoNoUnit)).toBe(false);
    expect(authorize(admin, 'member.create', intoNoUnit)).toBe(true);
    expect(authorize(member, 'member.create', intoDwarka)).toBe(false);
    expect(authorize(dwarkaLeader, 'member.archive', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'member.archive', udupiPerson)).toBe(false);
  });

  it('consent: self or leaders in scope; visibility: the member alone (ADR 0023)', () => {
    expect(authorize(member, 'member.consent', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'member.consent', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'member.consent', udupiPerson)).toBe(false);
    expect(authorize(member, 'member.visibility', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'member.visibility', memberProfile)).toBe(false);
    expect(authorize(admin, 'member.visibility', udupiPerson)).toBe(true);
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

  it('lets leaders see and add logins in their scope, and only there (ADR 0017)', () => {
    expect(authorize(dwarkaLeader, 'user.list')).toBe(true);
    expect(authorize(dwarkaLeader, 'user.view', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'user.invite', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'user.view', udupiPerson)).toBe(false);
    expect(authorize(dwarkaLeader, 'user.invite', udupiPerson)).toBe(false);
  });

  it('keeps logins away from members, even their own', () => {
    expect(authorize(member, 'user.list')).toBe(false);
    expect(authorize(member, 'user.view', memberProfile)).toBe(false);
    expect(authorize(member, 'user.invite', memberProfile)).toBe(false);
  });

  it('lets leaders disable logins in their scope only; members never (ADR 0018)', () => {
    expect(authorize(dwarkaLeader, 'user.disable', memberProfile)).toBe(true);
    expect(authorize(dwarkaLeader, 'user.disable', udupiPerson)).toBe(false);
    expect(authorize(member, 'user.disable', memberProfile)).toBe(false);
    expect(authorize(admin, 'user.disable', udupiPerson)).toBe(true);
  });

  it('lets only admins grant Admin (ADR 0017)', () => {
    expect(authorize(member, 'user.grantAdmin')).toBe(false);
    expect(authorize(dwarkaLeader, 'user.grantAdmin')).toBe(false);
    expect(authorize(admin, 'user.grantAdmin')).toBe(true);
  });

  it('lets admins and the two posts manage units; nobody else (ADR 0026)', () => {
    expect(authorize(admin, 'unit.manage')).toBe(true);
    expect(authorize(preacher, 'unit.manage')).toBe(true);
    expect(authorize(dwarkaLeader, 'unit.manage')).toBe(false);
    expect(authorize(member, 'unit.manage')).toBe(false);
  });

  it('lets leaders change the leaders of units in their scope only (ADR 0026)', () => {
    const dwarka = { type: 'unit', id: DWARKA } as const;
    expect(authorize(dwarkaLeader, 'unit.leaders', dwarka)).toBe(true);
    expect(authorize(dwarkaLeader, 'unit.leaders', { type: 'unit', id: UDUPI })).toBe(false);
    expect(authorize(member, 'unit.leaders', dwarka)).toBe(false);
  });

  it('gives the two posts no other admin rights (H39, ADR 0026)', () => {
    expect(authorize(preacher, 'user.grantAdmin')).toBe(false);
    expect(authorize(preacher, 'audit.list')).toBe(false);
  });

  it('lets only leaders and admins list members', () => {
    expect(authorize(member, 'member.list')).toBe(false);
    expect(authorize(dwarkaLeader, 'member.list')).toBe(true);
    expect(authorize(admin, 'member.list')).toBe(true);
  });
});

describe('account requests (ADR 0025)', () => {
  const dwarka = { type: 'unit' as const, id: [...dwarkaLeader.scopeUnitIds][0] ?? '' };
  it('a leader answers those for a BV in scope, never one with no BV', () => {
    expect(authorize(dwarkaLeader, 'accountRequest.answer', dwarka)).toBe(true);
    expect(authorize(dwarkaLeader, 'accountRequest.answer', { ...dwarka, id: 'else' })).toBe(false);
    expect(authorize(dwarkaLeader, 'accountRequest.answer')).toBe(false);
  });
  it('the two posts and admins answer any; members none', () => {
    for (const actor of [preacher, admin]) {
      expect(authorize(actor, 'accountRequest.answer')).toBe(true);
    }
    expect(authorize(member, 'accountRequest.list')).toBe(false);
    expect(authorize(member, 'accountRequest.answer', dwarka)).toBe(false);
  });
});

describe('capabilitiesFor', () => {
  it('gives each role the menus its permissions allow', () => {
    expect(capabilitiesFor(member)).toEqual(['profile.view', 'units.view']);
    expect(capabilitiesFor(dwarkaLeader)).toEqual([
      'profile.view',
      'members.view',
      'units.view',
      'users.manage',
      'members.create',
      'requests.answer',
    ]);
    expect(capabilitiesFor(preacher)).toContain('units.manage');
    expect(capabilitiesFor(admin)).toEqual([
      'profile.view',
      'members.view',
      'units.view',
      'units.manage',
      'users.manage',
      'users.grantAdmin',
      'members.create',
      'requests.answer',
      'audit.view',
    ]);
  });
});
