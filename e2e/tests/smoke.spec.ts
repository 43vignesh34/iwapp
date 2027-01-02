import { expect, test } from '@playwright/test';
import { expectAccessible, openMenu, signInAs, signOut } from './helpers.ts';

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
  await signOut(page);
  await page.goto('/profile');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('a BV leader adds a login in their BV, disables it and enables it again (ADR 0017, 0018)', async ({
  page,
}, testInfo) => {
  await signInAs(page, 'BV leader (Dwarka)');
  await openMenu(page);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Users' }).click();
  await expect(page.getByRole('heading', { name: 'Users with app access' })).toBeVisible();
  // Leaders have logins too (ADR 0026), so note who already has one.
  const withLogin = page.getByRole('row').filter({ has: page.getByRole('cell') });
  await expect(withLogin.first()).toBeVisible();
  const taken = await withLogin.getByRole('link').allTextContents();
  await page.getByRole('link', { name: 'Add user' }).click();

  await expect(page.getByRole('heading', { name: 'Add user' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Admin/ })).toHaveCount(0); // leaders never grant Admin
  await page.getByRole('combobox', { name: 'Member' }).click();
  // The picker shows only the leader's scope: every option is in Dwarka. Take the first person
  // without a login; the phone run then skips the one the desktop run added (one database).
  const options = page.getByRole('option').filter({ hasText: 'Dwarka Bhakti Vriksha' });
  await expect(options.first()).toBeVisible();
  const names = (await options.allTextContents()).map((o) => o.replace(/ \(.*\)$/, ''));
  const index = names.findIndex((n) => !taken.includes(n));
  const name = names[index] ?? '';
  const choice = options.nth(index);
  await choice.click();
  const email = `e2e-${testInfo.project.name}@iwapp.test`;
  await page.getByRole('textbox', { name: 'Login email' }).fill(email);
  await page.getByRole('button', { name: 'Add user' }).click();

  await expect(page.getByRole('status')).toContainText(
    `Ask ${name} to sign in with Google using ${email}.`,
  );
  await expect(page.getByText('invited')).toBeVisible();
  await expectAccessible(page);

  // Disable needs a confirm (the dialog is checked for accessibility too); Enable doesn't.
  await page.getByRole('button', { name: 'Disable' }).click();
  const dialog = page.getByRole('dialog', { name: `Disable ${name}'s login?` });
  // Mantine fades the dialog in. axe blends text with opacity, so checking mid-fade "fails"
  // contrast on a slow CI runner (half-transparent dark text looks grey). Wait until it's solid.
  await expect(dialog).toHaveCSS('opacity', '1');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Disable' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('disabled', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Enable' }).click();
  // They never signed in, so enabling puts the login back to invited.
  await expect(page.getByText('invited', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Back to Users' }).click();
  await expect(page.getByRole('row').filter({ hasText: email })).toContainText('invited');
  // The list shows every status badge (invited, active), so axe checks all their colours.
  await expectAccessible(page);
});

test('a BV leader adds a member to their BV, archives them and brings them back (ADR 0021)', async ({
  page,
}, testInfo) => {
  await signInAs(page, 'BV leader (Dwarka)');
  await openMenu(page);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Members' })
    .click();
  await page.getByRole('link', { name: 'Add member' }).click();
  await expect(page.getByRole('heading', { name: 'Add member' })).toBeVisible();
  await expectAccessible(page);

  const name = `E2E Newcomer ${testInfo.project.name}`;
  // The legal name of someone already seeded, so the duplicate check (ADR 0022) always warns.
  await page.getByLabel('Legal name').fill('Test BV Leader');
  await page.getByLabel(/^Display name/).fill(name);
  await page.getByLabel('Locality').fill('Hoodi');
  // No BV picked: a BV leader's new member joins their own BV.
  await page.getByRole('button', { name: 'Add member' }).click();
  await expect(page.getByRole('status')).toContainText('may already be here');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Add anyway' }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  await expect(page.getByText('Dwarka Bhakti Vriksha')).toBeVisible();

  await page.getByRole('button', { name: 'Archive' }).click();
  const dialog = page.getByRole('dialog', { name: `Archive ${name}?` });
  await expect(dialog).toHaveCSS('opacity', '1'); // axe mid-fade misreads contrast (see above)
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText('Archived', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Unarchive' }).click();
  await expect(page.getByRole('button', { name: 'Archive' })).toBeVisible();
});

test('journey 6: a member withdraws consent and their leader stops seeing their details (ADR 0023)', async ({
  page,
}) => {
  await signInAs(page, 'Member (Dwarka BV)');
  await expect(page.getByRole('heading', { name: 'Privacy and consent' })).toBeVisible();
  // No consent yet (desktop run) or withdrawn (the phone run after it): either way, consent first.
  await page.getByRole('button', { name: 'Read the notice and consent' }).click();
  const notice = page.getByRole('dialog', { name: 'Privacy notice' });
  await expect(notice).toHaveCSS('opacity', '1');
  await expectAccessible(page);
  await notice.getByRole('button', { name: 'I agree' }).click();
  await expect(page.getByText(/Consent given .*\(online\)/)).toBeVisible();

  await page.getByRole('button', { name: 'Withdraw consent' }).click();
  const confirm = page.getByRole('dialog', { name: 'Withdraw consent?' });
  await expect(confirm).toHaveCSS('opacity', '1');
  await confirm.getByRole('button', { name: 'Withdraw' }).click();
  await expect(page.getByText(/Consent withdrawn/)).toBeVisible();
  await expectAccessible(page);

  await signOut(page);
  await signInAs(page, 'BV leader (Dwarka)');
  await openMenu(page);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Members' })
    .click();
  await page
    .getByRole('link', { name: /^Member\b/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Member' })).toBeVisible();
  await expect(page.getByText('Hidden by the member').first()).toBeVisible();
});

test('an admin reads the audit log: who changed what (M1 B5)', async ({ page }) => {
  await signInAs(page, 'Admin');
  await openMenu(page);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Audit' }).click();
  await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible();
  // Earlier journeys in this run changed profiles, so the log isn't empty.
  await expect(page.getByRole('row').nth(1)).toBeVisible();
  await expectAccessible(page);
});
