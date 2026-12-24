/** Signing in, the steps before the admin opens, idle sign-out and refusals. */
import { sessions, silverCategories, users } from '@argiva/db';
import { base32 } from '@better-auth/utils/base32';
import { eq } from 'drizzle-orm';
import { alertMessage, enterCode, expect, heading, openForm, signIn, signInWithoutCode, submitSignIn, test, signOut } from './admin-fixtures';
import { addOwnPerson, codeFor } from './test-people';

const SIGN_IN = /\/admin\/sign-in$/;

test('the Owner signs in with password and authenticator code, and signs out', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signInWithoutCode(page, owner);

  // The password alone opens nothing.
  for (const path of ['/admin', '/admin/staff', '/admin/categories', '/admin/settings']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin\/code$/);
  }

  // Wrong unless an unrelated code happens to match (about three chances in a million).
  const current = await codeFor(owner.secret!);
  const wrong = String((Number(current) + 500_000) % 1_000_000).padStart(6, '0');
  await enterCode(page, wrong);
  await expect(alertMessage(page)).toHaveText('That code is not right. Check your app and try again.');
  await expect(page).toHaveURL(/\/admin\/code$/);

  await enterCode(page, await codeFor(owner.secret!));
  await expect(heading(page, 'Today')).toBeVisible();

  await signOut(page);
  await expect(page).toHaveURL(SIGN_IN);
  await page.goBack();
  await page.goto('/admin');
  await expect(page).toHaveURL(SIGN_IN);
});

test('resetting an authenticator shows the Owner a temporary password and stops the old one', async ({ page, db, openBrowser }) => {
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  await signIn(page, owner);
  await page.goto('/admin/staff');
  await page.getByRole('button', { name: `Reset authenticator for ${manager.name}` }).click();
  await page.getByRole('button', { name: 'Yes, reset the authenticator' }).click();
  const temporary = await page
    .getByRole('heading', { name: `Temporary password for ${manager.name}` })
    .locator('xpath=following-sibling::p[1]')
    .innerText();

  const theirs = await openBrowser();
  await submitSignIn(theirs, manager.email, manager.password);
  await expect(alertMessage(theirs)).toBeVisible();
  await expect(theirs).toHaveURL(SIGN_IN);
  await submitSignIn(theirs, manager.email, temporary);
  await expect(theirs).toHaveURL(/\/admin\/change-password$/);
});

test('a temporary password must be changed, then the Manager sets up an authenticator', async ({ page, db, openBrowser }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);

  const tag = owner.id.slice(0, 8);
  const name = `New Manager ${tag}`;
  const email = `new-manager-${tag}@e2e.argiva.test`;
  await openForm(page, '/admin/staff', 'Add person');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('main').getByRole('combobox', { name: 'Role', exact: true }).first().selectOption('manager');
  await page.getByRole('button', { name: 'Add person' }).click();
  const temporary = await page
    .getByRole('heading', { name: `Temporary password for ${name}` })
    .locator('xpath=following-sibling::p[1]')
    .innerText();

  const theirs = await openBrowser();
  await submitSignIn(theirs, email, temporary);
  await expect(theirs).toHaveURL(/\/admin\/change-password$/);
  for (const path of ['/admin', '/admin/enrol', '/admin/categories']) {
    await theirs.goto(path);
    await expect(theirs).toHaveURL(/\/admin\/change-password$/);
  }

  const chosen = `e2e-only-chosen-password-${tag}`;
  await theirs.getByLabel('Temporary password', { exact: true }).fill(temporary);
  await theirs.getByLabel('New password', { exact: true }).fill(chosen);
  await theirs.getByLabel('New password again', { exact: true }).fill(chosen);
  await theirs.getByRole('button', { name: 'Save new password' }).click();

  await expect(theirs).toHaveURL(/\/admin\/enrol$/);
  await theirs.getByLabel('Your password').fill(chosen);
  await theirs.getByRole('button', { name: 'Continue' }).click();
  const key = await theirs.getByText('Cannot scan?').locator('xpath=following-sibling::p[1]').innerText();
  await theirs.getByLabel('I have saved my backup codes').check();
  await theirs.getByLabel('6-digit code').fill(await codeFor(base32.decode(key.replaceAll(' ', ''))));
  await theirs.getByRole('button', { name: 'Finish set-up' }).click();
  await expect(heading(theirs, 'Today')).toBeVisible();

  const [stored] = await db.select().from(users).where(eq(users.email, email));
  expect(stored).toMatchObject({ role: 'manager', mustChangePassword: false });

  // The temporary password no longer works.
  const again = await openBrowser();
  await submitSignIn(again, email, temporary);
  await expect(alertMessage(again)).toHaveText('That email or password is not right.');
});

test('after 30 idle minutes the next page asks to sign in again', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const before = Date.now();
  await signIn(page, owner);

  // The sign-in is good for 30 minutes from the last activity, no longer.
  const [session] = await db.select().from(sessions).where(eq(sessions.userId, owner.id));
  const minutes = (session!.expiresAt.getTime() - before) / 60_000;
  expect(minutes).toBeGreaterThan(29);
  expect(minutes).toBeLessThan(31);

  await page.goto('/admin/staff');
  await expect(heading(page, 'People')).toBeVisible();

  // As if those 30 minutes had passed.
  await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, owner.id));
  await page.goto('/admin/categories');
  await expect(page).toHaveURL(SIGN_IN);
  // The cookie the browser still held does not bring it back.
  await page.goto('/admin');
  await expect(page).toHaveURL(SIGN_IN);
});

test('a save sent after the idle time changes nothing and asks to sign in again', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  await signIn(page, owner);
  const name = `Idle ${owner.id.slice(0, 8)}`;
  await openForm(page, '/admin/categories/new', 'Save category');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Silver rate per gram (rupees)').fill('100');
  await page.getByLabel('Purity', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Finish', { exact: true }).selectOption({ index: 1 });

  await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, owner.id));
  await page.getByRole('button', { name: 'Save category' }).click();

  await expect(page).toHaveURL(SIGN_IN);
  expect(await db.select().from(silverCategories).where(eq(silverCategories.name, name))).toEqual([]);
});

test('an email nobody added is refused, like a wrong password', async ({ page, db }) => {
  const email = `uninvited-${Date.now()}-${test.info().project.name}@e2e.argiva.test`;
  await submitSignIn(page, email, 'e2e-only-uninvited-password');

  await expect(alertMessage(page)).toHaveText('That email or password is not right.');
  await expect(page).toHaveURL(SIGN_IN);
  expect(await page.context().cookies()).toEqual([]);
  await page.goto('/admin');
  await expect(page).toHaveURL(SIGN_IN);
  expect(await db.select().from(users).where(eq(users.email, email))).toEqual([]);

  // Nor can they sign themselves up.
  const signUp = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: new URL(page.url()).origin },
    data: { email, password: 'e2e-only-uninvited-password', name: 'Uninvited' },
  });
  expect(signUp.status()).toBe(404);
  expect(await db.select().from(users).where(eq(users.email, email))).toEqual([]);
});

test('a deactivated person is refused with the same words', async ({ page, db }) => {
  const person = await addOwnPerson(db, 'manager');
  await db.update(users).set({ active: false }).where(eq(users.id, person.id));
  await submitSignIn(page, person.email, person.password);

  await expect(alertMessage(page)).toHaveText('That email or password is not right.');
  expect(await db.select().from(sessions).where(eq(sessions.userId, person.id))).toEqual([]);
});
