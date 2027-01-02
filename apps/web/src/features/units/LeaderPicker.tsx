import type { LeaderCandidatesResponse, UnitKind } from '@iwapp/shared';
import { Select } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { leaderCandidatesQuery } from './api';

type Candidate = LeaderCandidatesResponse['items'][number];

/** "Radha (Dwarka Bhakti Vriksha)", so namesakes can be told apart. */
const labelOf = (c: Candidate) =>
  c.bhaktiVriksha ? `${c.displayName} (${c.bhaktiVriksha})` : c.displayName;

/**
 * Picks a leader from every BV (ADR 0026). The API offers only people who may lead this kind of
 * unit: they have signed in, and don't already lead one.
 */
export function LeaderPicker({
  kind,
  label,
  value,
  onChange,
  error,
}: {
  kind: UnitKind;
  label: string;
  value: string;
  onChange: (personId: string) => void;
  error?: string;
}) {
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 300);
  // The picked person stays in the options, or the box would go blank on the next search.
  const [picked, setPicked] = useState<Candidate | null>(null);
  const isPicked = picked !== null && q === labelOf(picked);
  const found = useQuery({
    ...leaderCandidatesQuery(kind, q),
    enabled: q.length >= 2 && !isPicked,
  });
  const current = picked?.id === value ? picked : null;
  const options = [
    ...(current ? [current] : []),
    ...(found.data?.items ?? []).filter((c) => c.id !== current?.id),
  ];

  let nothingFound = 'No one found. They must have signed in, and not lead one already.';
  if (q.length < 2) nothingFound = 'Type at least two letters';
  else if (found.isFetching) nothingFound = 'Searching…';
  else if (found.error) nothingFound = found.error.message;

  return (
    <Select
      label={label}
      description={
        kind === 'bhakti_vriksha'
          ? 'Anyone who has signed in. If they are in another Bhakti Vriksha, they leave it.'
          : 'Anyone who has signed in.'
      }
      placeholder="Start typing a name"
      searchable
      // The API already filtered by name; don't filter again by the label.
      filter={({ options: all }) => all}
      data={options.map((c) => ({ value: c.id, label: labelOf(c) }))}
      searchValue={search}
      onSearchChange={setSearch}
      value={value || null}
      onChange={(id) => {
        setPicked(options.find((c) => c.id === id) ?? null);
        onChange(id ?? '');
      }}
      nothingFoundMessage={nothingFound}
      error={error}
    />
  );
}
