import type { QueryClient } from '@tanstack/react-query';
import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
  type RouterHistory,
} from '@tanstack/react-router';
import { meQuery } from './features/auth/api';
import { SignInPage } from './features/auth/SignInPage';
import { useCallback } from 'react';
import { AuditPage } from './features/audit/AuditPage';
import { AddMemberForm } from './features/members/AddMemberForm';
import { PrivacyNoticePage } from './features/members/PrivacyNoticePage';
import { MemberPage, MembersPage, ProfilePage } from './features/members/pages';
import { AppLayout } from './features/shell/AppLayout';
import { AddUnitForm } from './features/units/AddUnitForm';
import { UnitMembersPage } from './features/units/UnitMembersPage';
import { UnitsPage } from './features/units/UnitsPage';
import { RequestAccessPage } from './features/requests/RequestAccessPage';
import { RequestsPage } from './features/requests/RequestsPage';
import { AddUserForm } from './features/users/AddUserForm';
import { UserPage } from './features/users/UserPage';
import { UsersPage } from './features/users/UsersPage';

interface RouterContext {
  queryClient: QueryClient;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({ component: Outlet });

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  component: SignInPage,
});

/** For someone Google confirmed who has no login yet, so it sits outside the signed-in app. */
const requestAccessRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/request-access',
  component: RequestAccessPage,
});

/** Every signed-in page sits under this layout. It checks /me BEFORE rendering anything. */
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  beforeLoad: async ({ context }) => {
    // Uses the cached /me if it's fresh (staleTime in meQuery), otherwise fetches it.
    const me = await context.queryClient.query(meQuery);
    if (!me) throw redirect({ to: '/sign-in' });
    return { me };
  },
  component: AppLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/profile' });
  },
});

const profileRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/profile',
  // ?edit=true opens the edit form, so the account menu can link straight to it.
  validateSearch: (search: Record<string, unknown>): { edit?: true } =>
    search.edit === true ? { edit: true } : {},
  component: function ProfileRouteComponent() {
    const { edit } = profileRoute.useSearch();
    const navigate = profileRoute.useNavigate();
    return (
      <ProfilePage
        edit={{
          on: edit === true,
          set: (on) => void navigate({ search: on ? { edit: true } : {}, replace: true }),
        }}
      />
    );
  },
});

const privacyRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/privacy',
  component: PrivacyNoticePage,
});

const membersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/members',
  // Same rule as the menu: no capability, no page. (The API would answer 403 anyway.)
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('members.view')) throw redirect({ to: '/profile' });
  },
  component: MembersPage,
});

// A static path wins over $id, so /members/new never reaches the profile route.
const addMemberRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/members/new',
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('members.create')) throw redirect({ to: '/profile' });
  },
  component: function AddMemberRouteComponent() {
    const navigate = addMemberRoute.useNavigate();
    return (
      <AddMemberForm onAdded={(id) => void navigate({ to: '/members/$id', params: { id } })} />
    );
  },
});

const memberRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/members/$id',
  component: function MemberRouteComponent() {
    const { id } = memberRoute.useParams();
    return <MemberPage id={id} />;
  },
});

const unitsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/units',
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('units.view')) throw redirect({ to: '/profile' });
  },
  component: UnitsPage,
});

const addUnitRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/units/new',
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('units.manage')) throw redirect({ to: '/units' });
  },
  component: function AddUnitRouteComponent() {
    const navigate = addUnitRoute.useNavigate();
    return <AddUnitForm onAdded={(id) => void navigate({ to: '/units/$id', params: { id } })} />;
  },
});

const unitRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/units/$id',
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('units.view')) throw redirect({ to: '/profile' });
  },
  component: function UnitRouteComponent() {
    const { id } = unitRoute.useParams();
    return <UnitMembersPage id={id} />;
  },
});

const requestsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/requests',
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('requests.answer')) throw redirect({ to: '/profile' });
  },
  component: RequestsPage,
});

const usersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/users',
  // The search lives in the URL (?q=radha), so Back and bookmarks keep it.
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search.q === 'string' && search.q !== '' ? { q: search.q } : {},
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('users.manage')) throw redirect({ to: '/profile' });
  },
  component: function UsersRouteComponent() {
    const { q = '' } = usersRoute.useSearch();
    const navigate = usersRoute.useNavigate();
    // replace: typing shouldn't add one history entry per keystroke.
    const onSearch = useCallback(
      (next: string) => void navigate({ search: next ? { q: next } : {}, replace: true }),
      [navigate],
    );
    return <UsersPage q={q} onSearch={onSearch} />;
  },
});

// A static path wins over $id, so /admin/users/new never reaches the detail route.
const addUserRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/users/new',
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('users.manage')) throw redirect({ to: '/profile' });
  },
  component: function AddUserRouteComponent() {
    const navigate = addUserRoute.useNavigate();
    return (
      <AddUserForm
        onAdded={(id) =>
          void navigate({ to: '/admin/users/$id', params: { id }, search: { added: true } })
        }
      />
    );
  },
});

const userRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/users/$id',
  // ?added=true right after Add user, to show "Ask them to sign in".
  validateSearch: (search: Record<string, unknown>): { added?: boolean } =>
    search.added === true || search.added === 'true' ? { added: true } : {},
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('users.manage')) throw redirect({ to: '/profile' });
  },
  component: function UserRouteComponent() {
    const { id } = userRoute.useParams();
    const { added = false } = userRoute.useSearch();
    return <UserPage id={id} justAdded={added} />;
  },
});

const auditRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/audit',
  // ?entityId=… narrows it to one member's history (the profile's "History" link).
  validateSearch: (search: Record<string, unknown>): { entityId?: string } =>
    typeof search.entityId === 'string' && search.entityId !== ''
      ? { entityId: search.entityId }
      : {},
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('audit.view')) throw redirect({ to: '/profile' });
  },
  component: function AuditRouteComponent() {
    const { entityId } = auditRoute.useSearch();
    return <AuditPage entityId={entityId} />;
  },
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  requestAccessRoute,
  appRoute.addChildren([
    indexRoute,
    profileRoute,
    privacyRoute,
    membersRoute,
    addMemberRoute,
    memberRoute,
    unitsRoute,
    addUnitRoute,
    unitRoute,
    requestsRoute,
    usersRoute,
    addUserRoute,
    userRoute,
    auditRoute,
  ]),
]);

export function createAppRouter(queryClient: QueryClient, history?: RouterHistory) {
  return createRouter({ routeTree, context: { queryClient }, history, defaultPreload: 'intent' });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
