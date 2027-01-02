import type { Capability } from '@iwapp/shared';

export interface NavItem {
  label: string;
  to: '/members' | '/units' | '/requests' | '/admin/users' | '/admin/audit';
  /** Shown only if /me lists this capability. The API still checks every request itself. */
  capability: Capability;
}

const ALL_ITEMS: NavItem[] = [
  { label: 'Members', to: '/members', capability: 'members.view' },
  { label: 'Units', to: '/units', capability: 'units.view' },
  { label: 'Requests', to: '/requests', capability: 'requests.answer' },
  { label: 'Users', to: '/admin/users', capability: 'users.manage' },
  { label: 'Audit', to: '/admin/audit', capability: 'audit.view' },
];

/** The side menu: the app's features only. Your own profile is in the account menu, top right.
 * For this user: built from their capabilities, never from their role name (spec §7). */
export function navItemsFor(capabilities: readonly Capability[]): NavItem[] {
  return ALL_ITEMS.filter((item) => capabilities.includes(item.capability));
}
