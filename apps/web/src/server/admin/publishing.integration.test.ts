// Publishing and unpublishing, and what a published product keeps. Runs against the throwaway
// Postgres (pnpm test:integration). Removing and replacing photos is in photos.integration.test.ts.
import { catalogPhotos, categories, products, productVariants, silverCategories } from '@argiva/db';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import { getProductBySlug, getProductsByCategory, getPublishedProductSlugs, getSearchProducts } from '../../lib/catalog';
import type { ProductDraft } from './product-draft';
import { PRICES_CHANGED } from '../../lib/refusal-messages';
import { priceMark } from '../../lib/price-mark';
import { addPieces, movePiece } from './pieces';
import { savePrice } from './prices';
import { removePhoto } from './photos';
import { getProduct, listProducts } from './product-reads';
import { archiveProduct, copyProduct, restoreProduct, updateProduct } from './products';
import { publishProduct, unpublishProduct } from './publishing';
import { setQuantity } from './stock';

const f = catalogFixtures('publishing');
beforeAll(() => f.setUp());
afterAll(() => f.tearDown());

const full = { description: 'A plain band.', careInstructions: 'Keep dry.' };

async function addPhotoRow(productId: string, pieceId: string | null = null, position = 0) {
  await db
    .insert(catalogPhotos)
    .values({ productId, pieceId, position, keyPrefix: `photos/${productId}/${f.next()}`, width: 640, height: 480, alt: 'x', createdBy: f.owner.id });
}

/** A product by count with everything publishing needs, except what `without` leaves out. */
async function ready(over: Partial<ProductDraft> = {}, without: { photo?: boolean; price?: boolean } = {}) {
  const draft = f.draft({ tracking: 'count', ...full, ...over });
  const { product, size } = await f.withSize(draft, without.price ? {} : priceColumns);
  if (!without.photo) await addPhotoRow(product.id);
  return { product, size, target: { id: product.id, expectedVersion: product.expectedVersion } };
}

async function published(over: Partial<ProductDraft> = {}) {
  const made = await ready(over);
  const { version } = ok(await publishProduct(f.owner, made.target));
  return { ...made, version, input: { ...made.product, expectedVersion: version } };
}

describe('sample photos', () => {
  const sampleOn = async (productId: string) => db.update(catalogPhotos).set({ sample: true }).where(eq(catalogPhotos.productId, productId));

  it('refuses publishing in production when a photo is a sample, and changes nothing', async () => {
    const { target } = await ready();
    await sampleOn(target.id);
    const refused = await publishProduct(f.owner, target, { db, production: true });
    expect(refused).toMatchObject({ ok: false, reason: 'sample_photo', message: 'Replace the sample photos before publishing.' });
    expect((await record(target.id)).state).toBe('draft');
    expect(await actions(target.id)).toEqual(['product.saved']);
  });

  it('allows it outside production, and by default where the app is not production', async () => {
    const first = await ready();
    await sampleOn(first.target.id);
    expect(await publishProduct(f.owner, first.target, { db, production: false })).toMatchObject({ ok: true });
    const second = await ready();
    await sampleOn(second.target.id);
    expect(await publishProduct(f.owner, second.target)).toMatchObject({ ok: true });
  });

  it('publishes in production when no photo is a sample', async () => {
    const { target } = await ready();
    expect(await publishProduct(f.owner, target, { db, production: true })).toMatchObject({ ok: true });
  });
});

const record = async (id: string) => {
  const { state, publishedAt, publishedBy, version } = await f.product(id);
  return { state, publishedAt, publishedBy, version };
};
const actions = async (id: string) => (await f.audit(id)).map((row) => row.action);

describe('publishing', () => {
  it('publishes a complete product, records who and when, and unpublishes it again', async () => {
    const { target } = await ready();
    const live = ok(await publishProduct(f.manager, target));
    expect(live.version).toBe(target.expectedVersion + 1);
    expect(await record(target.id)).toEqual({ state: 'published', publishedAt: expect.any(Date) as Date, publishedBy: f.manager.id, version: live.version });
    const again = { id: target.id, expectedVersion: live.version };
    expect(await publishProduct(f.owner, again)).toMatchObject({ reason: 'nothing_changed' });

    const draft = ok(await unpublishProduct(f.owner, again));
    expect(await record(target.id)).toEqual({ state: 'draft', publishedAt: null, publishedBy: null, version: draft.version });
    expect(await unpublishProduct(f.owner, { id: target.id, expectedVersion: draft.version })).toMatchObject({ reason: 'nothing_changed' });
    expect(await actions(target.id)).toEqual(['product.saved', 'product.published', 'product.unpublished']);
  });

  it.each(['owner', 'manager', 'editor', 'support'] as const)('publishes and unpublishes: %s', async (person) => {
    const allowed = person === 'owner' || person === 'manager';
    const draft = await ready();
    const live = await published();
    const results = [
      await publishProduct(f[person], draft.target),
      await unpublishProduct(f[person], { id: live.product.id, expectedVersion: live.version }),
    ];
    for (const result of results) expect(result).toMatchObject(allowed ? { ok: true } : { ok: false, reason: 'forbidden' });
    expect((await record(draft.product.id)).state).toBe(allowed ? 'published' : 'draft');
    expect((await record(live.product.id)).state).toBe(allowed ? 'draft' : 'published');
  });

  it('checks the role in the database, not the one the viewer carries', async () => {
    const { target } = await ready();
    expect(await publishProduct({ ...f.editor, role: 'owner' }, target)).toMatchObject({ reason: 'forbidden' });
  });

  it.each<[string, Partial<ProductDraft>, { photo?: boolean; price?: boolean }, string]>([
    ['a photo', {}, { photo: true }, 'at least one product photo'],
    ['a description', { description: null }, {}, 'a description'],
    ['care instructions', { careInstructions: null }, {}, 'care instructions'],
    ['a price', {}, { price: true }, 'at least one size with an approved price'],
    ['an available piece', { tracking: 'piece' }, {}, 'at least one available piece'],
  ])('names %s as missing and changes nothing', async (_, over, without, named) => {
    const { target } = await ready(over, without);
    const refused = await publishProduct(f.owner, target);
    expect(refused).toMatchObject({ ok: false, reason: 'not_ready' });
    expect((refused as { message: string }).message).toContain(named);
    expect(await record(target.id)).toMatchObject({ state: 'draft', version: target.expectedVersion });
    expect(await actions(target.id)).toEqual(['product.saved']);
  });

  it('names everything missing at once, and does not count a photo of a piece', async () => {
    const { product, size } = await f.withSize(f.draft());
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    await addPhotoRow(product.id, piece.id);
    const { message } = (await publishProduct(f.owner, { id: product.id, expectedVersion: product.expectedVersion })) as { message: string };
    for (const named of ['product photo', 'a description', 'care instructions', 'available piece']) expect(message).toContain(named);
  });

  it('publishes a product by piece with an available piece, and one by count with none in stock', async () => {
    const byCount = await ready();
    expect(byCount.size.quantity).toBe(0);
    ok(await publishProduct(f.owner, byCount.target));
    const byPiece = await ready({ tracking: 'piece' }, { price: true });
    await f.addPiece(byPiece.product.id, byPiece.size.id, priceColumns);
    ok(await publishProduct(f.owner, byPiece.target));
    ok(await publishProduct(f.owner, (await ready(f.calculator({ tracking: 'count', ...full }))).target));
  });

  it('refuses an old version, an archived product, one that is not there and a bad request', async () => {
    const { target } = await ready();
    const old = { id: target.id, expectedVersion: target.expectedVersion - 1 };
    for (const change of [publishProduct, unpublishProduct]) {
      expect(await change(f.owner, old)).toMatchObject({ reason: 'stale' });
      expect(await change(f.owner, { id: NOWHERE, expectedVersion: 1 })).toMatchObject({ reason: 'not_found' });
      expect(await change(f.owner, { id: target.id, expectedVersion: 1.5 })).toMatchObject({ reason: 'invalid_details' });
      expect(await change(f.owner, null as never)).toMatchObject({ reason: 'invalid_details' });
    }
    const gone = ok(await archiveProduct(f.owner, target));
    const archived = { id: target.id, expectedVersion: gone.version };
    expect(await publishProduct(f.owner, archived)).toMatchObject({ reason: 'archived' });
    expect(await unpublishProduct(f.owner, archived)).toMatchObject({ reason: 'archived' });
  });

  it('refuses a deactivated shop category with the reason, but keeps what is already published', async () => {
    const [category] = await db.insert(categories).values({ name: f.next(), slug: `${f.next()}-${Date.now()}` }).returning();
    const live = await published({ categoryId: category!.id });
    const draft = await ready({ categoryId: category!.id });
    await db.update(categories).set({ isActive: false }).where(eq(categories.id, category!.id));
    const refused = await publishProduct(f.owner, draft.target);
    expect(refused).toMatchObject({ reason: 'invalid_category' });
    expect((refused as { message: string }).message).toMatch(/deactivated.*cannot be published/);
    expect((await record(live.product.id)).state).toBe('published');
    ok(await updateProduct(f.owner, { ...live.input, name: 'Still editable' }));
    // Put back so the fixtures' clean-up order does not matter.
    await db.update(categories).set({ isActive: true }).where(eq(categories.id, category!.id));
  });

  it('refuses a deactivated silver category with the reason, but keeps what is already published', async () => {
    const calculator = () => f.calculator({ tracking: 'count', ...full });
    const live = await published(calculator());
    const draft = await ready(calculator());
    await db.update(silverCategories).set({ active: false }).where(eq(silverCategories.id, f.silverId));
    try {
      const refused = await publishProduct(f.owner, draft.target);
      expect(refused).toMatchObject({ reason: 'invalid_silver_category' });
      expect((refused as { message: string }).message).toMatch(/deactivated.*cannot be published/);
      expect((await record(live.product.id)).state).toBe('published');
    } finally {
      await db.update(silverCategories).set({ active: true }).where(eq(silverCategories.id, f.silverId));
    }
  });
});

describe('a published product', () => {
  it.each<[string, Partial<ProductDraft>, string]>([
    ['description', { description: '' }, 'description'],
    ['care instructions', { careInstructions: null }, 'care instructions'],
    ['both', { description: ' ', careInstructions: '' }, 'description and care instructions'],
  ])('keeps its %s until it is unpublished', async (_, cleared, named) => {
    for (const person of [f.owner, f.manager]) {
      const live = await published();
      const refused = await updateProduct(person, { ...live.input, name: 'Renamed', ...cleared });
      expect(refused).toMatchObject({ ok: false, reason: 'needed_while_published' });
      const { message } = refused as { message: string };
      expect(message).toContain(named);
      expect(message).toMatch(/Unpublish it first/);
      expect(await f.product(live.product.id)).toMatchObject({ ...full, name: live.product.name, version: live.version });
      const draft = ok(await unpublishProduct(person, { id: live.product.id, expectedVersion: live.version }));
      ok(await updateProduct(person, { ...live.input, expectedVersion: draft.version, ...cleared }));
    }
  });

  it('can still have its details edited by the Owner and a Manager, staying published', async () => {
    const live = await published();
    const saved = ok(await updateProduct(f.manager, { ...live.input, name: 'Renamed', description: 'Another.' }));
    expect(await record(live.product.id)).toMatchObject({ state: 'published', publishedBy: f.owner.id, version: saved.version });
  });

  it('is not edited by a Catalog Editor, who can still restock it', async () => {
    const live = await published();
    expect(await updateProduct(f.editor, { ...live.input, name: 'Mine' })).toMatchObject({ reason: 'forbidden' });
    ok(await setQuantity(f.editor, { sizeId: live.size.id, expectedVersion: live.size.version, quantity: 3 }));
    ok(await setQuantity(f.editor, { sizeId: live.size.id, expectedVersion: live.size.version + 1, quantity: 0 }));
    expect((await record(live.product.id)).state).toBe('published');
  });

  it('keeps its photos from a Catalog Editor', async () => {
    const live = await published();
    await addPhotoRow(live.product.id, null, 1);
    const [photo] = await db.select().from(catalogPhotos).where(eq(catalogPhotos.productId, live.product.id));
    expect(await removePhoto(f.editor, { photoId: photo!.id, expectedVersion: live.version })).toMatchObject({ ok: false, reason: 'forbidden' });
    const [left] = await db.select({ n: count() }).from(catalogPhotos).where(eq(catalogPhotos.productId, live.product.id));
    expect(left!.n).toBe(2);
  });

  it('is read with its photos, listed with its main one and found by the published filter', async () => {
    const live = await published();
    const made = await f.addPiece(live.product.id, live.size.id);
    await addPhotoRow(live.product.id, null, 1);
    await addPhotoRow(live.product.id, made.id, 0);
    const { product } = ok(await getProduct(f.editor, live.product.id));
    expect(product.photos.map((photo) => photo.pieceId)).toEqual([null, null, made.id]);
    const first = product.photos[0]!;
    expect(first).toMatchObject({ alt: 'x', width: 400, height: 300 });
    expect(first.src).toMatch(new RegExp(`^/admin/photo-files/photos/${live.product.id}/[^/]+/400\\.webp$`));

    const draft = await ready({}, { photo: true });
    const { products: listed } = ok(await listProducts(f.editor, { filter: 'published' }));
    expect(listed.map((one) => one.id)).toContain(live.product.id);
    expect(listed.map((one) => one.id)).not.toContain(draft.product.id);
    expect(listed.every((one) => one.state === 'published')).toBe(true);
    expect(listed.find((one) => one.id === live.product.id)!.photo).toEqual(first && { id: first.id, alt: first.alt, src: first.src, width: 400, height: 300 });
    const { products: all } = ok(await listProducts(f.editor));
    expect(all.find((one) => one.id === draft.product.id)!.photo).toBeNull();
  });

  it('takes new pieces from a Catalog Editor', async () => {
    const made = await ready({ tracking: 'piece' }, { price: true });
    await f.addPiece(made.product.id, made.size.id, priceColumns);
    const live = ok(await publishProduct(f.owner, made.target));
    ok(await addPieces(f.editor, { productId: made.product.id, sizeId: made.size.id, count: 2, expectedVersion: live.version }));
    expect((await record(made.product.id)).state).toBe('published');
  });

  it('is a draft once archived and restored', async () => {
    const live = await published();
    const gone = ok(await archiveProduct(f.manager, { id: live.product.id, expectedVersion: live.version }));
    // Who published it and when are kept for an Undo; the state says it is off the shop.
    expect(await record(live.product.id)).toMatchObject({ state: 'archived', publishedAt: expect.any(Date) as Date, publishedBy: f.owner.id });
    ok(await restoreProduct(f.manager, { id: live.product.id, expectedVersion: gone.version }));
    expect(await record(live.product.id)).toMatchObject({ state: 'draft', publishedAt: null, publishedBy: null });
  });

  it('copies as an unpublished draft', async () => {
    const live = await published();
    const copied = ok(await copyProduct(f.editor, live.product.id, crypto.randomUUID()));
    expect(await record(copied.id)).toMatchObject({ state: 'draft', publishedAt: null, publishedBy: null });
  });
});

describe('the shop', () => {
  it('shows a product once it is published, and stops when it is unpublished', async () => {
    const { product, target } = await ready({ name: 'Shop seen' });
    const code = product.code.toLowerCase();
    const seen = async () => ({
      page: (await getProductBySlug(code))?.name ?? null,
      slug: (await getPublishedProductSlugs()).includes(code),
      search: (await getSearchProducts('Shop seen')).map((one) => one.name),
      // Other tests in this file leave published products in the same category.
      collection: (await getProductsByCategory(f.categoryId)).map((one) => one.name).filter((name) => name === 'Shop seen'),
    });
    expect(await seen()).toEqual({ page: null, slug: false, search: [], collection: [] });
    const { version } = ok(await publishProduct(f.owner, target));
    expect(await seen()).toEqual({ page: 'Shop seen', slug: true, search: ['Shop seen'], collection: ['Shop seen'] });
    ok(await unpublishProduct(f.owner, { id: product.id, expectedVersion: version }));
    expect(await seen()).toEqual({ page: null, slug: false, search: [], collection: [] });
  });

  it('keeps reading the old tables out of the shop', async () => {
    const before = {
      products: (await db.select({ n: count() }).from(products))[0]!.n,
      variants: (await db.select({ n: count() }).from(productVariants))[0]!.n,
    };
    const { target } = await ready({ name: 'Shop old tables' });
    ok(await publishProduct(f.owner, target));
    expect({
      products: (await db.select({ n: count() }).from(products))[0]!.n,
      variants: (await db.select({ n: count() }).from(productVariants))[0]!.n,
    }).toEqual(before);
  });
});

describe('publishing at the prices that were seen', () => {
  const seenOf = async (id: string) => {
    const got = await getProduct(f.owner, id);
    if (!got.ok) throw new Error(got.reason);
    return priceMark([...got.product.sizes, ...got.product.pieces].map((item) => ({ ...item, priced: item.price !== null })));
  };

  it('publishes when they are the same, also after a sale of a priced piece', async () => {
    const { target } = await ready();
    expect(await publishProduct(f.manager, { ...target, seenPrices: await seenOf(target.id) })).toMatchObject({ ok: true });
    const one = await f.make(f.draft(full));
    const size = await f.addSize(one.id);
    const piece = await f.addPiece(one.id, size.id, priceColumns);
    await f.addPiece(one.id, size.id, priceColumns);
    await addPhotoRow(one.id);
    const seenPrices = await seenOf(one.id);
    ok(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: piece.version, to: 'withdrawn' }));
    const { version } = await f.product(one.id);
    expect(await publishProduct(f.manager, { id: one.id, expectedVersion: version, seenPrices })).toMatchObject({ ok: true });
  });

  it('refuses when a price was changed meanwhile, and publishes nothing', async () => {
    const { target, size } = await ready();
    const seenPrices = await seenOf(target.id);
    ok(await savePrice(f.owner, { target: { type: 'size', id: size.id }, expectedVersion: size.priceVersion, typedPricePaise: 20500 }));
    // A new price does not change the product's version, so that alone would let it through.
    expect((await f.product(target.id)).version).toBe(target.expectedVersion);
    expect(await publishProduct(f.manager, { ...target, seenPrices })).toMatchObject({ reason: 'stale', message: PRICES_CHANGED });
    expect((await record(target.id)).state).toBe('draft');
    expect(await publishProduct(f.manager, { ...target, seenPrices: await seenOf(target.id) })).toMatchObject({ ok: true });
  });

  it('refuses when a priced piece was added that nobody saw', async () => {
    const one = await f.make(f.draft(full));
    const size = await f.addSize(one.id);
    await f.addPiece(one.id, size.id, priceColumns);
    await addPhotoRow(one.id);
    const seenPrices = await seenOf(one.id);
    await f.addPiece(one.id, size.id, priceColumns);
    const { version } = await f.product(one.id);
    expect(await publishProduct(f.manager, { id: one.id, expectedVersion: version, seenPrices })).toMatchObject({ reason: 'stale' });
  });
});
