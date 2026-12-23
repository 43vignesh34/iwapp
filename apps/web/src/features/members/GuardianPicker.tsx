import type { MemberSummary } from '@iwapp/shared';
import { Select } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { membersListQuery } from './api';

/**
 * Picks a minor's guardian from the members the viewer can see (ADR 0024). The API checks the
 * guardian is another adult member.
 */
export function GuardianPicker({
  current,
  value,
  onChange,
  excludeId,
}: {
  current: { id: string; displayName: string } | null;
  value: string;
  onChange: (id: string) => void;
  excludeId: string;
}) {
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 300);
  const members = useInfiniteQuery(membersListQuery(q));
  const found: Pick<MemberSummary, 'id' | 'displayName'>[] =
    members.data?.pages.flatMap((p) => p.items) ?? [];
  const options = [...(current ? [current] : []), ...found.filter((m) => m.id !== current?.id)]
    .filter((m) => m.id !== excludeId)
    .map((m) => ({ value: m.id, label: m.displayName }));
  return (
    <Select
      label="Guardian"
      description="A parent or guardian who is a member"
      placeholder="Start typing a name"
      searchable
      clearable
      filter={({ options: all }) => all}
      data={options}
      searchValue={search}
      onSearchChange={setSearch}
      value={value || null}
      onChange={(id) => {
        onChange(id ?? '');
      }}
      nothingFoundMessage={members.isFetching ? 'Searching…' : 'No members found'}
    />
  );
}
