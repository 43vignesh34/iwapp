import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, openAccountMenu, openMenu, signInAs, signOut } from './helpers.ts';

test('the sign-in page loads and is accessible', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { name: 'Congregation Portal' })).toBeVisible();
  await expectAccessible(page);
});

test('a member signs in and sees the shell: their profile and Units', async ({ page }) => {
  await signInAs(page, 'Member');
  await expect(page.getByRole('heading', { name: 'Member' })).toBeVisible();
  await openMenu(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['Units']);
  await expectAccessible(page);
});

test('journey 5: a member corrects their own phone number', async ({ page }) => {
  await signInAs(page, 'Member');
  await openAccountMenu(page);
  await expectAccessible(page);
  await page.getByRole('menuitem', { name: 'Edit my profile' }).click();
  await page.getByLabel('Phone').fill('98765 43210');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('+919876543210')).toBeVisible(); // normalised by the API
});

test('a BV leader sees Members scoped to their BV, with a Unit column, and can edit them', async ({
  page,
}) => {
  await signInAs(page, 'Leader');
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
  await signInAs(page, 'Member');
  await openMenu(page);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Units' }).click();
  await page.getByRole('tab', { name: /Bhakti Vrikshas/ }).click();
  await page.getByRole('link', { name: 'Srirangam Bhakti Vriksha' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Srirangam Bhakti Vriksha' }),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Servant-Leader' }).first()).toBeVisible();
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
  await signInAs(page, 'Leader');
  await openMenu(page);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Members' })
    .click();
  // The first member without a login; the phone run then finds the next one (one database).
  await page.getByRole('combobox', { name: 'Login' }).selectOption('No login');
  await expect(page).toHaveURL(/login=none/);
  await expect(page.getByRole('link', { name: 'Member', exact: true })).toHaveCount(0); // has one
  const first = page.getByRole('row').getByRole('link').first();
  const name = (await first.textContent()) ?? '';
  await expectAccessible(page);
  await first.click();

  const card = page.getByRole('region', { name: 'Login' });
  await card.getByRole('button', { name: 'Add login' }).click();
  await expect(card.getByRole('checkbox', { name: /Admin/ })).toHaveCount(0); // leaders never grant Admin
  const email = `e2e-${testInfo.project.name}@iwapp.test`;
  await page.getByRole('textbox', { name: 'Login email' }).fill(email);
  await expectAccessible(page);
  await card.getByRole('button', { name: 'Add login' }).click();

  await expect(page.getByRole('status')).toContainText(
    `Ask ${name} to sign in with Google using ${email}.`,
  );
  await expect(card.getByText('invited')).toBeVisible();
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

  // Back returns to the same filtered list. They have a login now, so they're no longer on it.
  await page.goBack();
  await expect(page.getByRole('combobox', { name: 'Login' })).toHaveValue('none');
  await expect(page.getByRole('row').getByRole('link', { name, exact: true })).toHaveCount(0);
});

test('a BV leader adds a member to their BV, archives them and brings them back (ADR 0021)', async ({
  page,
}, testInfo) => {
  await signInAs(page, 'Leader');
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
  await signInAs(page, 'Member');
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
  // It fades out after the text appears. Checked mid-fade, it "fails" contrast on a slow runner.
  await expect(confirm).toBeHidden();
  await expectAccessible(page);

  await signOut(page);
  await signInAs(page, 'Leader');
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

/** Types a full name into a leader picker and takes the match. */
async function pickLeader(page: Page, label: string | RegExp, legalName: string) {
  await page.getByRole('combobox', { name: label }).fill(legalName);
  // Inside the picker's own list: a plain dropdown on the page has options too.
  await page.getByRole('listbox', { name: label }).getByRole('option').first().click();
}

test('journeys 1 and 7: an admin builds a circle, hands over, moves a BV and archives it all (ADR 0026)', async ({
  page,
}) => {
  await signInAs(page, 'Admin');
  const addUnit = async (kind: string, name: string, leader: string, parent?: [string, string]) => {
    await page.goto('/units');
    await page.getByRole('link', { name: 'Add unit' }).click();
    await page.getByLabel('Kind').selectOption(kind);
    await page.getByRole('textbox', { name: 'Name' }).fill(name);
    if (parent) await page.getByLabel(parent[0], { exact: true }).selectOption(parent[1]);
    await pickLeader(page, /Servant/, leader);
    await page.getByRole('button', { name: 'Add unit' }).click();
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  };

  // H2: a unit can't be added without a leader.
  await page.goto('/units/new');
  await page.getByLabel('Kind').selectOption('Circle');
  await page.getByRole('textbox', { name: 'Name' }).fill('No leader');
  await page.getByRole('button', { name: 'Add unit' }).click();
  await expect(page.getByText('Choose a leader')).toBeVisible();
  await expectAccessible(page);

  await addUnit('Circle', 'E2E circle', 'Test BV Leader');
  await addUnit('Sector', 'E2E sector', 'Test Other Leader', ['Circle', 'E2E circle']);
  const sectorUrl = page.url();

  // H17: hand over the sector. H28: its only leader can't simply be removed.
  await expect(page.getByText(/A unit always has a leader/)).toBeVisible();
  await page.getByRole('button', { name: /^Hand over from/ }).click();
  const dialog = page.getByRole('dialog');
  await pickLeader(page, 'New leader', 'Test Supervising Preacher');
  await expect(dialog).toHaveCSS('opacity', '1');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Hand over' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Hand over from Preacher' })).toBeVisible();

  // H12: moving the sector's only BV away asks about the sector. Keep it.
  await addUnit('Bhakti Vriksha', 'E2E BV', 'Test Supervising Preacher', ['Sector', 'E2E sector']);
  const move = async (to: string) => {
    await page.getByRole('button', { name: 'Move' }).click();
    await dialog.getByLabel('New sector').selectOption(to);
    await dialog.getByRole('button', { name: 'Move' }).click();
  };
  await move('Sector 1.1');
  await expect(dialog.getByText(/This leaves E2E sector with no Bhakti Vrikshas/)).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Keep it' }).click();
  await expect(page.getByText(/Bhakti Vriksha in Sector 1\.1/)).toBeVisible();
  await move('E2E sector'); // Sector 1.1 has others, so no question
  await expect(page.getByText(/Bhakti Vriksha in E2E sector/)).toBeVisible();

  // H35, H14: archiving the sector takes its BV along, and asks about the circle.
  await page.goto(sectorUrl);
  await page.getByRole('button', { name: 'Archive' }).click();
  await dialog.getByRole('button', { name: 'Archive' }).click();
  await expect(dialog.getByText(/This leaves E2E circle with no sectors/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Archive it' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Units' })).toBeVisible();
  // Everything this test made is gone again, so the other journeys see the seeded tree.
  await expect(page.getByRole('rowheader')).toHaveCount(3);
  await page.getByRole('tab', { name: /Bhakti Vrikshas/ }).click();
  await expect(page.getByRole('rowheader')).toHaveCount(36);
});

test("a BV leader adds and removes a leader; a unit's only leader can't be disabled (ADR 0026)", async ({
  page,
}) => {
  await signInAs(page, 'Leader');
  await page.goto('/units');
  await page.getByRole('tab', { name: /Bhakti Vrikshas/ }).click();
  await page.getByRole('link', { name: 'Dwarka Bhakti Vriksha' }).click();
  await page.getByRole('button', { name: 'Add leader' }).click();
  const dialog = page.getByRole('dialog');
  await pickLeader(page, 'Leader', 'Test Supervising Preacher');
  await dialog.getByRole('button', { name: 'Add leader' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Rename' })).toHaveCount(0); // leaders only
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Remove Preacher' }).click();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Remove Preacher' })).toBeHidden();
  await signOut(page);

  // H30: the test circle leader is the only leader of Circle 1.
  await signInAs(page, 'Admin');
  // Search finds the login email too.
  await page.goto('/members?q=circle-leader@iwapp.test');
  await page.getByRole('row').getByRole('link').first().click();
  await page.getByRole('button', { name: 'Disable' }).click();
  await dialog.getByRole('button', { name: 'Disable' }).click();
  await expect(page.getByRole('alert')).toContainText('the only leader of Circle 1');
  const login = page.getByRole('region', { name: 'Login' });
  await expect(login.getByText('active', { exact: true })).toBeVisible();
});

test('someone without a login asks for access, and withdraws (ADR 0025, 0028)', async ({
  page,
}) => {
  await page.goto('/sign-in');
  await page.getByRole('combobox', { name: 'Sign in as' }).click();
  await page.getByRole('option', { name: 'Someone new (no login)' }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ask for access' })).toBeVisible();
  await page.getByLabel('Your name').fill('Test Newcomer');
  await page.getByLabel('Area you live in').fill('Hoodi');
  await page.getByRole('button', { name: 'Ask for access' }).click();
  await expect(page.getByText(/You need to agree/)).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Read the privacy notice' }).click();
  const notice = page.getByRole('dialog', { name: 'Privacy notice' });
  await expect(notice).toHaveCSS('opacity', '1');
  await expectAccessible(page);
  await notice.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('checkbox', { name: 'I agree to the privacy notice' }).check();
  await page.getByRole('button', { name: 'Ask for access' }).click();
  await expect(page.getByText('Your request is pending.')).toBeVisible();
  await expectAccessible(page);

  // They are still not in: the app sends them back to sign in.
  await page.goto('/units');
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByRole('combobox', { name: 'Sign in as' }).click();
  await page.getByRole('option', { name: 'Someone new (no login)' }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Withdraw my request' }).click();
  await expect(page.getByLabel('Your name')).toBeVisible();
});

test('journey 8: a stranger asks for access, and a BV leader approves (ADR 0025)', async ({
  page,
}, testInfo) => {
  // Its own account per run, because approving is for good (desktop and phone share a database).
  const email = `stranger-${testInfo.project.name}@iwapp.test`;
  const name = `Stranger ${testInfo.project.name}`;
  const signInByApi = () => page.request.post('/api/v1/auth/test-login', { data: { email } });
  expect((await signInByApi()).status()).toBe(403);
  await page.goto('/request-access');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Area you live in').fill('Hoodi');
  await page.getByLabel('Bhakti Vriksha you attend').selectOption('Dwarka Bhakti Vriksha');
  await page.getByRole('checkbox', { name: 'I agree to the privacy notice' }).check();
  await page.getByRole('button', { name: 'Ask for access' }).click();
  await expect(page.getByText('Your request is pending.')).toBeVisible();

  await signInAs(page, 'Leader');
  await openMenu(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: /Requests/ }).click();
  const request = page.getByRole('region', { name: `Request from ${name}` });
  await expect(request).toContainText('Dwarka Bhakti Vriksha');
  await expectAccessible(page);
  await request.getByRole('button', { name: 'Approve' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveCSS('opacity', '1');
  // The phone run finds the desktop run's "Stranger" as a likely match, and says it's someone new.
  const isNew = dialog.getByRole('radio', { name: 'No, add a new member' });
  await expect(dialog.getByText(/added as a new member|someone we already have/)).toBeVisible();
  if (await isNew.isVisible()) await isNew.check();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status')).toContainText(`${name} can now sign in with Google`);
  await expect(dialog).toBeHidden(); // not mid-fade, as in journey 6
  await expectAccessible(page);
  await signOut(page);

  expect((await signInByApi()).status()).toBe(204);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByText('Dwarka Bhakti Vriksha')).toBeVisible();
  await expect(page.getByText(/Consent given .*\(online\)/)).toBeVisible();
  await signOut(page);

  // H41, H42: an admin makes them a leader of another BV. Dwarka's leader is told, and marks it read.
  await signInAs(page, 'Admin');
  await page.goto('/units');
  await page.getByRole('tab', { name: /Bhakti Vrikshas/ }).click();
  await page.getByRole('link', { name: 'Puri Bhakti Vriksha' }).click();
  await page.getByRole('button', { name: 'Add leader' }).click();
  await pickLeader(page, 'Leader', name);
  await dialog.getByRole('button', { name: 'Add leader' }).click();
  await expect(dialog).toBeHidden();
  await signOut(page);

  await signInAs(page, 'Leader');
  await page.goto('/requests');
  const notices = page.getByRole('region', { name: 'Notices' });
  await expect(notices).toContainText(
    `${name} left Dwarka Bhakti Vriksha to lead Puri Bhakti Vriksha.`,
  );
  await expectAccessible(page);
  // Only this one: other journeys promote Dwarka members too, so more notices may remain.
  const read = notices.getByRole('button', { name: `Mark as read: ${name}` });
  await read.click();
  await expect(read).toBeHidden();
});

test('a parent adds their child, and the BV leader is told (ADR 0031)', async ({
  page,
}, testInfo) => {
  // Unlike names: the second run would otherwise be asked whether it's the same child.
  const name = testInfo.project.name === 'desktop' ? 'Nimai Pandit' : 'Lalita Sundari';
  await signInAs(page, 'Member');
  const card = page.getByRole('region', { name: 'My children' });
  await card.getByRole('button', { name: 'Add my child' }).click();
  await card.getByLabel('Child’s name').fill(name);
  await card.getByLabel('Date of birth').fill(`${String(new Date().getFullYear() - 8)}-01-01`);
  await card.getByRole('checkbox', { name: /I am their parent/ }).check();
  await expectAccessible(page);
  await card.getByRole('button', { name: 'Add child' }).click();
  await expect(card.getByRole('status')).toContainText(`${name} was added.`);
  await expectAccessible(page);

  // The child's profile is the parent's to look after, with consent already given.
  await card.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  await expect(page.getByText(/Consent given .*\(online, by their guardian\)/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expectAccessible(page);
  await signOut(page);

  await signInAs(page, 'Leader');
  await page.goto('/requests');
  const notices = page.getByRole('region', { name: 'Notices' });
  await expect(notices).toContainText(`added their child ${name} to Dwarka Bhakti Vriksha.`);
  await expectAccessible(page);
  await notices.getByRole('link', { name }).click();
  // A child's contact details are for the parent and admins (ADR 0024).
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  await expect(page.getByText('Hidden by the member').first()).toBeVisible();
});
