import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Signs in through the test-account picker on the real sign-in page. */
export async function signInAs(page: Page, account: string) {
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByRole('combobox', { name: 'Sign in as' }).click();
  await page.getByRole('option', { name: account, exact: true }).click();
  // exact: once Google's script has loaded, its "Sign in with Google" button matches too.
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
}

/** Opens the menu with your name, top right. */
export async function openAccountMenu(page: Page) {
  await page.getByRole('button', { name: /^Account:/ }).click();
  // It fades in. Checked mid-fade, its text "fails" contrast on a slow CI runner.
  await expect(page.getByRole('menu')).toHaveCSS('opacity', '1');
}

/** Signs out and waits for it to finish: until then the old session still works. */
export async function signOut(page: Page) {
  await openAccountMenu(page);
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
}

/** Opens the menu on phones (behind the burger); a no-op on desktop. */
export async function openMenu(page: Page) {
  const burger = page.getByRole('button', { name: 'Toggle menu' });
  if (await burger.isVisible()) await burger.click();
}

/** WCAG 2.1 AA check with axe (spec §7). Fails on serious or critical violations. */
export async function expectAccessible(page: Page) {
  // Wait for every finite CSS animation and transition to finish (e.g. a dialog fading in). axe
  // measures colours as drawn, so mid-fade text "fails" contrast; on a slower CI runner it
  // happened more often. Endless ones (a spinner) are ignored, or this would never return.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
  );
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  // Name the failing elements and what axe measured (for contrast: both colours and the ratio),
  // so a failure says WHERE and WHY, not only which rule.
  expect(
    serious.map(
      (v) =>
        `${v.id}: ${v.help} → ${v.nodes
          .map(
            (n) =>
              `${n.target.join(' ')} [${(n.failureSummary ?? '').replace(/\s+/g, ' ').trim()}]`,
          )
          .join(', ')}`,
    ),
  ).toEqual([]);
}
