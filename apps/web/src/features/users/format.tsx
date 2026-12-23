import { Badge } from '@mantine/core';
import type { UserSummary } from '@iwapp/shared';

const STATUS_COLOR: Record<UserSummary['status'], string> = {
  invited: 'yellow',
  // teal.9, not green: white text on every Mantine green is under 4.5:1 (green.8 is 3.44:1).
  active: 'teal.9',
  disabled: 'gray',
};

/** invited (hasn't signed in yet) / active / disabled. Text, not colour alone (WCAG 1.4.1). */
export function StatusBadge({ status }: { status: UserSummary['status'] }) {
  return (
    // filled + autoContrast: Mantine picks dark or white text for the colour. The "light" variant
    // put yellow text on pale yellow, which failed WCAG contrast (axe, color-contrast).
    <Badge color={STATUS_COLOR[status]} variant="filled" autoContrast>
      {status}
    </Badge>
  );
}

export function formatWhen(iso: string | null): string {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}
