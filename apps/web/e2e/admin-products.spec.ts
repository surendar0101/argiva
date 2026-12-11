/**
 * A beginner's path: a list, then a product step by step, on a phone and a computer. One product of
 * each of the four kinds (piece rate or calculator, kept by piece or by count), then the work that
 * passes between roles.
 */
import { catalogPieces, catalogProducts, catalogProductSizes, categories, changeRequests, silverCategories } from '@argiva/db';
import type { Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { expect, heading, SENT_FOR_APPROVAL, signIn, test } from './admin-fixtures';
import { addOwnPerson, type TestDatabase } from './test-people';

test('the Owner makes a size list, then a piece-rate product kept by piece, with pieces and a price', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const tag = `${owner.id.slice(0, 8)}-${Date.now() % 100000}`;
  await signIn(page, owner);

  await page.goto('/admin/lists');
  await page.waitForLoadState('networkidle');
  const fresh = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'New size list' }) });
  await fresh.getByLabel('Name of the list').fill(`Toe ${tag}`);
  await fresh.getByRole('button', { name: 'Add a size' }).click();
  await fresh.getByLabel('Size 1', { exact: true }).fill('6');
  await fresh.getByRole('button', { name: 'Add size list' }).click();
  await expect(page.getByRole('heading', { name: `Toe ${tag}` })).toBeVisible();
  await expect(fresh.getByLabel('Name of the list')).toHaveValue('');

  await page.goto('/admin/products/new');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Name', { exact: true }).fill(`Toe ring ${tag}`);
  await page.getByLabel('Shop category').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Suggest a code' }).click();
  await expect(page.getByLabel('Product code')).not.toHaveValue('');
  await page.getByLabel('Product code').fill(`TR-${tag}`);
  await page.getByLabel('How you keep count').selectOption('piece');
  await page.getByLabel('How the price is set').selectOption('piece_rate');
  await page.getByLabel('Purity', { exact: true }).selectOption('92.5');
  await page.getByLabel('Finish', { exact: true }).selectOption('plain');
  await page.getByLabel('Size list').selectOption({ label: `Toe ${tag}` });
  await page.getByRole('button', { name: 'Save and continue' }).click();

  await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]+\/photos$/);
  await page.getByRole('link', { name: 'Next: sizes and pieces' }).click();
  await expect(page).toHaveURL(/\/sizes$/);
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Size 6').check();
  await page.getByRole('button', { name: 'Save sizes' }).click();
  await expect(page.getByText('Sizes saved.')).toBeVisible();
  // A second save on the same page starts from the new version, not the one first shown.
  await page.getByLabel('Weights in grams').fill('2.5, 3');
  await expect(page.getByTestId('weight-preview')).toHaveText('This adds 2 pieces: 2.5 g, 3 g.');
  await page.getByRole('button', { name: 'Add pieces' }).click();
  await expect(page.getByText(/^Added 2 pieces:/)).toBeVisible();
  await expect(page.getByLabel('Weights in grams')).toHaveValue('');

  await page.getByRole('link', { name: '4 Price' }).click();
  await expect(page.getByRole('button', { name: 'Save price for Size 6' })).toBeEnabled();
  await page.getByLabel('Price of Size 6 in rupees, before GST').fill('450');
  await page.getByRole('button', { name: 'Save price for Size 6' }).click();
  await expect(page.getByText('Saved. The change applies now.')).toBeVisible();

  await page.getByRole('link', { name: '3 Sizes and pieces' }).click();
  await page.getByRole('button', { name: `Mark TR-${tag.toUpperCase()}-1 sold` }).click();
  await expect(page.getByText('Saved. The piece is now: sold.')).toBeVisible();
  await expect(page.getByRole('button', { name: `Put TR-${tag.toUpperCase()}-1 back` })).toBeVisible();

  await page.getByRole('link', { name: '5 Check and publish' }).click();
  await expect(page.getByText(/Once published, it appears in the shop/)).toBeVisible();
  await page.getByRole('button', { name: 'Copy this product' }).click();
  await expect(heading(page, `Toe ring ${tag} (copy)`)).toBeVisible();

  const [saved] = await db.select().from(catalogProducts).where(eq(catalogProducts.code, `TR-${tag.toUpperCase()}`));
  expect(saved).toMatchObject({ state: 'draft', tracking: 'piece', method: 'piece_rate' });
});

const APPLIED = 'Saved. The change applies now.';

const savedProduct = async (db: TestDatabase, code: string) => {
  const [product] = await db.select().from(catalogProducts).where(eq(catalogProducts.code, code));
  const sizes = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, product!.id));
  const pieces = await db
    .select()
    .from(catalogPieces)
    .where(eq(catalogPieces.productId, product!.id))
    .orderBy(catalogPieces.code);
  return { product: product!, sizes, pieces };
};

/** Step 1 for a new product in one size, then step 2 with that size saved. */
async function addOneSizeProduct(
  page: Page,
  product: { name: string; code: string; tracking: 'piece' | 'count'; silver: string | null; sizeWeight?: string },
) {
  await page.goto('/admin/products/new');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Name', { exact: true }).fill(product.name);
  await page.getByLabel('Shop category').selectOption({ index: 1 });
  await page.getByLabel('Product code').fill(product.code);
  await page.getByLabel('How you keep count').selectOption(product.tracking);
  if (product.silver === null) {
    await page.getByLabel('How the price is set').selectOption('piece_rate');
    await page.getByLabel('Purity', { exact: true }).selectOption('92.5');
    await page.getByLabel('Finish', { exact: true }).selectOption('plain');
  } else {
    await page.getByLabel('How the price is set').selectOption('calculator');
    await page.getByLabel('Silver category').selectOption({ label: product.silver });
  }
  await page.getByRole('button', { name: 'Save and continue' }).click();

  await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]+\/photos$/);
  await page.getByRole('link', { name: 'Next: sizes and pieces' }).click();
  await expect(page).toHaveURL(/\/sizes$/);
  await page.waitForLoadState('networkidle');
  // The only size is ticked already.
  await expect(page.getByRole('checkbox', { name: 'One size' })).toBeChecked();
  if (product.sizeWeight) await page.getByLabel('Weight of One size (grams)').fill(product.sizeWeight);
  await page.getByRole('button', { name: 'Save sizes' }).click();
  await expect(page.getByText('Sizes saved.')).toBeVisible();
}

async function setQuantity(page: Page, quantity: string) {
  await page.getByLabel('Quantity of One size').fill(quantity);
  await page.getByRole('button', { name: 'Save quantity of One size' }).click();
  await expect(page.getByText('Quantity saved.')).toBeVisible();
}

async function openStep(page: Page, step: '4 Price' | '5 Check and publish') {
  await page.getByRole('link', { name: step }).click();
  await expect(page.getByRole('link', { name: step })).toHaveAttribute('aria-current', 'step');
  await page.waitForLoadState('networkidle');
}

/** The calculator's suggestion for one size or piece, in paise, as the screen words it. */
async function suggestionFor(page: Page, target: string): Promise<number> {
  const line = page.getByRole('listitem', { name: target, exact: true }).getByText(/^Suggested price before GST:/);
  const [, rupees] = /₹([\d,.]+)/.exec(await line.innerText())!;
  return Math.round(Number(rupees!.replaceAll(',', '')) * 100);
}

async function expectChecked(page: Page) {
  await openStep(page, '5 Check and publish');
  await expect(page.getByText(/Once published, it appears in the shop/)).toBeVisible();
}

/** A silver category of this test's own, so that a calculator product has a rate and a charge. */
async function addSilver(db: TestDatabase, tag: string): Promise<string> {
  const name = `Walk silver ${tag}`;
  const lines = [{ id: 'm', name: 'Making charge', basis: 'per_gram' as const, value: 2000, customerVisible: true }];
  await db.insert(silverCategories).values({ name, ratePaisePerGram: 10000, purity: '92.5', finish: 'plain', lines });
  return name;
}

const freshTag = (id: string) => `${id.slice(0, 8)}-${Date.now() % 100000}`;

test('the Owner enters a piece-rate product kept by count', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const tag = freshTag(owner.id);
  const code = `RC-${tag}`.toUpperCase();
  await signIn(page, owner);
  await addOneSizeProduct(page, { name: `Rate count ${tag}`, code, tracking: 'count', silver: null });
  await setQuantity(page, '7');

  await openStep(page, '4 Price');
  await page.getByLabel('Price of One size in rupees, before GST').fill('450');
  await page.getByRole('button', { name: 'Save price for One size' }).click();
  await expect(page.getByText(APPLIED)).toBeVisible();
  await expectChecked(page);

  const saved = await savedProduct(db, code);
  expect(saved.product).toMatchObject({ state: 'draft', tracking: 'count', method: 'piece_rate' });
  expect(saved.sizes).toMatchObject([{ quantity: 7, priceBeforeGstPaise: 45000 }]);
  expect(saved.pieces).toEqual([]);
});

test('the Owner enters a calculator product kept by count and takes the suggested price', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const tag = freshTag(owner.id);
  const code = `CC-${tag}`.toUpperCase();
  const silver = await addSilver(db, tag);
  await signIn(page, owner);
  await addOneSizeProduct(page, { name: `Calculated count ${tag}`, code, tracking: 'count', silver, sizeWeight: '10' });
  await setQuantity(page, '3');

  await openStep(page, '4 Price');
  const suggested = await suggestionFor(page, 'One size');
  expect(suggested).toBeGreaterThan(0);
  // The box is left empty, which takes the suggestion.
  await page.getByRole('button', { name: 'Save price for One size' }).click();
  await expect(page.getByText(APPLIED)).toBeVisible();
  await expectChecked(page);

  const saved = await savedProduct(db, code);
  expect(saved.product).toMatchObject({ state: 'draft', tracking: 'count', method: 'calculator' });
  expect(saved.sizes).toMatchObject([
    { quantity: 3, weightCentigrams: 1000, priceBeforeGstPaise: suggested, priceHandSet: false },
  ]);
  expect(saved.pieces).toEqual([]);
});

test('the Owner enters a calculator product kept by piece and prices each piece', async ({ page, db }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const tag = freshTag(owner.id);
  const code = `CP-${tag}`.toUpperCase();
  const silver = await addSilver(db, tag);
  await signIn(page, owner);
  await addOneSizeProduct(page, { name: `Calculated piece ${tag}`, code, tracking: 'piece', silver });
  await page.getByLabel('Weights in grams').fill('10, 12.5');
  await page.getByRole('button', { name: 'Add pieces' }).click();
  await expect(page.getByText(/^Added 2 pieces:/)).toBeVisible();

  await openStep(page, '4 Price');
  const suggested: number[] = [];
  for (const piece of [`${code}-1`, `${code}-2`]) {
    suggested.push(await suggestionFor(page, piece));
    await page.getByRole('button', { name: `Save price for ${piece}` }).click();
    const card = page.getByRole('listitem', { name: piece, exact: true });
    await expect(card.getByRole('status').filter({ hasText: APPLIED })).toBeVisible();
  }
  // The heavier piece costs more.
  expect(suggested[1]).toBeGreaterThan(suggested[0]!);
  await expectChecked(page);

  const saved = await savedProduct(db, code);
  expect(saved.product).toMatchObject({ state: 'draft', tracking: 'piece', method: 'calculator' });
  expect(saved.pieces).toMatchObject([
    { weightCentigrams: 1000, state: 'available', priceBeforeGstPaise: suggested[0], priceHandSet: false },
    { weightCentigrams: 1250, state: 'available', priceBeforeGstPaise: suggested[1], priceHandSet: false },
  ]);
});

test("a Manager's price waits for the Owner, then a Catalog Editor restocks the live product", async ({
  page,
  db,
  openBrowser,
}) => {
  test.slow();
  const manager = await addOwnPerson(db, 'manager');
  const owner = await addOwnPerson(db, 'owner');
  const editor = await addOwnPerson(db, 'catalog_editor');
  const tag = freshTag(manager.id);
  const code = `MA-${tag}`.toUpperCase();
  const name = `Asked price ${tag}`;
  const [category] = await db.select().from(categories).limit(1);
  const [product] = await db
    .insert(catalogProducts)
    .values({ name, code, categoryId: category!.id, tracking: 'piece', method: 'piece_rate', purity: '92.5', finish: 'plain' })
    .returning();
  const [size] = await db.insert(catalogProductSizes).values({ productId: product!.id }).returning();
  await db
    .insert(catalogPieces)
    .values({ productId: product!.id, sizeId: size!.id, code: `${code}-1`, state: 'waiting_price' });

  await signIn(page, manager);
  await page.goto(`/admin/products/${product!.id}/price`, { waitUntil: 'networkidle' });
  await page.getByLabel('Price of One size in rupees, before GST').fill('450');
  await page.getByRole('button', { name: 'Send price for One size for approval' }).click();
  await expect(page.getByRole('status').filter({ hasText: SENT_FOR_APPROVAL })).toBeVisible();
  expect((await savedProduct(db, code)).sizes).toMatchObject([{ priceFinalPaise: null }]);

  const theirs = await openBrowser();
  await signIn(theirs, owner);
  const request = theirs.getByRole('listitem').filter({ hasText: `Product code ${code}` });
  await expect(request).toContainText(`Asked by ${manager.name}`);
  await expect(request).toContainText('₹450');
  await request.getByRole('button', { name: /^Approve/ }).click();
  await expect(theirs.getByRole('status').filter({ hasText: 'Approved. The change applies now.' })).toBeVisible();
  await expect(request).toHaveCount(0);
  const approved = await savedProduct(db, code);
  expect(approved.sizes).toMatchObject([{ priceBeforeGstPaise: 45000 }]);
  expect(approved.pieces).toMatchObject([{ state: 'available', priceBeforeGstPaise: 45000 }]);
  const decided = await db.select().from(changeRequests).where(eq(changeRequests.requestedBy, manager.id));
  expect(decided).toMatchObject([{ status: 'approved', decidedBy: owner.id }]);

  // As publishing will leave it; nothing publishes a product before stage 2b.
  await db.update(catalogProducts).set({ state: 'published' }).where(eq(catalogProducts.id, product!.id));
  const restocking = await openBrowser();
  await signIn(restocking, editor);
  await restocking.goto(`/admin/products/${product!.id}`, { waitUntil: 'networkidle' });
  await expect(heading(restocking, name)).toBeVisible();
  await expect(restocking.getByRole('button', { name: 'Save details' })).toHaveCount(0);
  await restocking.goto(`/admin/products/${product!.id}/sizes`, { waitUntil: 'networkidle' });
  await expect(restocking.getByRole('button', { name: 'Save sizes' })).toHaveCount(0);
  await restocking.getByLabel('Or how many pieces').fill('1');
  await restocking.getByRole('button', { name: 'Add pieces' }).click();
  await expect(restocking.getByText(`Added 1 piece: ${code}-2.`)).toBeVisible();
  // At the approved price, so it is on sale at once.
  expect((await savedProduct(db, code)).pieces).toMatchObject([
    { code: `${code}-1` },
    { code: `${code}-2`, state: 'available', priceBeforeGstPaise: 45000 },
  ]);
});

test('Home shows each role only what it can act on', async ({ page, db, openBrowser }) => {
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const editor = await addOwnPerson(db, 'catalog_editor');
  const tag = owner.id.slice(0, 8);
  const [category] = await db.select().from(categories).limit(1);
  // Named to come first, as Home shows only the first few of each list.
  const name = `000 Home ${tag}`;
  const [product] = await db
    .insert(catalogProducts)
    .values({
      name,
      code: `HM-${tag}`.toUpperCase(),
      categoryId: category!.id,
      tracking: 'count',
      method: 'piece_rate',
      purity: '92.5',
      finish: 'plain',
    })
    .returning();
  await db.insert(catalogProductSizes).values({ productId: product!.id, quantity: 1 });

  await signIn(page, owner);
  for (const [title, path] of [
    ['Drafts', ''],
    ['Waiting for a price', '/price'],
    ['Low stock', '/sizes'],
  ] as const) {
    const link = page.getByRole('region', { name: title }).getByRole('link', { name, exact: true });
    await expect(link).toHaveAttribute('href', `/admin/products/${product!.id}${path}`);
  }

  const theirs = await openBrowser();
  await signIn(theirs, editor);
  const low = theirs.getByRole('region', { name: 'Low stock' });
  await expect(low.getByRole('listitem').filter({ hasText: name }).first()).toContainText('One size: 1 left (limit 1)');
  await expect(theirs.getByRole('region', { name: 'Drafts' }).getByRole('link', { name, exact: true })).toBeVisible();
  await expect(theirs.getByRole('region', { name: 'Waiting for a price' })).toHaveCount(0);
  await low.getByRole('link', { name, exact: true }).click();
  await expect(theirs).toHaveURL(/\/sizes$/);
});
