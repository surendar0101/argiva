/**
 * Who may change what on a product with a saved price or a published one: a Manager cannot clear a
 * saved price and the Owner can; a Catalog Editor sees a published product's photos but cannot change
 * them or publish; requests sent straight to the server are refused to those who may not, and
 * between products. Each request is the Owner's own, caught on its way out and sent by someone else;
 * at the end the same request from the Owner works, so the earlier ones were real.
 */
import { catalogPhotos, catalogPieces, catalogProducts } from '@argiva/db';
import { asc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { accessible, expect, signIn, test } from './admin-fixtures';
import { captureAction, expectRefused, passwordOnly, send, signedIn, type CapturedAction } from './admin-requests';
import { seedProduct } from './product-seed';
import { addOwnPerson } from './test-people';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

const NOT_ALLOWED = 'You do not have permission to do this.';

test('a Manager cannot clear a saved price, and the Owner can', async ({ page, db, openBrowser }) => {
  // Several sign-ins in several browsers.
  test.slow();
  const owner = await addOwnPerson(db, 'owner');
  const manager = await addOwnPerson(db, 'manager');
  const editor = await addOwnPerson(db, 'catalog_editor');
  const { product, pieces } = await seedProduct(db, {
    tracking: 'piece',
    method: 'calculator',
    tag: owner.id.slice(0, 8),
    createdBy: owner.id,
  });
  const piece = pieces[0]!;
  const stored = async () => (await db.select().from(catalogPieces).where(eq(catalogPieces.id, piece.id)))[0]!;
  const path = `/admin/products/${product.id}`;

  // The Manager is told to ask, and has no form to change the weight with.
  const asManager = await signedIn(openBrowser, manager);
  await asManager.emulateMedia({ reducedMotion: 'reduce' });
  await asManager.goto(path, { waitUntil: 'networkidle' });
  await expect(asManager.getByText('This piece has a saved price, so only the Owner can change its weight.')).toBeVisible();
  await expect(asManager.getByText(`Change the weight of ${piece.code}`)).toHaveCount(0);
  await accessible(asManager);

  // The same request sent straight to the server is refused too.
  await signIn(page, owner);
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.getByText(`Change the weight of ${piece.code}`).click();
  await page.getByLabel(`Weight of ${piece.code} (grams)`).fill('12');
  const action = await captureAction(page, page.getByRole('button', { name: `Save weight of ${piece.code}` }));
  const unchanged = async () => {
    expect(await stored()).toMatchObject({ weightCentigrams: 1000, state: 'available', priceBeforeGstPaise: 80000 });
  };
  await expectRefused(
    action,
    {
      wrongRoles: [
        { who: 'a Manager', page: asManager },
        { who: 'a Catalog Editor', page: await signedIn(openBrowser, editor) },
      ],
      withoutCode: await passwordOnly(openBrowser, owner),
      stranger: await openBrowser(),
    },
    unchanged,
    'saved price',
  );

  // The Owner may: the weight changes and the price goes, until a new one is set.
  expect((await send(page, action)).text).toContain('Piece saved.');
  expect(await stored()).toMatchObject({ weightCentigrams: 1200, state: 'waiting_price', priceBeforeGstPaise: null });
});

const jpeg = (r: number) =>
  sharp({ create: { width: 900, height: 600, channels: 3, background: { r, g: 120, b: 160 } } }).jpeg().toBuffer();

test('a Catalog Editor cannot change a published product, however the request is sent', async ({ page, db, openBrowser }) => {
  // Several sign-ins in several browsers, and many requests.
  test.setTimeout(240_000);
  const owner = await addOwnPerson(db, 'owner');
  const editor = await addOwnPerson(db, 'catalog_editor');
  const tag = owner.id.slice(0, 8);
  const mine = await seedProduct(db, { tracking: 'count', method: 'piece_rate', tag, createdBy: owner.id });
  const other = await seedProduct(db, { tracking: 'count', method: 'calculator', tag: `${tag}2`, createdBy: owner.id, photos: 2 });
  const path = `/admin/products/${mine.product.id}`;
  const photoIds = async (productId: string) =>
    (await db.select().from(catalogPhotos).where(eq(catalogPhotos.productId, productId)).orderBy(asc(catalogPhotos.position))).map(
      (photo) => photo.id,
    );
  const stateOf = async () => (await db.select().from(catalogProducts).where(eq(catalogProducts.id, mine.product.id)))[0]!.state;
  const [otherFirst, otherSecond] = await photoIds(other.product.id);
  const everyone = async () => ({
    editor: await signedIn(openBrowser, editor),
    withoutCode: await passwordOnly(openBrowser, owner),
    stranger: await openBrowser(),
  });

  await signIn(page, owner);
  const { editor: asEditor, withoutCode, stranger } = await everyone();
  const refusedTo = (who: string, extra = {}) => ({ wrongRoles: [{ who, page: asEditor }], withoutCode, stranger, ...extra });

  // Two real photos, added on the Owner's screen, so that they load for everyone who looks.
  await page.goto(path, { waitUntil: 'networkidle' });
  await page
    .getByLabel('Choose', { exact: true })
    .setInputFiles([
      { name: 'one.jpg', mimeType: 'image/jpeg', buffer: await jpeg(200) },
      { name: 'two.jpg', mimeType: 'image/jpeg', buffer: await jpeg(40) },
    ]);
  await expect(page.getByText('2 of 5')).toBeVisible();
  const [first, second] = await photoIds(mine.product.id);
  expect(second).toBeDefined();

  // Really published, by the Owner's own button.
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByTestId('undo-toast')).toContainText('Published');
  expect(await stateOf()).toBe('published');

  // What the Editor sees: the photos, and no way to change them.
  await asEditor.emulateMedia({ reducedMotion: 'reduce' });
  await asEditor.goto(path, { waitUntil: 'networkidle' });
  await expect(asEditor.getByText('This product is published. Only the Owner and Managers can change its photos.')).toBeVisible();
  await expect(asEditor.getByRole('region', { name: 'Photos', exact: true }).getByRole('img')).toHaveCount(2);
  await expect(asEditor.getByLabel('Choose', { exact: true })).toHaveCount(0);
  await expect(asEditor.getByRole('button', { name: /^(Options for|Remove|Move) photo/ })).toHaveCount(0);
  await accessible(asEditor);
  await asEditor.goto(path, { waitUntil: 'networkidle' });
  const theirBar = asEditor.getByRole('region', { name: 'Publishing' });
  await expect(theirBar.getByText(/^Live since /)).toBeVisible();
  await theirBar.getByRole('button', { name: 'More actions' }).click();
  await expect(asEditor.getByRole('dialog').getByRole('button', { name: /publish|Archive/i })).toHaveCount(0);
  await asEditor.keyboard.press('Escape');
  await accessible(asEditor);

  // Between products: this product's screen, but another product's photos, changes nothing.
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Options for photo 2' }).click();
  const reorder = await captureAction(page, page.getByRole('button', { name: 'Move photo 2 earlier' }));
  const swapped: CapturedAction = {
    ...reorder,
    body: Buffer.from(
      reorder
        .body.toString('utf8')
        .replaceAll(first!, otherFirst!)
        .replaceAll(second!, otherSecond!),
    ),
  };
  expect(swapped.body.equals(reorder.body)).toBe(false);
  const answer = await send(page, swapped);
  expect(answer.text).not.toContain('Order saved.');
  expect(await photoIds(other.product.id)).toEqual([otherFirst, otherSecond]);
  expect(await photoIds(mine.product.id)).toEqual([first, second]);

  await page.goto(path, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Options for photo 2' }).click();
  const remove = await captureAction(page, async () => {
    await page.getByRole('button', { name: 'Remove photo 2' }).click();
    await page.getByRole('button', { name: 'Yes, remove photo 2' }).click();
  });
  const wrongPhoto: CapturedAction = { ...remove, body: Buffer.from(remove.body.toString('utf8').replaceAll(second!, otherSecond!)) };
  expect(wrongPhoto.body.equals(remove.body)).toBe(false);
  expect((await send(page, wrongPhoto)).text).not.toContain('Photo removed.');
  expect(await photoIds(other.product.id)).toEqual([otherFirst, otherSecond]);

  // The Editor's and everyone else's own removal is refused; the Owner's goes through.
  await expectRefused(remove, refusedTo('a Catalog Editor'), async () => expect(await photoIds(mine.product.id)).toEqual([first, second]), NOT_ALLOWED);

  expect((await send(page, remove)).text).toContain('Photo removed.');
  expect(await photoIds(mine.product.id)).toEqual([first]);

  // Adding a photo: the request starts with asking for a place to put it.
  await page.goto(path, { waitUntil: 'networkidle' });
  const picture = { name: 'new.jpg', mimeType: 'image/jpeg', buffer: await jpeg(60) };
  const upload = await captureAction(page, () => page.getByLabel('Choose', { exact: true }).setInputFiles(picture));
  await expectRefused(upload, refusedTo('a Catalog Editor'), async () => expect(await photoIds(mine.product.id)).toEqual([first]), NOT_ALLOWED);

  // Unpublishing, then publishing: the Owner's or a Manager's alone.
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'More actions' }).click();
  const unpublish = await captureAction(page, page.getByRole('button', { name: 'Unpublish' }));
  await expectRefused(unpublish, refusedTo('a Catalog Editor'), async () => expect(await stateOf()).toBe('published'));
  expect((await send(page, unpublish)).text).toContain('Unpublished.');
  expect(await stateOf()).toBe('draft');

  await page.goto(path, { waitUntil: 'networkidle' });
  const publish = await captureAction(page, page.getByRole('button', { name: 'Publish', exact: true }));
  await expectRefused(publish, refusedTo('a Catalog Editor'), async () => expect(await stateOf()).toBe('draft'));
  expect((await send(page, publish)).text).toContain('Published.');
  expect(await stateOf()).toBe('published');
});
