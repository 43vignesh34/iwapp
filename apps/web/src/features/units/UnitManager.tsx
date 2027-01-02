import type { ArchiveUnitBody, UnitDetail } from '@iwapp/shared';
import {
  Alert,
  Button,
  Group,
  Modal,
  NativeSelect,
  Paper,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { ApiError } from '../../lib/api';
import {
  addLeader,
  archiveUnit,
  handOver,
  moveUnit,
  removeLeader,
  renameUnit,
  unitKeys,
  unitQuery,
  unitsQuery,
} from './api';
import { LeaderPicker } from './LeaderPicker';
import { LEADER_TITLE } from './titles';

type Leader = UnitDetail['leaders'][number];
type Dialog =
  | { type: 'rename' | 'move' | 'archive' | 'addLeader' }
  | { type: 'removeLeader' | 'handOver'; leader: Leader };

const STALE =
  'Someone else changed this unit. The page now shows the latest; try again if you still need to.';

/** Runs one change: shows its error, and refreshes what it may have changed. */
function useChange(unit: UnitDetail, onDone: () => void) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Returns the API's error code if it refused, so a dialog can ask about it. */
  async function run(change: () => Promise<unknown>, asks: readonly string[] = []) {
    setPending(true);
    setError(null);
    try {
      await change();
      onDone();
      // Leaders and moves change who may see what, so nothing already loaded can be trusted.
      await queryClient.invalidateQueries();
      return undefined;
    } catch (e) {
      if (e instanceof ApiError && e.code && asks.includes(e.code)) return e;
      const stale = e instanceof ApiError && e.status === 412;
      if (stale) await queryClient.invalidateQueries({ queryKey: unitKeys.all });
      setError(stale ? STALE : e instanceof Error ? e.message : 'Something went wrong');
      return undefined;
    } finally {
      setPending(false);
    }
  }
  return { run, pending, error };
}

interface DialogProps {
  unit: UnitDetail;
  onClose: () => void;
}

/** The form every dialog shares: an error, its fields, Cancel and one button. */
function DialogForm({
  error,
  pending,
  action,
  danger,
  disabled,
  onSubmit,
  onClose,
  children,
}: {
  error: string | null;
  pending: boolean;
  action: string;
  danger?: boolean;
  disabled?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <Stack>
        {error && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        {children}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={pending}
            disabled={disabled}
            {...(danger ? { color: 'red.9' } : {})}
          >
            {action}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

function RenameDialog({ unit, onClose }: DialogProps) {
  const { run, pending, error } = useChange(unit, onClose);
  const [name, setName] = useState(unit.name);
  return (
    <DialogForm
      error={error}
      pending={pending}
      action="Rename"
      disabled={name.trim() === ''}
      onSubmit={() => void run(() => renameUnit(unit, name.trim()))}
      onClose={onClose}
    >
      <TextInput
        label="Name"
        maxLength={100}
        value={name}
        onChange={(e) => {
          setName(e.currentTarget.value);
        }}
      />
    </DialogForm>
  );
}

/** Add a leader, or hand over from one: both pick one person. */
function AppointDialog({ unit, from, onClose }: DialogProps & { from?: Leader }) {
  const { run, pending, error } = useChange(unit, onClose);
  const [personId, setPersonId] = useState('');
  return (
    <DialogForm
      error={error}
      pending={pending}
      action={from ? 'Hand over' : 'Add leader'}
      disabled={personId === ''}
      onSubmit={() =>
        void run(() =>
          from
            ? handOver(unit, { fromPersonId: from.personId, toPersonId: personId })
            : addLeader(unit, personId),
        )
      }
      onClose={onClose}
    >
      {from && <Text>{from.displayName} stops leading, and the new leader starts.</Text>}
      <LeaderPicker
        kind={unit.kind}
        label={from ? 'New leader' : 'Leader'}
        value={personId}
        onChange={setPersonId}
      />
    </DialogForm>
  );
}

function RemoveLeaderDialog({ unit, leader, onClose }: DialogProps & { leader: Leader }) {
  const { run, pending, error } = useChange(unit, onClose);
  return (
    <DialogForm
      error={error}
      pending={pending}
      action="Remove"
      danger
      onSubmit={() => void run(() => removeLeader(unit, leader.personId))}
      onClose={onClose}
    >
      <Text>{leader.displayName} stops leading this unit. They stay in their Bhakti Vriksha.</Text>
    </DialogForm>
  );
}

const QUESTION_FIELD: Record<string, keyof ArchiveUnitBody> = {
  SECTOR_WOULD_BE_EMPTY: 'emptySector',
  CIRCLE_WOULD_BE_EMPTY: 'emptyCircle',
};
const QUESTIONS = Object.keys(QUESTION_FIELD);

/**
 * Move and archive can leave a sector, and then its circle, empty. The API refuses until it knows
 * whether to keep or archive that; this asks, then sends the change again with every answer.
 */
function useEmptyQuestions(
  unit: UnitDetail,
  onDone: () => void,
  send: (answers: ArchiveUnitBody) => Promise<unknown>,
) {
  const change = useChange(unit, onDone);
  const [asked, setAsked] = useState<{
    field: keyof ArchiveUnitBody;
    text: string;
    answers: ArchiveUnitBody;
  } | null>(null);

  async function submit(answers: ArchiveUnitBody = {}) {
    const refusal = await change.run(() => send(answers), QUESTIONS);
    const field = refusal?.code && QUESTION_FIELD[refusal.code];
    // Any other error drops the answers: the tree may have changed, so ask afresh.
    setAsked(refusal && field ? { field, text: refusal.message, answers } : null);
  }

  const question = asked && (
    <Stack>
      <Text role="alert">{asked.text}</Text>
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button
          variant="default"
          disabled={change.pending}
          onClick={() => void submit({ ...asked.answers, [asked.field]: 'keep' })}
        >
          Keep it
        </Button>
        <Button
          color="red.9"
          disabled={change.pending}
          onClick={() => void submit({ ...asked.answers, [asked.field]: 'archive' })}
        >
          Archive it
        </Button>
      </Group>
    </Stack>
  );
  return { ...change, submit, question };
}

function MoveDialog({ unit, onClose }: DialogProps) {
  const units = useQuery(unitsQuery);
  const [parentId, setParentId] = useState('');
  const { submit, question, pending, error } = useEmptyQuestions(unit, onClose, (answers) =>
    moveUnit(unit, { parentId, ...answers }),
  );
  if (question) return question;
  return (
    <DialogForm
      error={error}
      pending={pending}
      action="Move"
      disabled={parentId === ''}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <Text>Its leaders and members move with it.</Text>
      <NativeSelect
        label="New sector"
        data={[
          { value: '', label: 'Choose…' },
          ...(units.data?.items ?? [])
            .filter((u) => u.kind === 'sector' && u.id !== unit.parentId)
            .map((u) => ({ value: u.id, label: u.name })),
        ]}
        value={parentId}
        onChange={(e) => {
          setParentId(e.currentTarget.value);
        }}
      />
    </DialogForm>
  );
}

function ArchiveDialog({ unit, onClose }: DialogProps) {
  const navigate = useNavigate();
  const { submit, question, pending, error } = useEmptyQuestions(unit, onClose, async (answers) => {
    await archiveUnit(unit, answers);
    await navigate({ to: '/units' }); // this page's unit is gone
  });
  if (question) return question;
  return (
    <DialogForm
      error={error}
      pending={pending}
      action="Archive"
      danger
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <Text>
        {unit.kind === 'sector'
          ? 'Its Bhakti Vrikshas are archived too. Everyone in them, leaders included, leaves them.'
          : 'Everyone in it, leaders included, leaves it.'}{' '}
        The history is kept, but this can't be undone in the app yet.
      </Text>
    </DialogForm>
  );
}

function titleOf(dialog: Dialog, unit: UnitDetail): string {
  switch (dialog.type) {
    case 'rename':
      return `Rename ${unit.name}`;
    case 'move':
      return `Move ${unit.name}`;
    case 'archive':
      return `Archive ${unit.name}?`;
    case 'addLeader':
      return `Add a leader to ${unit.name}`;
    case 'handOver':
      return `Hand over from ${dialog.leader.displayName}`;
    case 'removeLeader':
      return `Remove ${dialog.leader.displayName} as a leader?`;
  }
}

function DialogBody({ dialog, ...props }: DialogProps & { dialog: Dialog }) {
  switch (dialog.type) {
    case 'rename':
      return <RenameDialog {...props} />;
    case 'move':
      return <MoveDialog {...props} />;
    case 'archive':
      return <ArchiveDialog {...props} />;
    case 'addLeader':
      return <AppointDialog {...props} />;
    case 'handOver':
      return <AppointDialog {...props} from={dialog.leader} />;
    case 'removeLeader':
      return <RemoveLeaderDialog {...props} leader={dialog.leader} />;
  }
}

/**
 * What this user may change about a unit (ADR 0026): nothing for most people, its leaders for
 * leaders in scope, everything for admins and the two posts. The API decides (`can`), and checks
 * again on every change.
 */
export function UnitManager({ id }: { id: string }) {
  const { data: unit } = useQuery(unitQuery(id));
  const [dialog, setDialog] = useState<Dialog | null>(null);
  if (!unit || !(unit.can.manage || unit.can.leaders)) return null;
  const close = () => {
    setDialog(null);
  };
  const only = unit.leaders.length === 1;

  return (
    <Paper withBorder p="md" component="section" aria-labelledby="unit-leaders">
      <Stack>
        <Title order={3} id="unit-leaders">
          {LEADER_TITLE[unit.kind]}
          {only ? '' : 's'}
        </Title>
        {unit.leaders.map((leader) => (
          <Group key={leader.personId} justify="space-between">
            <Text fw={500}>{leader.displayName}</Text>
            <Group gap="xs">
              {unit.can.manage && (
                <Button
                  size="xs"
                  variant="default"
                  aria-label={`Hand over from ${leader.displayName}`}
                  onClick={() => {
                    setDialog({ type: 'handOver', leader });
                  }}
                >
                  Hand over
                </Button>
              )}
              {!only && (
                <Button
                  size="xs"
                  variant="default"
                  aria-label={`Remove ${leader.displayName}`}
                  onClick={() => {
                    setDialog({ type: 'removeLeader', leader });
                  }}
                >
                  Remove
                </Button>
              )}
            </Group>
          </Group>
        ))}
        {only && (
          <Text size="sm" c="dimmed">
            A unit always has a leader. To remove this one, add another first.
          </Text>
        )}
        <Group gap="xs">
          <Button
            onClick={() => {
              setDialog({ type: 'addLeader' });
            }}
          >
            Add leader
          </Button>
          {unit.can.manage && (
            <>
              <Button
                variant="default"
                onClick={() => {
                  setDialog({ type: 'rename' });
                }}
              >
                Rename
              </Button>
              {unit.kind === 'bhakti_vriksha' && (
                <Button
                  variant="default"
                  onClick={() => {
                    setDialog({ type: 'move' });
                  }}
                >
                  Move
                </Button>
              )}
              <Button
                variant="outline"
                color="red.9"
                onClick={() => {
                  setDialog({ type: 'archive' });
                }}
              >
                Archive
              </Button>
            </>
          )}
        </Group>
      </Stack>
      <Modal
        opened={dialog !== null}
        onClose={close}
        title={dialog ? titleOf(dialog, unit) : ''}
        closeButtonProps={{ 'aria-label': 'Close' }}
        centered
      >
        {dialog && <DialogBody dialog={dialog} unit={unit} onClose={close} />}
      </Modal>
    </Paper>
  );
}
