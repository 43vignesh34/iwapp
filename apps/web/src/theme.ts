import { createTheme, type CSSVariablesResolver, type MantineColorsTuple } from '@mantine/core';

/**
 * ISKCON Whitefield colours, taken from iskconwhitefield.org (spec §7: "The temple can supply its
 * logo and colours"; ADR 0014). Shades 0 (lightest) to 9.
 */
const maroon: MantineColorsTuple = [
  '#fbeef0',
  '#f3d6db',
  '#e6aab4',
  '#d97b8b',
  '#cd5468',
  '#c23a51',
  '#a82a40',
  '#902236',
  '#78192c', // the temple's primary. White text on it ≈ 11:1 (WCAG AA needs 4.5:1)
  '#5c1221',
];

/** Accent for DECORATION only (borders, icons). White text on shade 5 is ≈ 3:1: never use it for text. */
const coral: MantineColorsTuple = [
  '#fff0ec',
  '#ffdcd3',
  '#fdb8a6',
  '#fb9377',
  '#f87a5c',
  '#f56748', // the temple's accent
  '#dc5538',
  '#b8432b',
  '#943420',
  '#752816',
];

export const theme = createTheme({
  primaryColor: 'maroon',
  primaryShade: { light: 8, dark: 4 },
  colors: { maroon, coral },
  defaultRadius: 'md',
  // Body text stays on the device's own font: 0 KB to download.
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif',
  // Headings: Noto Serif 500, which renders Sanskrit diacritics properly (brand/fonts.css).
  headings: {
    fontFamily: '"Noto Serif", Georgia, "Times New Roman", serif',
    fontWeight: '500',
  },
});

/**
 * - `--iw-page-bg`: a warm cream page background, like the temple site. Only the page gets it
 *   (brand.module.css); cards (Paper) keep Mantine's white body colour so they stand out.
 * - Mantine's default "dimmed" text (gray.6, #868e96) is 3.3:1 on white, below WCAG AA's 4.5:1.
 *   Use gray.7 (#495057, ~8:1) in light mode instead. Found by the axe check in e2e.
 * - The default field error text (red.6, #fa5252) is 3.1:1 on the cream page: red.9 instead.
 */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: { '--iw-page-bg': '#fdf8f3' },
  light: {
    '--mantine-color-dimmed': 'var(--mantine-color-gray-7)',
    '--mantine-color-error': 'var(--mantine-color-red-9)',
  },
  dark: {},
});
