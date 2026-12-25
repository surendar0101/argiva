// The preview's own read: a draft as a customer would see it, and nothing public changed by it.
// Runs against the throwaway Postgres (pnpm test:integration).
import {
  auditLogs,
  catalogOffers,
  catalogPhotos,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  categories,
  changeRequests,
  pricingSettings,
  silverCategories,
} from '@argiva/db';
import type { Offer, OfferTargetType } from '@argiva/domain';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, designLine, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import {
  getProductBySlug,
  getProductPage,
  getSearchProducts,
  getSearchSuggestions,
  getShopProducts,
  getSitemapProducts,
} from '../../lib/catalog';
import { servePublicPhoto } from '../photos/public-photo';
import { decideRequests } from './change-requests';
import { saveOffer } from './offers';
import { getPreviewPage } from './preview';
import { defaultDeps } from './pricing-shared';
import { savePrice } from './prices';
import { getGoLiveBlockers, publishProduct } from './publishing';

const f = catalogFixtures('preview');
const extraCategories: string[] = [];
beforeAll(async () => {
  await f.setUp();
  await useGst(false);
});
afterAll(async () => {
  await f.emptyCatalog();
  await db.delete(pricingSettings);
  if (extraCategories.length) await db.delete(categories).where(inArray(categories.id, extraCategories));
  await f.tearDown();
});

let counter = 0;
const unique = () => `${Date.now().toString(36)}${++counter}`.toUpperCase();

/** A product by count with one priced size; a draft unless told otherwise. */
async function made(over: Parameters<typeof f.draft>[0] = {}, size: object = { quantity: 3, ...priceColumns }) {
  return f.withSize(f.draft({ name: `Piece ${unique()}`, tracking: 'count', description: 'A plain band.', ...over }), size);
}

async function live(over: Parameters<typeof f.draft>[0] = {}, size?: object) {
  const one = await made(over, size);
  await db.update(catalogProducts).set({ state: 'published', publishedAt: new Date() }).where(eq(catalogProducts.id, one.product.id));
  return one;
}

async function addPhoto(productId: string, position: number, over: Partial<typeof catalogPhotos.$inferInsert> = {}) {
  const keyPrefix = `photos/${productId}/${f.next()}`;
  await db.insert(catalogPhotos).values({ productId, position, keyPrefix, width: 2000, height: 1000, alt: `Photo ${position}`, createdBy: f.owner.id, ...over });
  return keyPrefix;
}

/** The saved GST setting; prices are rounded to the rupee. */
async function useGst(enabled: boolean) {
  await db.delete(pricingSettings);
  await db.insert(pricingSettings).values({ id: 1, gstEnabled: enabled, gstRateBasisPoints: 300, gstNumber: 'X', roundingStepPaise: 100, roundingMode: 'nearest' });
}

const at = (date?: string) => ({ ...defaultDeps(), ...(date ? { now: () => new Date(`${date}T06:00:00Z`) } : {}) });

/** A price saved by a Manager (a request) unless another person is named, at the version there is now. */
async function setPrice(type: 'size' | 'piece', id: string, typedPricePaise: number | undefined, viewer = f.manager) {
  const row = type === 'size' ? await f.size(id) : await f.piece(id);
  return ok(await savePrice(viewer, { target: { type, id }, expectedVersion: row.priceVersion, typedPricePaise }));
}

/** An offer saved by a Manager (a request) unless another person is named. */
async function setOffer(type: OfferTargetType, id: string, offer: Offer | null, viewer = f.manager, date?: string) {
  const column = { product: catalogOffers.productId, size: catalogOffers.sizeId, piece: catalogOffers.pieceId }[type];
  const [row] = await db.select().from(catalogOffers).where(eq(column, id));
  return ok(await saveOffer(viewer, { target: { type, id }, expectedVersion: row?.version ?? 0, offer }, at(date)));
}

const off = (priceBeforeGstPaise: number, over: Partial<Offer> = {}): Offer => ({ priceBeforeGstPaise, startsOn: null, endsOn: null, ...over });

const preview = async (id: string, viewer = f.owner, waiting = false, production?: boolean, date?: string) => {
  const result = await getPreviewPage(viewer, id, { waiting }, { ...at(date), ...(production === undefined ? {} : { production }) });
  if (!result.ok) throw new Error(`refused: ${result.reason}`);
  return result;
};

/** Everything a shopper could reach, as one string. */
async function everythingPublic(code: string, name: string): Promise<string> {
  const slug = code.toLowerCase();
  return JSON.stringify([
    await getShopProducts(),
    await getSearchProducts(name),
    await getSearchProducts(code),
    await getSearchSuggestions(name),
    await getSitemapProducts(),
    await getProductPage(slug),
    await getProductBySlug(code),
  ]);
}

describe('a draft in preview', () => {
  it('shows the draft, and nothing public can reach it', async () => {
    const neighbour = await live();
    const draft = await made();
    const keyPrefix = await addPhoto(draft.product.id, 0);

    const shown = await preview(draft.product.id);
    expect(shown.product.name).toBe(draft.product.name);
    expect(shown.product.price?.paise).toBe(82400);
    expect(shown.state).toBe('draft');
    expect(shown.practice).toBe(false);
    expect(shown.related.map((one) => one.id)).toEqual([neighbour.product.id]);

    const found = await everythingPublic(draft.product.code, draft.product.name);
    expect(found).not.toContain(draft.product.name);
    expect(found).not.toContain(draft.product.id);
    const beside = await getProductPage(neighbour.product.code.toLowerCase());
    expect(beside!.related.map((one) => one.id)).not.toContain(draft.product.id);
    const storage = { read: () => Promise.resolve(Buffer.from('x')) } as never;
    expect((await servePublicPhoto(`${keyPrefix}/400.webp`, { db, storage, production: false })).status).toBe(404);
  });

  it('loads photos through the staff address only', async () => {
    const draft = await made();
    const keyPrefix = await addPhoto(draft.product.id, 0);
    await addPhoto(draft.product.id, 1);
    const { product } = await preview(draft.product.id);
    for (const photo of [product.photo!, product.worn!, ...product.photos]) {
      expect(photo.src.startsWith('/admin/photo-files/photos/')).toBe(true);
      for (const entry of photo.srcSet.split(', ')) expect(entry.startsWith('/admin/photo-files/photos/')).toBe(true);
    }
    expect(product.photo!.src).toBe(`/admin/photo-files/${keyPrefix}/1200.webp`);
  });

  it('leaves sample photos out on the live site, and says so', async () => {
    const draft = await made();
    await addPhoto(draft.product.id, 0, { sample: true });
    const onLive = await preview(draft.product.id, f.owner, false, true);
    expect(onLive.product.photos).toEqual([]);
    expect(onLive.product.photo).toBeNull();
    expect(onLive.samplesLeftOut).toBe(true);
    const elsewhere = await preview(draft.product.id, f.owner, false, false);
    expect(elsewhere.product.photos).toHaveLength(1);
    expect(elsewhere.samplesLeftOut).toBe(false);
  });

  it('does not fail without a price, a photo, sizes or an active category, and lists what is missing', async () => {
    const bare = await f.make(f.draft({ name: `Bare ${unique()}`, tracking: 'count' }));
    const noSizes = await preview(bare.id);
    expect(noSizes.product.options).toEqual([]);
    expect(noSizes.product.price).toBeNull();
    expect(noSizes.missing).toEqual(expect.arrayContaining(['photo', 'description', 'priced_stock']));

    const [retired] = await db.insert(categories).values({ name: `Retired ${unique()}`, slug: `retired-${unique()}`.toLowerCase(), isActive: false }).returning();
    extraCategories.push(retired!.id);
    const hidden = await made({}, { quantity: 1 });
    await db.update(catalogProducts).set({ categoryId: retired!.id }).where(eq(catalogProducts.id, hidden.product.id));
    const shown = await preview(hidden.product.id);
    expect(shown.product.category.name).toBe(retired!.name);
    expect(shown.related).toEqual([]);
  });

  it('shows an archived product, with its state', async () => {
    const old = await made();
    await f.setState(old.product.id, 'archived');
    expect((await preview(old.product.id)).state).toBe('archived');
  });

  it('writes nothing', async () => {
    const draft = await made();
    await setPrice('size', draft.size.id, 99900);
    const snapshot = async () =>
      JSON.stringify([
        await f.product(draft.product.id),
        await f.sizes(draft.product.id),
        await db.select().from(changeRequests).where(eq(changeRequests.targetId, draft.size.id)),
        (await db.select().from(auditLogs)).length,
      ]);
    const before = await snapshot();
    await preview(draft.product.id, f.owner, true);
    await preview(draft.product.id, f.manager, false);
    expect(await snapshot()).toBe(before);
  });
});

describe('a live product in preview', () => {
  it('is the page the shop gives, but for the photo address', async () => {
    const shoes = await live({}, { quantity: 9, ...priceColumns });
    await live();
    await live({}, { quantity: 0, ...priceColumns });
    await addPhoto(shoes.product.id, 0);
    await db.insert(catalogOffers).values({ sizeId: shoes.size.id, priceBeforeGstPaise: 70000 });
    const shop = await getProductPage(shoes.product.code.toLowerCase());
    const shown = await preview(shoes.product.id);
    const asShop = JSON.parse(JSON.stringify(shown.product).replaceAll('/admin/photo-files/photos/', '/photos/')) as unknown;
    expect(asShop).toEqual(JSON.parse(JSON.stringify(shop!.product)));
    expect(shown.related).toEqual(shop!.related);
    expect(shown.state).toBe('published');
  });
});

/**
 * Previews with waiting prices, has the Owner approve everything that waits for the product, oldest
 * first, and checks that the plain preview is then exactly what the waiting one showed.
 */
async function approvalGivesThePreview(productId: string, date?: string) {
  const sizes = (await f.sizes(productId)).map((one) => one.id);
  const pieces = (await f.pieces(productId)).map((one) => one.id);
  const waiting = await preview(productId, f.owner, true, undefined, date);
  const ids = await db
    .select({ id: changeRequests.id })
    .from(changeRequests)
    .where(and(eq(changeRequests.status, 'pending'), inArray(changeRequests.targetId, [productId, ...sizes, ...pieces])))
    .orderBy(asc(changeRequests.createdAt), asc(changeRequests.id));
  const decided = ok(await decideRequests(f.owner, ids.map((one) => one.id), 'approve', undefined, at(date)));
  const after = await preview(productId, f.owner, false, undefined, date);
  expect(waiting.product).toEqual(after.product);
  expect(waiting.hasWaiting).toBe(decided.done > 0);
  return { waiting, after, done: decided.done, skipped: decided.skipped.length };
}

/** Piece rate, by count, one priced size. */
const counted = () => live({}, { quantity: 2, ...priceColumns });

/** Piece rate, tracked by piece: a size with one priced piece and one waiting for a price. */
async function byPiece() {
  const product = await f.make(f.draft({ name: `Pieces ${unique()}` }));
  const size = await f.addSize(product.id);
  const priced = await f.addPiece(product.id, size.id, priceColumns);
  const waiting = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
  return { product, size, priced, waiting };
}

const paiseOf = (shown: Awaited<ReturnType<typeof preview>>) => shown.product.options.map((one) => one.pricePaise).sort((a, b) => Number(a) - Number(b));

describe('waiting prices', () => {
  async function waitingPrice() {
    const one = await counted();
    await setPrice('size', one.size.id, 99900);
    return one;
  }

  it('are shown only when asked for, to the Owner and the Manager, and never to the shop', async () => {
    const one = await waitingPrice();
    for (const viewer of [f.owner, f.manager]) {
      const plain = await preview(one.product.id, viewer);
      expect(plain.hasWaiting).toBe(true);
      expect(plain.product.price?.paise).toBe(82400);
      expect(JSON.stringify(plain)).not.toContain('99900');
      expect((await preview(one.product.id, viewer, true)).product.price?.paise).toBe(99900);
    }
    expect((await getProductPage(one.product.code.toLowerCase()))!.product.price?.paise).toBe(82400);
    expect(await everythingPublic(one.product.code, one.product.name)).not.toContain('99900');
  });

  it('give an Editor the plain preview and no word of them, even when the session claims more', async () => {
    const one = await waitingPrice();
    const plain = await preview(one.product.id, f.editor);
    for (const viewer of [f.editor, { ...f.editor, role: 'owner' as const }]) {
      const asked = await preview(one.product.id, viewer, true);
      expect(asked.hasWaiting).toBe(false);
      expect(asked).toEqual(plain);
      expect(JSON.stringify(asked)).not.toContain('99900');
    }
  });

  it('leave out a request made against an older price', async () => {
    const one = await waitingPrice();
    await db.update(catalogProductSizes).set({ priceVersion: one.size.priceVersion + 1 }).where(eq(catalogProductSizes.id, one.size.id));
    const shown = await preview(one.product.id, f.owner, true);
    expect(shown.hasWaiting).toBe(false);
    expect(shown.product.price?.paise).toBe(82400);
  });
});

describe('the waiting preview is what approval then gives', () => {
  it.each([false, true])('for a calculator size price, with GST %s', async (gst) => {
    await useGst(gst);
    const one = await f.withSize(f.calculator({ name: `Kada ${unique()}`, tracking: 'count' }), { quantity: 2, weightCentigrams: 1000 });
    await setPrice('size', one.size.id, undefined);
    const { waiting, done } = await approvalGivesThePreview(one.product.id);
    expect(done).toBe(1);
    expect(waiting.product.price).not.toBeNull();
    await useGst(false);
  });

  it('for a size price and the waiting pieces it goes to', async () => {
    const one = await byPiece();
    await setPrice('size', one.size.id, 66600);
    const { waiting } = await approvalGivesThePreview(one.product.id);
    expect(paiseOf(waiting)).toEqual([66600, 82400]);
  });

  it('for a piece price', async () => {
    const one = await byPiece();
    await setPrice('piece', one.waiting.id, 55500);
    expect((await preview(one.product.id)).product.options).toHaveLength(1);
    const { waiting } = await approvalGivesThePreview(one.product.id);
    expect(paiseOf(waiting)).toEqual([55500, 82400]);
  });

  it('for a piece price asked for before its size price', async () => {
    const one = await byPiece();
    await setPrice('piece', one.waiting.id, 55500);
    await setPrice('size', one.size.id, 66600);
    const { waiting, done, skipped } = await approvalGivesThePreview(one.product.id);
    expect([done, skipped]).toEqual([2, 0]);
    expect(paiseOf(waiting)).toEqual([55500, 82400]);
  });

  it('for a piece price asked for after its size price: the piece keeps its own', async () => {
    const one = await byPiece();
    await setPrice('size', one.size.id, 66600);
    await setPrice('piece', one.waiting.id, 55500);
    const { waiting, done, skipped } = await approvalGivesThePreview(one.product.id);
    expect([done, skipped]).toEqual([2, 0]);
    expect(paiseOf(waiting)).toEqual([55500, 82400]);
  });

  it('leaves out a price worked out from a rate that has since changed', async () => {
    const one = await f.withSize(f.calculator({ name: `Kada ${unique()}`, tracking: 'count' }), { quantity: 2, weightCentigrams: 1000 });
    await setPrice('size', one.size.id, undefined, f.owner);
    await setPrice('size', one.size.id, 111100);
    await db.update(silverCategories).set({ ratePaisePerGram: 11000 }).where(eq(silverCategories.id, f.silverId));
    const { done, skipped } = await approvalGivesThePreview(one.product.id);
    await db.update(silverCategories).set({ ratePaisePerGram: 10000 }).where(eq(silverCategories.id, f.silverId));
    expect([done, skipped]).toEqual([0, 1]);
  });

  it('leaves out a price asked for before the GST setting changed', async () => {
    const one = await counted();
    await setPrice('size', one.size.id, 99900);
    await useGst(true);
    const result = await approvalGivesThePreview(one.product.id);
    await useGst(false);
    expect([result.done, result.skipped]).toEqual([0, 1]);
  });

  it('leaves out a price for an archived product', async () => {
    const one = await counted();
    await setPrice('size', one.size.id, 99900);
    await f.setState(one.product.id, 'archived');
    const { done, skipped } = await approvalGivesThePreview(one.product.id);
    expect([done, skipped]).toEqual([0, 1]);
  });

  it('shows nothing new for a piece sold after its price was asked for', async () => {
    const one = await byPiece();
    await setPrice('piece', one.priced.id, 55500);
    await db.update(catalogPieces).set({ state: 'sold' }).where(eq(catalogPieces.id, one.priced.id));
    const shown = await preview(one.product.id, f.owner, true);
    expect(shown.product).toEqual((await preview(one.product.id)).product);
    expect(JSON.stringify(shown.product)).not.toContain('55500');
    expect(shown.hasWaiting).toBe(false);
  });

  it('for an offer on a product', async () => {
    const one = await counted();
    await setOffer('product', one.product.id, { percentBasisPoints: 1000, startsOn: null, endsOn: null });
    const { waiting } = await approvalGivesThePreview(one.product.id);
    expect(waiting.product.price?.wasPaise).toBe(82400);
  });

  it('for an offer on a size', async () => {
    const one = await counted();
    await setOffer('size', one.size.id, off(70000));
    expect((await preview(one.product.id)).product.price?.wasPaise).toBeNull();
    const { waiting } = await approvalGivesThePreview(one.product.id);
    expect(waiting.product.price?.wasPaise).toBe(82400);
  });

  it('for an offer on a piece', async () => {
    const one = await byPiece();
    await setOffer('piece', one.priced.id, off(70000));
    const { waiting, done } = await approvalGivesThePreview(one.product.id);
    expect(done).toBe(1);
    expect(waiting.product.price?.wasPaise).toBe(82400);
  });

  it('for the removal of an offer', async () => {
    const one = await counted();
    await setOffer('product', one.product.id, { percentBasisPoints: 1000, startsOn: null, endsOn: null }, f.owner);
    await setOffer('product', one.product.id, null);
    expect((await preview(one.product.id)).product.price?.wasPaise).toBe(82400);
    const { waiting } = await approvalGivesThePreview(one.product.id);
    expect(waiting.product.price?.wasPaise).toBeNull();
  });

  it('for an offer that starts later', async () => {
    const one = await counted();
    await setOffer('size', one.size.id, off(75000), f.owner);
    await setOffer('size', one.size.id, off(70000, { startsOn: '2099-01-01' }));
    const { waiting, done } = await approvalGivesThePreview(one.product.id);
    expect(done).toBe(1);
    expect(waiting.product.price?.wasPaise).toBeNull();
  });

  it('keeps the running offer when the waiting one has ended', async () => {
    const one = await counted();
    await setOffer('size', one.size.id, off(75000), f.owner);
    await setOffer('size', one.size.id, off(70000, { endsOn: '2030-01-01' }), f.manager, '2029-12-01');
    const { waiting, done, skipped } = await approvalGivesThePreview(one.product.id, '2030-02-01');
    expect([done, skipped]).toEqual([0, 1]);
    // The running offer of 750 before GST, with the GST the saved price carries.
    expect(paiseOf(waiting)).toEqual([77300]);
  });

  it('keeps the running offer when the waiting one is no longer lower than the price', async () => {
    const one = await counted();
    await setOffer('size', one.size.id, off(50000), f.owner);
    await setOffer('size', one.size.id, off(70000));
    await setPrice('size', one.size.id, 60000, f.owner);
    const { waiting, done, skipped } = await approvalGivesThePreview(one.product.id);
    expect([done, skipped]).toEqual([0, 1]);
    expect(paiseOf(waiting)).toEqual([50000]);
  });

  it('leaves out an offer on a product that has lost its price', async () => {
    const one = await counted();
    await setOffer('product', one.product.id, { percentBasisPoints: 1000, startsOn: null, endsOn: null });
    await db.update(catalogProductSizes).set({ priceBeforeGstPaise: null, priceFinalPaise: null, priceHandSet: null, priceInput: null }).where(eq(catalogProductSizes.id, one.size.id));
    const { done, skipped } = await approvalGivesThePreview(one.product.id);
    expect([done, skipped]).toEqual([0, 1]);
  });

  it('for several requests at once, each judged after the ones before it', async () => {
    const one = await counted();
    const other = await f.addSize(one.product.id, { sizeValueId: f.size12, quantity: 1, ...priceColumns });
    await setPrice('size', one.size.id, 60000);
    // Lower than the price now in use, but not than the one asked for just before.
    await setOffer('size', one.size.id, off(70000), f.manager);
    await setPrice('size', other.id, 99900);
    await setOffer('size', other.id, off(90000), f.owner).catch(() => undefined);
    await setOffer('product', one.product.id, { percentBasisPoints: 1000, startsOn: null, endsOn: null });
    const { done, skipped } = await approvalGivesThePreview(one.product.id);
    expect([done, skipped]).toEqual([3, 1]);
  });
});

describe('whether customers see it, and what stands in the way of publishing', () => {
  const retiredCategory = async () => {
    const [row] = await db.insert(categories).values({ name: `Off ${unique()}`, slug: `off-${unique()}`.toLowerCase(), isActive: false }).returning();
    extraCategories.push(row!.id);
    return row!.id;
  };

  it('says customers see a published product in an active category only', async () => {
    const one = await live();
    expect((await preview(one.product.id)).customersSee).toBe(true);
    expect((await preview((await made()).product.id)).customersSee).toBe(false);
    await db.update(catalogProducts).set({ categoryId: await retiredCategory() }).where(eq(catalogProducts.id, one.product.id));
    const hidden = await preview(one.product.id);
    expect(hidden.state).toBe('published');
    expect(hidden.customersSee).toBe(false);
  });

  it('names a deactivated category and silver type, as publishing does', async () => {
    const one = await f.withSize(f.calculator({ name: `Kada ${unique()}`, tracking: 'count' }), { quantity: 2, ...priceColumns });
    expect((await preview(one.product.id)).blockers).toEqual([]);
    await db.update(silverCategories).set({ active: false }).where(eq(silverCategories.id, f.silverId));
    const silver = await preview(one.product.id);
    await db.update(catalogProducts).set({ categoryId: await retiredCategory() }).where(eq(catalogProducts.id, one.product.id));
    const both = await preview(one.product.id);
    await db.update(silverCategories).set({ active: true }).where(eq(silverCategories.id, f.silverId));
    // The product page's bar asks the same, without the preview.
    await db.update(silverCategories).set({ active: false }).where(eq(silverCategories.id, f.silverId));
    const forBar = await getGoLiveBlockers(f.editor, one.product.id);
    await db.update(silverCategories).set({ active: true }).where(eq(silverCategories.id, f.silverId));
    expect(forBar).toEqual(['category_off', 'silver_retired']);
    expect(await getGoLiveBlockers(f.editor, 'not-an-id')).toEqual([]);
    expect(silver.blockers).toEqual(['silver_retired']);
    expect(both.blockers).toEqual(['category_off', 'silver_retired']);
    expect(await publishProduct(f.owner, { id: one.product.id, expectedVersion: (await f.product(one.product.id)).version })).toMatchObject({ reason: 'invalid_category' });
  });

  it('counts only the photos the shop would show as photos, on the live site', async () => {
    const draft = await made();
    await addPhoto(draft.product.id, 0, { sample: true });
    const onLive = await preview(draft.product.id, f.owner, false, true);
    expect(onLive.missing).toContain('photo');
    expect(onLive.blockers).toEqual(['sample_photo']);
    const elsewhere = await preview(draft.product.id, f.owner, false, false);
    expect(elsewhere.missing).not.toContain('photo');
    expect(elsewhere.blockers).toEqual([]);
  });
});

describe('what the answer holds', () => {
  it('has no rate, charge, note or cost', async () => {
    const draft = await f.withSize(
      f.calculator({ name: `Kada ${unique()}`, tracking: 'count', packageNote: 'SECRETNOTE', shippingWeightCentigrams: 4321, lowStockLimit: 77 }),
      { quantity: 3, weightCentigrams: 1234, ...priceColumns },
    );
    const text = JSON.stringify([await preview(draft.product.id, f.owner), await preview(draft.product.id, f.owner, true)]);
    for (const secret of ['SECRETNOTE', designLine.name, 'ratePaise', 'typedPrice', 'beforeGst', 'priceInput', 'rounding', '10000', '4321', '1234', 'lowStock', 'version', 'updatedBy']) {
      expect(text).not.toContain(secret);
    }
    // The count of each size is what the shop page itself carries, and nothing more.
    expect(text).not.toContain('"quantity"');
  });
});

describe('who may', () => {
  it('lets the three admin roles look, and nobody else', async () => {
    const draft = await made();
    for (const viewer of [f.owner, f.manager, f.editor]) expect((await getPreviewPage(viewer, draft.product.id, { waiting: false })).ok).toBe(true);
    for (const viewer of [f.support, { ...f.support, role: 'owner' as const }]) {
      expect(await getPreviewPage(viewer, draft.product.id, { waiting: false })).toMatchObject({ ok: false, reason: 'forbidden' });
    }
  });

  it('says not found for an unknown or malformed id', async () => {
    for (const id of [NOWHERE, 'ABC', "' or 1=1"]) {
      expect(await getPreviewPage(f.owner, id, { waiting: false })).toMatchObject({ ok: false, reason: 'not_found' });
    }
  });
});
