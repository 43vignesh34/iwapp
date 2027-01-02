import type { Capability } from '@iwapp/shared';

/**
 * The ONE place that decides who may do what (spec §6). Pure: no database, no HTTP. Callers
 * load whatever the decision needs (the actor's scope, the resource's units) and pass it in.
 *
 * Deny by default: an action is allowed only if a rule below says so. An action with no rule,
 * or a rule that doesn't match, is denied.
 */

export interface PolicyActor {
  personId: string;
  isAdmin: boolean;
  /** Units this person leads, plus everything below them (hierarchy.scopeUnitIds). */
  scopeUnitIds: ReadonlySet<string>;
  /** Program Director or Supervising Preacher: they manage units too (ADR 0026). */
  holdsPost: boolean;
}

/** A person as the policy sees them: who they are and which units they belong to. */
export interface PersonResource {
  type: 'person';
  id: string;
  unitIds: readonly string[];
  /** Their guardian, set only while they are under 18 (ADR 0031). */
  guardianId?: string;
}

/** A circle, sector or BV. */
export interface UnitResource {
  type: 'unit';
  id: string;
}

export type Resource = PersonResource | UnitResource;

export type Action =
  | 'member.list'
  | 'member.read'
  | 'member.update'
  | 'member.updateAll'
  | 'member.create'
  | 'member.archive'
  | 'member.consent'
  | 'member.visibility'
  | 'child.own'
  | 'audit.list'
  | 'unit.list'
  | 'unit.members'
  | 'unit.manage'
  | 'unit.leaders'
  | 'user.list'
  | 'user.invite'
  | 'user.view'
  | 'user.disable'
  | 'user.grantAdmin'
  | 'accountRequest.list'
  | 'accountRequest.answer'
  | 'notice.own';

type Rule = (actor: PolicyActor, resource: Resource | undefined) => boolean;

const isSelf: Rule = (actor, resource) =>
  resource?.type === 'person' && resource.id === actor.personId;
/** The guardian of someone under 18 looks after their profile as if it were their own. */
const isGuardian: Rule = (actor, resource) =>
  resource?.type === 'person' && resource.guardianId === actor.personId;
const isLeader = (actor: PolicyActor) => actor.scopeUnitIds.size > 0;
const inScope: Rule = (actor, resource) =>
  resource?.type === 'person' && resource.unitIds.some((u) => actor.scopeUnitIds.has(u));

/**
 * Non-admin rules. Admins are allowed everything (spec §6 table, "Admin" column), checked
 * first in authorize(). Anything missing from this table is admin-only.
 */
const RULES: Partial<Record<Action, Rule>> = {
  // Leaders list members in their scope. The list query itself filters by scope.
  'member.list': (actor) => isLeader(actor),
  // Everyone sees their own profile and their children's; leaders see members in their scope.
  'member.read': (actor, resource) =>
    isSelf(actor, resource) || isGuardian(actor, resource) || inScope(actor, resource),
  // Members correct their own fields; leaders edit anyone in their scope, the same scope they can
  // see (Q2, answered in ADR 0015). A BV leader therefore edits only their own BV's members.
  'member.update': (actor, resource) =>
    isSelf(actor, resource) || isGuardian(actor, resource) || inScope(actor, resource),
  // ...but only leaders in scope change every field: legal and initiated name, workplace, year
  // connected, notes (ADR 0020 #3). A member changes their own contact and personal fields.
  'member.updateAll': (actor, resource) => inScope(actor, resource),
  // Leaders add people to a unit in their scope (spec §6 "Create a member"); the resource's
  // unitIds is the unit they'll join. Archiving: leaders in scope, like editing (ADR 0021).
  'member.create': (actor, resource) => inScope(actor, resource),
  'member.archive': (actor, resource) => inScope(actor, resource),
  // Consent (ADR 0023): the member gives or withdraws their own; a leader in scope records one
  // given on paper or in person, or a withdrawal the member asked for. Who sees what is the
  // member's choice alone (admins may set it on their behalf: admins pass every rule).
  // A guardian does both for their child (ADR 0031).
  'member.consent': (actor, resource) =>
    isSelf(actor, resource) || isGuardian(actor, resource) || inScope(actor, resource),
  'member.visibility': (actor, resource) => isSelf(actor, resource) || isGuardian(actor, resource),
  // Add and list your own children (ADR 0031). The service makes you their guardian.
  'child.own': () => true,
  // 'audit.list': no rule, so admins only (spec §6: the audit log is readable only by admins).
  // Everyone signed in sees the whole tree, and the names of every unit's members (ADR 0015).
  // Safe for everyone only because those responses carry basic details: no contact or
  // personal fields. Anything more goes through member.read, which stays scoped.
  'unit.list': () => true,
  'unit.members': () => true,
  // Create, rename, move, archive and hand over units: admins and the two posts (ADR 0026).
  'unit.manage': (actor) => actor.holdsPost,
  // Add and remove leaders: also a unit's own leaders, and those above it (their scope).
  // Post holders cover every unit, including one created since their scope was worked out.
  'unit.leaders': (actor, resource) =>
    resource?.type === 'unit' && (actor.holdsPost || actor.scopeUnitIds.has(resource.id)),
  // Logins (ADR 0017): leaders see and add logins for people in their scope, the same scope as
  // member.read. 'user.list' only asks "may you see any login?"; the others guard one person's.
  'user.list': (actor) => isLeader(actor),
  'user.view': (actor, resource) => inScope(actor, resource),
  'user.invite': (actor, resource) => inScope(actor, resource),
  // Whoever can add a login in scope can switch it off and on again (ADR 0018). Two more rules
  // live in the service, because they need the login itself: an admin's login also needs
  // user.grantAdmin, and nobody (admins included) may disable their own.
  'user.disable': (actor, resource) => inScope(actor, resource),
  // Account requests (ADR 0025): a leader answers those for a BV in their scope. The two posts
  // answer any, including those with no BV, which leaders never see. Admins too, as always.
  'accountRequest.list': (actor) => isLeader(actor) || actor.holdsPost,
  'accountRequest.answer': (actor, resource) =>
    actor.holdsPost || (resource?.type === 'unit' && actor.scopeUnitIds.has(resource.id)),
  // Your own notices. The queries only ever touch rows addressed to the actor.
  'notice.own': () => true,
  // 'user.grantAdmin': no rule, so admin-only. Only an admin can make someone an admin, or
  // disable an admin's login.
};

export function authorize(actor: PolicyActor, action: Action, resource?: Resource): boolean {
  if (actor.isAdmin) return true;
  const rule = RULES[action];
  return rule ? rule(actor, resource) : false;
}

/** What the UI may offer this actor (GET /me). Derived from the same rules, never separately. */
export function capabilitiesFor(actor: PolicyActor): Capability[] {
  const caps: Capability[] = ['profile.view'];
  if (authorize(actor, 'member.list')) caps.push('members.view');
  if (authorize(actor, 'unit.list')) caps.push('units.view');
  if (authorize(actor, 'unit.manage')) caps.push('units.manage');
  if (authorize(actor, 'user.list')) caps.push('users.manage');
  if (authorize(actor, 'user.grantAdmin')) caps.push('users.grantAdmin');
  // Leaders add members too (into their units); admins anywhere (ADR 0021).
  if (actor.isAdmin || isLeader(actor)) caps.push('members.create');
  if (authorize(actor, 'accountRequest.list')) caps.push('requests.answer');
  if (authorize(actor, 'audit.list')) caps.push('audit.view');
  return caps;
}
