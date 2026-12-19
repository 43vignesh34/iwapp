import { AppShell, Box, Burger, Button, Group, NavLink, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { brand } from '../../brand/brand';
import { signOut, useMe } from '../auth/api';
import { BrandFooter } from '../brand/BrandFooter';
import { BrandLogo } from '../brand/BrandLogo';
import { MantraStrip } from '../brand/MantraStrip';
import classes from '../brand/brand.module.css';
import { navItemsFor } from './nav';

/**
 * The signed-in shell, mobile first (spec §7, A8): at 360 px the menu sits behind a burger;
 * from the "sm" breakpoint up it's a sidebar. Menu items come from /me capabilities.
 * Header: the mantra strip (26 px) over the logo bar (56 px + a 3 px coral line), ADR 0014.
 */
export function AppLayout() {
  const { data: me } = useMe();
  const [opened, { toggle, close }] = useDisclosure();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const items = navItemsFor(me?.capabilities ?? []);

  return (
    <AppShell
      header={{ height: 26 + 56 + 3 }}
      navbar={{ width: 220, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header withBorder={false}>
        <MantraStrip />
        <Group h={59} px="md" justify="space-between" wrap="nowrap" className={classes.bar}>
          <Group gap="sm" wrap="nowrap">
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label="Toggle menu"
            />
            <BrandLogo height={40} />
            <Box>
              <Text ff="heading" fw={500} fz={{ base: 'md', xs: 'lg' }} c="maroon.8" lh={1.1}>
                {brand.appName}
              </Text>
              <Text size="xs" c="dimmed" tt="uppercase" lts="0.06em" visibleFrom="xs">
                {brand.orgName}
              </Text>
            </Box>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Text size="sm" visibleFrom="xs" truncate maw={140}>
              {me?.person.displayName}
            </Text>
            <Button
              variant="subtle"
              size="compact-sm"
              onClick={() => {
                void signOut(queryClient).then(() => navigate({ to: '/sign-in' }));
              }}
            >
              Sign out
            </Button>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs" aria-label="Main">
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={Link}
            to={item.to}
            label={item.label}
            active={pathname.startsWith(item.to)}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>

      <AppShell.Main className={classes.page}>
        <Outlet />
        <BrandFooter />
      </AppShell.Main>
    </AppShell>
  );
}
