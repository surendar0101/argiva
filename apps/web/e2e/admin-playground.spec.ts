/** The playground works wholly in the browser and keeps its practice on the device. */
import { silverCategories } from '@argiva/db';
import type { Request } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { expect, heading, signIn, test } from './admin-fixtures';
import { addOwnPerson } from './test-people';

test('practising sends nothing to the server and survives a reload', async ({ page, db }) => {
  const owner = await addOwnPerson(db, 'owner');
  const real = `Copied for practice ${owner.id.slice(0, 8)}`;
  const [category] = await db
    .insert(silverCategories)
    .values({ name: real, ratePaisePerGram: 12300, purity: '92.5', finish: 'plain', lines: [] })
    .returning();

  // Everything the browser sends, from before sign-in.
  const requests: Request[] = [];
  page.context().on('request', (request) => requests.push(request));
  const changing = (from: number) =>
    requests
      .slice(from)
      .filter((request) => !['GET', 'HEAD'].includes(request.method()))
      .map((request) => `${request.method()} ${request.url()}`);

  await signIn(page, owner);
  // The watcher does see requests that send something: signing in made some.
  expect(changing(0).length).toBeGreaterThan(0);

  await page.goto('/admin/playground', { waitUntil: 'networkidle' });
  await expect(heading(page, 'Playground (practice)')).toBeVisible();
  const reset = page.getByRole('button', { name: 'Reset to the samples' });
  await expect(reset).toBeVisible();
  const loaded = requests.length;

  const sample = page.getByRole('region', { name: 'Practice 92.5', exact: true });
  const kada = page.getByRole('region', { name: 'Practice kada', exact: true });
  await expect(kada.getByTestId('new-price')).toHaveText('₹3,192');
  await sample.getByLabel('Silver rate per gram (rupees)').fill('110');
  await expect(kada.getByTestId('new-price')).toHaveText('₹3,433');
  const why = 'Silver went up ₹10 per gram, so this 24.1 g piece rose by ₹241.';
  await expect(kada.getByText(why)).toBeVisible();

  await page.getByLabel('One of your categories').selectOption({ label: real });
  await page.getByRole('button', { name: 'Copy into practice' }).click();
  const copy = page.getByRole('region', { name: real, exact: true });
  await copy.getByLabel('Silver rate per gram (rupees)').fill('200');
  await page.getByRole('checkbox', { name: /Practice kada/ }).check();
  await page.getByRole('button', { name: 'Publish ticked prices (practice)' }).click();
  await expect(kada.getByTestId('saved-price')).toHaveText('₹3,433');
  // Nothing was asked of the server while practising. Fonts and scripts, which the browser may
  // fetch whenever it first needs them, are plain files.
  const asked = requests.slice(loaded).filter((request) => !new URL(request.url()).pathname.startsWith('/_next/static/'));
  expect(asked.map((request) => request.url())).toEqual([]);

  await page.reload({ waitUntil: 'networkidle' });
  await expect(kada.getByTestId('saved-price')).toHaveText('₹3,433');
  await expect(sample.getByLabel('Silver rate per gram (rupees)')).toHaveValue('110');
  await expect(copy.getByLabel('Silver rate per gram (rupees)')).toHaveValue('200');
  expect(changing(loaded)).toEqual([]);

  const [unchanged] = await db.select().from(silverCategories).where(eq(silverCategories.id, category!.id));
  expect(unchanged).toEqual(category);
});
