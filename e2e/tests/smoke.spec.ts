import { expect, test } from '@playwright/test';
import { expectAccessible, openMenu, signInAs } from './helpers.ts';

test('the sign-in page loads and is accessible', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { name: 'Congregation Portal' })).toBeVisible();
  await expectAccessible(page);
});

test('a member signs in and sees the shell: their profile and Units', async ({ page }) => {
  await signInAs(page, 'Member (Dwarka BV)');
  await expect(page.getByRole('heading', { name: 'Member' })).toBeVisible();
  await openMenu(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['My profile', 'Units']);
  await expectAccessible(page);
});

test('journey 5: a member corrects their own phone number', async ({ page }) => {
  await signInAs(page, 'Member (Dwarka BV)');
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Phone').fill('98765 43210');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('+919876543210')).toBeVisible(); // normalised by the API
});

test('a BV leader sees Members scoped to their BV, with a Unit column, and can edit them', async ({
  page,
}) => {
  await signInAs(page, 'BV leader (Dwarka)');
  await openMenu(page);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Members' })
    .click();
  await expect(page.getByRole('heading', { name: 'Members' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Unit' })).toBeVisible();
  // Data rows only: the header row has column headers, not cells.
  const rows = page.getByRole('row').filter({ has: page.getByRole('cell') });
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) {
    // The BV leader's own row also says "Servant-Leader", hence "contain", not "equal".
    await expect(row.getByRole('cell').last()).toContainText('Dwarka Bhakti Vriksha');
  }
  await expectAccessible(page);
  await page
    .getByRole('link', { name: /^Member\b/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Member' })).toBeVisible();
  // Leaders edit members in their scope (Q2, ADR 0015).
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
});

test('the Units screen lists circles, sectors and BVs separately, scoped to the user', async ({
  page,
}) => {
  await signInAs(page, 'Admin');
  await openMenu(page);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Units' }).click();
  await expect(page.getByRole('heading', { name: 'Units' })).toBeVisible();
  const dataRows = page.getByRole('row').filter({ has: page.getByRole('cell') });
  await expect(page.getByRole('tab', { name: /Circles/, selected: true })).toBeVisible();
  await expect(dataRows).toHaveCount(3);
  await page.getByRole('tab', { name: /Sectors/ }).click();
  await expect(dataRows).toHaveCount(9);
  await page.getByRole('tab', { name: /Bhakti Vrikshas/ }).click();
  await expect(dataRows).toHaveCount(36);
  await expectAccessible(page);
});

test("a plain member opens another BV and sees its members' names, no contact details", async ({
  page,
}) => {
  await signInAs(page, 'Member (Dwarka BV)');
  await openMenu(page);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Units' }).click();
  await page.getByRole('tab', { name: /Bhakti Vrikshas/ }).click();
  await page.getByRole('link', { name: 'Srirangam Bhakti Vriksha' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Srirangam Bhakti Vriksha' }),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Servant-Leader' })).toBeVisible();
  await expect(page.getByText(/\+91|@example\.com/)).toHaveCount(0);
  await expectAccessible(page);
});

test('signing out returns to the sign-in page, and the session is gone', async ({ page }) => {
  await signInAs(page, 'Admin');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/profile');
  await expect(page).toHaveURL(/\/sign-in$/);
});
