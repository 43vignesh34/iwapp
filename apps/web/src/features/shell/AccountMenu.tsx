import { Avatar, Menu, Text, UnstyledButton } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { signOut, useMe } from '../auth/api';

/** Top right: everything about you (your profile, editing it, signing out). */
export function AccountMenu() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  if (!me) return null;
  const name = me.person.displayName;
  return (
    // Mantine's focus placeholder is a plain div inside role="menu", which axe rejects.
    <Menu position="bottom-end" width={200} withInitialFocusPlaceholder={false}>
      <Menu.Target>
        <UnstyledButton
          aria-label={`Account: ${name}`}
          style={{ display: 'flex', alignItems: 'center', gap: 8 }}
        >
          <Text size="sm" visibleFrom="xs" truncate maw={140}>
            {name}
          </Text>
          <Avatar name={name} color="maroon" />
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item renderRoot={(props) => <Link to="/profile" {...props} />}>My profile</Menu.Item>
        <Menu.Item
          renderRoot={(props) => <Link to="/profile" search={{ edit: true }} {...props} />}
        >
          Edit my profile
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          onClick={() => {
            void signOut(queryClient).then(() => navigate({ to: '/sign-in' }));
          }}
        >
          Sign out
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
