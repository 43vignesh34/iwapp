import { MemberLoginFilterSchema } from '@iwapp/shared';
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
import { MemberPage, MembersPage, ProfilePage, type MembersSearch } from './features/members/pages';
import { AppLayout } from './features/shell/AppLayout';
import { AddUnitForm } from './features/units/AddUnitForm';
import { UnitMembersPage } from './features/units/UnitMembersPage';
import { UnitsPage } from './features/units/UnitsPage';
import { RequestAccessPage } from './features/requests/RequestAccessPage';
import { RequestsPage } from './features/requests/RequestsPage';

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
  // The search and filter live in the URL (?q=radha&login=none), so Back and bookmarks keep them.
  // undefined, not left out: the router keeps what the URL said for a key that isn't returned.
  validateSearch: (search: Record<string, unknown>): MembersSearch => ({
    q: typeof search.q === 'string' && search.q !== '' ? search.q : undefined,
    login: MemberLoginFilterSchema.safeParse(search.login).data,
  }),
  // Same rule as the menu: no capability, no page. (The API would answer 403 anyway.)
  beforeLoad: ({ context }) => {
    if (!context.me.capabilities.includes('members.view')) throw redirect({ to: '/profile' });
  },
  component: function MembersRouteComponent() {
    const search = membersRoute.useSearch();
    const navigate = membersRoute.useNavigate();
    // replace: typing shouldn't add one history entry per keystroke.
    const onChange = useCallback(
      (change: MembersSearch) =>
        void navigate({ search: (prev) => ({ ...prev, ...change }), replace: true }),
      [navigate],
    );
    return <MembersPage {...search} onChange={onChange} />;
  },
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
