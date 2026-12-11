// What the shop reads from the catalog_* tables. Runs against the throwaway Postgres (pnpm test:integration).
import {
  catalogOffers,
  catalogPhotos,
  catalogProducts,
  catalogProductSizes,
  categories,
  products,
  productVariants,
  silverCategories,
} from '@argiva/db';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl } from '../../e2e/databases.mjs';
import { catalogFixtures, db, priceColumns } from '../../test/catalog-fixtures';
import {
  getCategories,
  getProductBySlug,
  getProductsByCategory,
  getPublishedProductSlugs,
  getSearchProducts,
} from './catalog';

const f = catalogFixtures('shop');
beforeAll(() => f.setUp());
const extraCategories: string[] = [];
const oldProducts: string[] = [];
afterAll(async () => {
  // These rows point at the fixtures' tables, so go first.
  await f.emptyCatalog();
  for (const id of oldProducts) {
    await db.delete(productVariants).where(eq(productVariants.productId, id));
    await db.delete(products).where(eq(products.id, id));
  }
  if (extraCategories.length) await db.delete(categories).where(inArray(categories.id, extraCategories));
  await f.tearDown();
});

async function addCategory(name: string, slug: string) {
  const [category] = await db.insert(categories).values({ name, slug }).returning();
  extraCategories.push(category!.id);
  return category!;
}

let counter = 0;
const unique = () => `${Date.now().toString(36)}${++counter}`.toUpperCase();

/** A published product by count with one priced size, in the fixture category unless told otherwise. */
async function listed(over: Parameters<typeof f.draft>[0] = {}, price: object = priceColumns, quantity = 3) {
  const { product, size } = await f.withSize(f.draft({ tracking: 'count', description: 'A plain band.', ...over }), { quantity, ...price });
  await f.setState(product.id, 'published');
  return { product, size };
}

async function addPhoto(productId: string, position: number, over: Partial<typeof catalogPhotos.$inferInsert> = {}) {
  await db.insert(catalogPhotos).values({
    productId,
    position,
    keyPrefix: `photos/${productId}/${f.next()}`,
    width: 2000,
    height: 1000,
    alt: `Photo ${position}`,
    createdBy: f.owner.id,
    ...over,
  });
}

const names = (found: { name: string }[]) => found.map((product) => product.name).sort();
const inShop = async () => getProductsByCategory(f.categoryId);

describe('which products appear', () => {
  it('shows only published products in an active category', async () => {
    const live = await listed({ name: `Live ${unique()}` });
    const draft = await f.withSize(f.draft({ name: `Draft ${unique()}`, tracking: 'count' }), priceColumns);
    const archived = await f.withSize(f.draft({ name: `Archived ${unique()}`, tracking: 'count' }), priceColumns);
    await f.setState(archived.product.id, 'archived');
    expect(names(await inShop())).toEqual([live.product.name]);
    expect(await getProductBySlug(draft.product.code)).toBeNull();
    expect(await getProductBySlug(archived.product.code)).toBeNull();
    expect(await getPublishedProductSlugs()).toContain(live.product.code.toLowerCase());
    expect(await getPublishedProductSlugs()).not.toContain(draft.product.code.toLowerCase());
  });

  it('hides products of a deactivated category everywhere, and brings them back with it', async () => {
    const other = await addCategory(`Other ${unique()}`, `other-${unique()}`);
    const { product } = await listed({ name: `Hidden ${unique()}`, categoryId: other.id });
    expect(await getProductBySlug(product.code)).not.toBeNull();
    await db.update(categories).set({ isActive: false }).where(eq(categories.id, other.id));
    expect(await getProductBySlug(product.code)).toBeNull();
    expect(await getProductsByCategory(other.id)).toEqual([]);
    expect(await getSearchProducts(product.name)).toEqual([]);
    expect(await getPublishedProductSlugs()).not.toContain(product.code.toLowerCase());
    expect((await getCategories()).map((category) => category.id)).not.toContain(other.id);
    await db.update(categories).set({ isActive: true }).where(eq(categories.id, other.id));
    expect(await getProductBySlug(product.code)).not.toBeNull();
  });

  it('ignores rows in the old tables', async () => {
    const name = `Old table ${unique()}`;
    const [row] = await db
      .insert(products)
      .values({ categoryId: f.categoryId, name, slug: `old-${unique().toLowerCase()}`, description: 'Old.', status: 'published' })
      .returning();
    oldProducts.push(row!.id);
    await db.insert(productVariants).values({
      productId: row!.id,
      sku: `OLD-${unique()}`,
      name: 'Standard',
      purity: '92.5',
      purityVerified: true,
      finish: 'plain',
      weightGrams: '10.00',
      pricingMode: 'fixed',
      fixedPricePaise: 100000,
      stockQuantity: 5,
    });
    expect(names(await inShop())).not.toContain(name);
    expect(await getSearchProducts(name)).toEqual([]);
    expect(await getProductBySlug(row!.slug)).toBeNull();
    expect(await getPublishedProductSlugs()).not.toContain(row!.slug);
  });
});

describe('the address', () => {
  it('is the code in lower case, and either case finds the product', async () => {
    const code = `SR-${unique()}`;
    const { product } = await listed({ name: 'Slug ring', code });
    expect(product.code).toBe(code);
    const found = await getProductBySlug(code.toLowerCase());
    expect(found).toMatchObject({ id: product.id, slug: code.toLowerCase() });
    expect(await getProductBySlug(code)).toMatchObject({ id: product.id });
    expect(await getProductBySlug(`nobody-${unique()}`.toLowerCase())).toBeNull();
    expect(await getProductBySlug('not a code!')).toBeNull();
    expect(await getProductBySlug('')).toBeNull();
  });
});

describe('composition', () => {
  it('takes purity and finish from the silver category for a calculator product', async () => {
    const { product } = await listed(f.calculator({ name: `Calc ${unique()}` }));
    const found = (await inShop()).find((one) => one.id === product.id)!;
    // The fixture silver category is 80%, verified, oxidised.
    expect(found).toMatchObject({ purity: '80', purityVerified: true, finish: 'oxidised' });
  });

  it('takes them from the product for piece rate, counting an empty verified flag as not verified', async () => {
    const { product } = await listed({ name: `Rate ${unique()}`, purity: '92.5', finish: 'plain' });
    expect((await inShop()).find((one) => one.id === product.id)).toMatchObject({
      purity: '92.5',
      purityVerified: false,
      finish: 'plain',
    });
  });

  it('reads a verified piece rate product as verified', async () => {
    const { product } = await listed({ name: `Verified ${unique()}`, purity: '92.5', purityVerified: true, finish: 'plain' });
    expect((await inShop()).find((one) => one.id === product.id)).toMatchObject({ purityVerified: true });
  });
});

describe('price, options and photos', () => {
  it('shows the saved price, and a running offer lowers it while the normal price is kept', async () => {
    const { product, size } = await listed({ name: `Offer ${unique()}` });
    expect((await getProductBySlug(product.code))!.price).toEqual({ paise: 82400, wasPaise: null, from: false });
    await db.insert(catalogOffers).values({ sizeId: size.id, priceBeforeGstPaise: 60000, startsOn: '2000-01-01', endsOn: '2999-12-31' });
    const found = await getProductBySlug(product.code);
    expect(found!.price).toMatchObject({ paise: 61800, wasPaise: 82400 });
    expect(found!.options[0]).toMatchObject({ pricePaise: 61800, wasPaise: 82400 });
  });

  it('ignores an offer that has not started or has ended', async () => {
    const { product, size } = await listed({ name: `Later ${unique()}` });
    await db.insert(catalogOffers).values({ sizeId: size.id, priceBeforeGstPaise: 60000, startsOn: '2999-01-01', endsOn: null });
    expect((await getProductBySlug(product.code))!.price).toMatchObject({ paise: 82400, wasPaise: null });
    await db.update(catalogOffers).set({ startsOn: '2000-01-01', endsOn: '2000-12-31' }).where(eq(catalogOffers.sizeId, size.id));
    expect((await getProductBySlug(product.code))!.price).toMatchObject({ paise: 82400, wasPaise: null });
  });

  it('applies a product percentage offer', async () => {
    const { product } = await listed({ name: `Percent ${unique()}` });
    await db.insert(catalogOffers).values({ productId: product.id, percentBasisPoints: 1000 });
    expect((await getProductBySlug(product.code))!.price).toMatchObject({ wasPaise: 82400 });
    expect((await getProductBySlug(product.code))!.price!.paise).toBeLessThan(82400);
  });

  it('has no price when nothing is priced', async () => {
    const { product } = await listed({ name: `Unpriced ${unique()}` }, {});
    const found = await getProductBySlug(product.code);
    expect(found).toMatchObject({ price: null });
    expect(found!.options).toHaveLength(1);
    expect(found!.options[0]).toMatchObject({ pricePaise: null, maxQuantity: 3 });
  });

  it('shows "from" when sizes are priced differently, one option per size in list order', async () => {
    const draft = f.draft({ name: `Sizes ${unique()}`, tracking: 'count', sizeListId: f.listId });
    const product = await f.make(draft);
    await f.addSize(product.id, { sizeValueId: f.size14, quantity: 1, ...priceColumns, priceFinalPaise: 90000 });
    await f.addSize(product.id, { sizeValueId: f.size12, quantity: 2, ...priceColumns });
    // A sold-out size stays in the list.
    await f.addSize(product.id, { sizeValueId: f.retiredSize, quantity: 0, ...priceColumns, priceFinalPaise: 70000 });
    await f.setState(product.id, 'published');
    const found = (await getProductBySlug(product.code))!;
    expect(found.options.map((option) => [option.label, option.pricePaise, option.maxQuantity])).toEqual([
      ['12', 82400, 2],
      ['14', 90000, 1],
      ['16', 70000, 0],
    ]);
    expect(found.price).toEqual({ paise: 82400, wasPaise: null, from: true });
  });

  it('lists the available pieces of a product sold by piece, each at most one', async () => {
    const product = await f.make(f.draft({ name: `Pieces ${unique()}`, tracking: 'piece' }));
    const size = await f.addSize(product.id);
    const a = await f.addPiece(product.id, size.id, { ...priceColumns, weightCentigrams: 1200 });
    await f.addPiece(product.id, size.id, { ...priceColumns, state: 'sold' });
    await f.addPiece(product.id, size.id, { state: 'waiting_price' });
    await f.setState(product.id, 'published');
    const found = (await getProductBySlug(product.code))!;
    expect(found.options).toHaveLength(1);
    expect(found.options[0]).toMatchObject({ id: `piece:${a.id}`, maxQuantity: 1, pricePaise: 82400 });
  });

  it('shows weight only when the product shows it and every option weighs the same', async () => {
    const hidden = await listed({ name: `Hidden weight ${unique()}` });
    expect((await getProductBySlug(hidden.product.code))!.weightCentigrams).toBeNull();

    const shown = await f.make(f.draft({ name: `Shown weight ${unique()}`, tracking: 'count', sizeListId: f.listId }));
    await db.update(catalogProducts).set({ shownFields: { weight: true, perPair: false, breakdownLineIds: [] } }).where(eq(catalogProducts.id, shown.id));
    const first = await f.addSize(shown.id, { sizeValueId: f.size12, weightCentigrams: 1250, quantity: 1, ...priceColumns });
    await f.addSize(shown.id, { sizeValueId: f.size14, weightCentigrams: 1250, quantity: 1, ...priceColumns });
    await f.setState(shown.id, 'published');
    expect((await getProductBySlug(shown.code))!.weightCentigrams).toBe(1250);
    await db.update(catalogProductSizes).set({ weightCentigrams: 1300 }).where(eq(catalogProductSizes.id, first.id));
    expect((await getProductBySlug(shown.code))!.weightCentigrams).toBeNull();
  });

  it('gives the first and second own photo, ignoring piece photos, and every own photo on the page', async () => {
    const product = await f.make(f.draft({ name: `Photos ${unique()}`, tracking: 'piece' }));
    const size = await f.addSize(product.id);
    const piece = await f.addPiece(product.id, size.id, priceColumns);
    await addPhoto(product.id, 2, { alt: 'Third' });
    await addPhoto(product.id, 0, { alt: 'First' });
    await addPhoto(product.id, 1, { alt: 'Second', sample: true });
    await addPhoto(product.id, 0, { alt: 'Of the piece', pieceId: piece.id });
    await f.setState(product.id, 'published');

    const inList = (await inShop()).find((one) => one.id === product.id)!;
    expect(inList.photo).toMatchObject({ alt: 'First', sample: false, width: 1200, height: 600 });
    expect(inList.photo!.src).toMatch(new RegExp(`^/photos/${product.id}/[^/]+/1200\\.webp$`));
    expect(inList.worn).toMatchObject({ alt: 'Second', sample: true });

    const detail = (await getProductBySlug(product.code))!;
    expect(detail.photos.map((photo) => photo.alt)).toEqual(['First', 'Second', 'Third']);
  });

  it('has no photos when none were added', async () => {
    const { product } = await listed({ name: `Plain ${unique()}` });
    const found = (await inShop()).find((one) => one.id === product.id)!;
    expect(found).toMatchObject({ photo: null, worn: null });
    expect((await getProductBySlug(product.code))!.photos).toEqual([]);
  });

  it('carries the details of the product page', async () => {
    const { product } = await listed({
      name: `Detail ${unique()}`,
      careInstructions: 'Keep dry.',
      returnEligibility: 'Within 2 days.',
      dimensions: '2.4 in',
      searchTitle: 'Title',
      searchDescription: 'Meta',
      soldAsPair: true,
    });
    const found = (await getProductBySlug(product.code))!;
    expect(found).toMatchObject({
      description: 'A plain band.',
      careInstructions: 'Keep dry.',
      returnEligibility: 'Within 2 days.',
      dimensions: '2.4 in',
      searchTitle: 'Title',
      metaDescription: 'Meta',
      soldAsPair: true,
    });
    expect(found.category.slug).toBeTruthy();
  });
});

describe('search', () => {
  it('matches name, description, category, code, finish and purity', async () => {
    const tag = unique();
    const { product } = await listed({ name: `Zephyr ${tag}`, description: `Wovenwind ${tag}`, code: `ZC-${tag}`, purity: '92.5', finish: 'rose_gold' });
    const [category] = await db.select().from(categories).where(eq(categories.id, f.categoryId));
    for (const term of [`zephyr ${tag}`, `wovenwind ${tag}`, category!.name, `zc-${tag}`, 'rose gold', '92.5']) {
      expect((await getSearchProducts(term)).map((one) => one.id), term).toContain(product.id);
    }
    expect((await getSearchProducts(`nothing-${tag}-nothing`)).map((one) => one.id)).not.toContain(product.id);
  });

  it('searches the silver category finish of a calculator product', async () => {
    const { product } = await listed(f.calculator({ name: `Calc search ${unique()}` }));
    expect((await getSearchProducts('oxidised')).map((one) => one.id)).toContain(product.id);
    const [silver] = await db.select().from(silverCategories).where(eq(silverCategories.id, f.silverId));
    expect(silver!.finish).toBe('oxidised');
  });

  it('reads a percent sign and an underscore as text, and an empty search finds nothing', async () => {
    const tag = unique();
    const { product } = await listed({ name: `Pct ${tag}` });
    expect((await getSearchProducts('%')).map((one) => one.id)).not.toContain(product.id);
    expect((await getSearchProducts('_')).map((one) => one.id)).not.toContain(product.id);
    expect(await getSearchProducts('   ')).toEqual([]);
    const literal = await listed({ name: `100% pure ${tag}` });
    expect((await getSearchProducts(`100% pure ${tag}`)).map((one) => one.id)).toContain(literal.product.id);
  });

  it('prices what it finds, and does not find drafts', async () => {
    const tag = unique();
    const { product } = await listed({ name: `Findable ${tag}` });
    await f.withSize(f.draft({ name: `Findable draft ${tag}`, tracking: 'count' }), priceColumns);
    const found = await getSearchProducts(`findable ${tag}`);
    expect(found.map((one) => one.id)).toEqual([product.id]);
    expect(found[0]!.price).toMatchObject({ paise: 82400 });
  });
});

describe('filters', () => {
  it('filters by purity, finish and price (the price now)', async () => {
    const category = await addCategory(`Filters ${unique()}`, `filters-${unique()}`);
    const cheap = await listed({ name: `Cheap ${unique()}`, categoryId: category.id, purity: '92.5', finish: 'plain' }, { ...priceColumns, priceFinalPaise: 50000 });
    const dear = await listed({ name: `Dear ${unique()}`, categoryId: category.id, purity: '80', finish: 'oxidised' }, { ...priceColumns, priceFinalPaise: 250000 });
    const idsOf = async (filters: Parameters<typeof getProductsByCategory>[1]) => (await getProductsByCategory(category.id, filters)).map((one) => one.id);
    expect(await idsOf({})).toHaveLength(2);
    expect(await idsOf({ purity: '80' })).toEqual([dear.product.id]);
    expect(await idsOf({ finish: 'plain' })).toEqual([cheap.product.id]);
    expect(await idsOf({ minPricePaise: 100000 })).toEqual([dear.product.id]);
    expect(await idsOf({ maxPricePaise: 100000 })).toEqual([cheap.product.id]);
    expect(await idsOf({ minPricePaise: 60000, maxPricePaise: 200000 })).toEqual([]);
    // An unpriced product never passes a price filter.
    const unpriced = await listed({ name: `Unpriced ${unique()}`, categoryId: category.id }, {});
    expect(await idsOf({})).toContain(unpriced.product.id);
    expect(await idsOf({ minPricePaise: 0 })).not.toContain(unpriced.product.id);
  });
});

describe('waits for the database', () => {
  it('does not grow with the number of products', async () => {
    const queries: string[] = [];
    const [{ drizzle }, { default: postgres }] = await Promise.all([import('drizzle-orm/postgres-js'), import('postgres')]);
    const client = postgres(databaseUrl('argiva_it_e2e'), { max: 4, onnotice: () => {} });
    const counting = drizzle(client, { logger: { logQuery: (query) => void queries.push(query) } });
    try {
      const category = await addCategory(`Count ${unique()}`, `count-${unique()}`);
      const run = async () => {
        queries.length = 0;
        await getProductsByCategory(category.id, undefined, counting as never);
        const list = queries.length;
        queries.length = 0;
        await getSearchProducts('zzz-no-match', counting as never);
        return { list, search: queries.length };
      };
      await listed({ name: `Count one ${unique()}`, categoryId: category.id });
      const few = await run();
      for (let index = 0; index < 5; index += 1) await listed({ name: `Count more ${unique()}`, categoryId: category.id });
      const many = await run();
      expect(many).toEqual(few);
      // One query for the products, then four sent together.
      expect(many.list).toBeLessThanOrEqual(5);
      expect(many.search).toBeLessThanOrEqual(1);
      queries.length = 0;
      await getProductBySlug(`nobody-${unique()}`.toLowerCase(), counting as never);
      expect(queries.length).toBeLessThanOrEqual(1);
    } finally {
      await client.end();
    }
  });
});
