import { Text } from '@mantine/core';
import { brand } from '../../brand/brand';
import classes from './brand.module.css';

/** Org name, Founder-Ācārya line and address. Phones get the short Founder-Ācārya line. */
export function BrandFooter() {
  return (
    <footer className={classes.footer}>
      <Text size="xs" c="dimmed">
        <Text span inherit fw={600} c="maroon.8">
          {brand.orgName}
        </Text>
        <Text span inherit visibleFrom="sm">
          {' · '}
          {brand.founderLine}
        </Text>
      </Text>
      <Text size="xs" c="dimmed" hiddenFrom="sm">
        {brand.founderLineShort}
      </Text>
      <Text size="xs" c="dimmed" visibleFrom="sm">
        {brand.address}
      </Text>
    </footer>
  );
}
