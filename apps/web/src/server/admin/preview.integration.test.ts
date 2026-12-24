// The preview's own read: a draft as a customer would see it, and nothing public changed by it.
// Runs against the throwaway Postgres (pnpm test:integration).
import {
  auditLogs,
  catalogOffers,
  catalogPhotos,
  catalogProducts,
  categories,
  changeRequests,
} from '@argiva/db';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, designLine, NOWHERE, priceColumns, savedPrice } from '../../../test/catalog-fixtures';
import {
  getProductBySlug,
  getProductPage,
  getSearchProducts,
  getSearchSuggestions,
  getShopProducts,
  getSitemapProducts,
} from '../../lib/catalog';
import { servePublicPhoto } from '../photos/public-photo';
import { getPreviewPage } from './preview';
import { defaultDeps } from './pricing-shared';

const f = catalogFixtures('preview');
const extraCategories: string[] = [];
beforeAll(() => f.setUp());
afterAll(async () => {
  await f.emptyCatalog();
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

const price = (finalPaise: number) => ({ ...savedPrice, finalPaise });

async function ask(targetType: 'size_price' | 'piece_price' | 'size_offer' | 'product_offer', targetId: string, after: object, baseVersion: number) {
  await db.insert(changeRequests).values({ targetType, targetId, baseVersion, after: after as Record<string, unknown>, requestedBy: f.manager.id });
}

const preview = async (id: string, viewer = f.owner, waiting = false, production?: boolean) => {
  const result = await getPreviewPage(viewer, id, { waiting }, { ...defaultDeps(), ...(production === undefined ? {} : { production }) });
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
    await ask('size_price', draft.size.id, { price: price(99900) }, draft.size.priceVersion);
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

describe('waiting prices', () => {
  async function waitingPrice() {
    const one = await live({}, { quantity: 2, ...priceColumns });
    await ask('size_price', one.size.id, { price: price(99900) }, one.size.priceVersion);
    return one;
  }

  it('are shown only when asked for, to the Owner and the Manager, and never to the shop', async () => {
    const one = await waitingPrice();
    for (const viewer of [f.owner, f.manager]) {
      const off = await preview(one.product.id, viewer);
      expect(off.hasWaiting).toBe(true);
      expect(off.product.price?.paise).toBe(82400);
      expect(JSON.stringify(off)).not.toContain('99900');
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

  it('show a waiting offer, and a waiting removal of one', async () => {
    const added = await live({}, { quantity: 2, ...priceColumns });
    await ask('size_offer', added.size.id, { offer: { priceBeforeGstPaise: 70000, startsOn: null, endsOn: null } }, 0);
    expect((await preview(added.product.id)).product.price?.wasPaise).toBeNull();
    expect((await preview(added.product.id, f.owner, true)).product.price?.wasPaise).toBe(82400);

    const removed = await live({}, { quantity: 2, ...priceColumns });
    const [offer] = await db.insert(catalogOffers).values({ productId: removed.product.id, percentBasisPoints: 1000 }).returning();
    await ask('product_offer', removed.product.id, { offer: null }, offer!.version);
    expect((await preview(removed.product.id)).product.price?.wasPaise).toBe(82400);
    expect((await preview(removed.product.id, f.owner, true)).product.price?.wasPaise).toBeNull();
  });

  it('show a piece that would be for sale once its price is approved', async () => {
    const product = await f.make(f.draft({ name: `Pieces ${unique()}` }));
    const size = await f.addSize(product.id);
    const piece = await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    await ask('piece_price', piece.id, { price: price(55500) }, piece.priceVersion);
    expect((await preview(product.id)).product.price).toBeNull();
    expect((await preview(product.id, f.owner, true)).product.price?.paise).toBe(55500);

    const sized = await f.make(f.draft({ name: `Sized ${unique()}` }));
    const row = await f.addSize(sized.id);
    await f.addPiece(sized.id, row.id, { state: 'waiting_price' });
    await ask('size_price', row.id, { price: price(66600) }, row.priceVersion);
    expect((await preview(sized.id, f.owner, true)).product.price?.paise).toBe(66600);
  });

  it('leave out a request made against an older price', async () => {
    const one = await live();
    await ask('size_price', one.size.id, { price: price(99900) }, one.size.priceVersion + 1);
    const shown = await preview(one.product.id, f.owner, true);
    expect(shown.hasWaiting).toBe(false);
    expect(shown.product.price?.paise).toBe(82400);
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
