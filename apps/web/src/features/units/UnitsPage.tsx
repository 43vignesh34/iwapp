import type { UnitKind, UnitSummary } from '@iwapp/shared';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Stack,
  Table,
  Tabs,
  Text,
  Title,
} from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMe } from '../auth/api';
import { unitsQuery } from './api';
import { LEADER_TITLE } from './titles';

interface KindInfo {
  kind: UnitKind;
  /** Tab label. */
  plural: string;
  /** Header for the "unit above" column; null for circles, which have none. */
  parentLabel: string | null;
  /** The leader's title for this level (ADR 0013). */
  leaderTitle: string;
}

const KINDS: KindInfo[] = [
  { kind: 'circle', plural: 'Circles', parentLabel: null, leaderTitle: LEADER_TITLE.circle },
  { kind: 'sector', plural: 'Sectors', parentLabel: 'Circle', leaderTitle: LEADER_TITLE.sector },
  {
    kind: 'bhakti_vriksha',
    plural: 'Bhakti Vrikshas',
    parentLabel: 'Sector',
    leaderTitle: LEADER_TITLE.bhakti_vriksha,
  },
];

function UnitTable({ info, units }: { info: KindInfo; units: UnitSummary[] }) {
  if (units.length === 0) {
    return <Text c="dimmed">No {info.plural.toLowerCase()} yet.</Text>;
  }
  return (
    // Scrolls sideways inside its own box at 360 px, so the page itself never does.
    <Table.ScrollContainer minWidth={440}>
      <Table striped highlightOnHover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th scope="col">Name</Table.Th>
            {info.parentLabel && <Table.Th scope="col">{info.parentLabel}</Table.Th>}
            <Table.Th scope="col">{info.leaderTitle}</Table.Th>
            <Table.Th scope="col" ta="right">
              Members
            </Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {units.map((u) => (
            <Table.Tr key={u.id}>
              <Table.Th scope="row">
                <Anchor
                  fw={500}
                  renderRoot={(props) => <Link to="/units/$id" params={{ id: u.id }} {...props} />}
                >
                  {u.name}
                </Anchor>
              </Table.Th>
              {info.parentLabel && <Table.Td>{u.parentName}</Table.Td>}
              <Table.Td>
                {u.leaderNames.length > 0 ? (
                  u.leaderNames.join(', ')
                ) : (
                  <Text c="red">No leader</Text>
                )}
              </Table.Td>
              <Table.Td ta="right">{u.memberCount}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

/** Circles, sectors and Bhakti Vrikshas, one tab each, scoped by the API to what this user may see. */
export function UnitsPage() {
  const units = useQuery(unitsQuery);
  const { data: me } = useMe();

  return (
    <Stack maw={860}>
      <Group justify="space-between">
        <Title order={2}>Units</Title>
        {me?.capabilities.includes('units.manage') && (
          <Button renderRoot={(props) => <Link to="/units/new" {...props} />}>Add unit</Button>
        )}
      </Group>
      {units.isPending && <Loader aria-label="Loading units" />}
      {units.error && (
        <Alert color="red" role="alert" title="Could not load">
          {units.error.message}
        </Alert>
      )}
      {units.isSuccess && (
        <Tabs
          // Open the highest level the user has: a BV leader lands on their BV, not an empty tab.
          defaultValue={
            KINDS.find((k) => units.data.items.some((u) => u.kind === k.kind))?.kind ?? 'circle'
          }
          keepMounted={false}
        >
          <Tabs.List>
            {KINDS.map((info) => (
              <Tabs.Tab
                key={info.kind}
                value={info.kind}
                rightSection={
                  // No `circle`: it fixes the width to one character, which cut "36" short.
                  <Badge size="sm" variant="light">
                    {units.data.items.filter((u) => u.kind === info.kind).length}
                  </Badge>
                }
              >
                {info.plural}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          {KINDS.map((info) => (
            <Tabs.Panel key={info.kind} value={info.kind} pt="md">
              <UnitTable info={info} units={units.data.items.filter((u) => u.kind === info.kind)} />
            </Tabs.Panel>
          ))}
        </Tabs>
      )}
    </Stack>
  );
}
