// What the shop reads from the catalog_* tables. Runs against the throwaway Postgres (pnpm test:integration).
import {
  catalogOffers,
  catalogPhotos,
  catalogProductOccasions,
  catalogProducts,
  catalogProductSizes,
  categories,
  occasions,
  products,
  productVariants,
  silverCategories,
} from '@argiva/db';
import { readFileSync } from 'node:fs';
import { eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl } from '../../e2e/databases.mjs';
import { catalogFixtures, db, priceColumns } from '../../test/catalog-fixtures';
import {
  getCategories,
  getShopProducts,
  getProductBySlug,
  getProductPage,
  getProductsByCategory,
  RELATED_LIMIT,
  getPublishedProductSlugs,
  getSitemapProducts,
  getSearchProducts,
  getSearchSuggestions,
} from './catalog';
import { MOST_SHOWN } from './shop-view';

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
    // Other test products have names close to this one, so only this product is checked for.
    expect((await getSearchProducts(product.name)).map((one) => one.id)).not.toContain(product.id);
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
    expect(names(await getSearchProducts(name))).not.toContain(name);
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

  it('says a piece is a sample when any of its own photos is', async () => {
    const { product } = await listed({ name: `Stand ${unique()}` });
    await addPhoto(product.id, 0);
    const mine = async () => (await inShop()).find((one) => one.id === product.id)!.sample;
    expect(await mine()).toBe(false);
    await addPhoto(product.id, 2, { sample: true });
    expect(await mine()).toBe(true);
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
    expect((await getSearchProducts('xqzv-wjkq')).map((one) => one.id)).not.toContain(product.id);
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
    const { product: draft } = await f.withSize(f.draft({ name: `Findable draft ${tag}`, tracking: 'count' }), priceColumns);
    const found = await getSearchProducts(`findable ${tag}`);
    // Other tests share this database and their names can be alike, so look for ours and not for "only ours".
    expect(found.map((one) => one.id)).toContain(product.id);
    expect(found.map((one) => one.id)).not.toContain(draft.id);
    expect(found.find((one) => one.id === product.id)!.price).toMatchObject({ paise: 82400 });
  });
});

describe('search that forgives spelling', () => {
  const tag = unique();
  const ids = (found: { id: string }[]) => found.map((one) => one.id);

  it('finds "Ghungroo anklets" from "ankelt" and jhumkas from "jhumkas" or "jumkas"', async () => {
    const anklets = await listed({ name: 'Ghungroo anklets', description: 'Bells on a strap.' });
    const jhumkas = await listed({ name: 'Jhumkas', description: 'Bells on a hook.' });
    expect(ids(await getSearchProducts('ankelt'))).toContain(anklets.product.id);
    expect(ids(await getSearchProducts('jhumkas'))).toContain(jhumkas.product.id);
    expect(ids(await getSearchProducts('jumkas'))).toContain(jhumkas.product.id);
    expect(ids(await getSearchProducts('ghungru'))).toContain(anklets.product.id);
  });

  it('finds nothing for "zzzz"', async () => {
    expect(await getSearchProducts('zzzz')).toEqual([]);
  });

  it('puts the exact name first, then names that start with the words, then names that contain them, then the rest', async () => {
    const contains = await listed({ name: `Wide kada ${tag}` });
    const starts = await listed({ name: `Kada ${tag} wide` });
    const exact = await listed({ name: `Kada ${tag}` });
    const similar = await listed({ name: `Kadaa ${tag.slice(0, 3)}x`, description: 'Unrelated.' });
    const found = ids(await getSearchProducts(`kada ${tag}`));
    expect(found.slice(0, 3)).toEqual([exact.product.id, starts.product.id, contains.product.id]);
    // Close in spelling only, so it comes after every name that holds the words.
    expect(found).toContain(similar.product.id);
    expect(found.indexOf(similar.product.id)).toBeGreaterThan(2);
  });

  it('orders the similar ones by how close they are, then by name', async () => {
    const near = await listed({ name: `Payal ${tag}` });
    const nearer = await listed({ name: `Payals ${tag}` });
    const found = ids(await getSearchProducts('payals'));
    expect(found.indexOf(nearer.product.id)).toBeLessThan(found.indexOf(near.product.id));
  });

  it('also compares with the name of the collection', async () => {
    const category = await addCategory(`Payals ${tag}`, `payals-${tag.toLowerCase()}`);
    const { product } = await listed({ name: `Plain item ${tag}`, categoryId: category.id });
    expect(ids(await getSearchProducts('paials'))).toContain(product.id);
    expect((await getSearchSuggestions('paials')).collections.map((one) => one.slug)).toContain(category.slug);
  });

  it('never shows a draft or an archived product, even to a close spelling', async () => {
    const draft = await f.withSize(f.draft({ name: 'Mangalsutra draft', tracking: 'count' }), priceColumns);
    const archived = await f.withSize(f.draft({ name: 'Mangalsutra gone', tracking: 'count' }), priceColumns);
    await f.setState(archived.product.id, 'archived');
    const hidden = [draft.product.id, archived.product.id];
    for (const term of ['mangalsutra', 'mangalsuthra', 'mangalsutra draft']) {
      expect(ids(await getSearchProducts(term)).filter((id) => hidden.includes(id)), term).toEqual([]);
      expect(ids((await getSearchSuggestions(term)).products).filter((id) => hidden.includes(id)), term).toEqual([]);
    }
  });

  it('reads a percent sign as text: it finds only names that hold one', async () => {
    await listed({ name: `Plain pass ${tag}` });
    for (const found of await getSearchProducts('%')) expect(found.name).toContain('%');
    for (const found of (await getSearchSuggestions('%%')).products) expect(found.name).toContain('%');
  });

  it('treats a query that looks like SQL as plain words', async () => {
    const attack = "'; drop table catalog_products; --";
    expect(Array.isArray(await getSearchProducts(attack))).toBe(true);
    await getSearchSuggestions(attack);
    const [{ count }] = (await db.execute(sql`select count(*)::int as count from catalog_products`)) as unknown as [{ count: number }];
    expect(count).toBeGreaterThan(0);
  });

  it('offers only collections that have a published piece', async () => {
    // Random, so it is not close in spelling to the other tests' made-up words.
    const word = `Qzv${randomUUID().slice(0, 8)}`;
    await addCategory(`${word} empty`, `${word.toLowerCase()}-empty`);
    const full = await addCategory(`${word} full`, `${word.toLowerCase()}-full`);
    const drafted = await addCategory(`${word} draft`, `${word.toLowerCase()}-draft`);
    await listed({ name: 'Band', categoryId: full.id });
    await f.make(f.draft({ name: 'Unfinished', categoryId: drafted.id }));
    expect((await getSearchSuggestions(word)).collections.map((one) => one.slug)).toEqual([full.slug]);
  });

  it('caps search results at the most a list shows', async () => {
    // Random, so it is not close in spelling to the other tests' made-up words.
    const word = `Wvx${randomUUID().slice(0, 8)}`;
    const { product } = await listed({ name: `${word} 0` });
    const [row] = await db.select().from(catalogProducts).where(eq(catalogProducts.id, product.id));
    const copies = Array.from({ length: MOST_SHOWN }, (_, i) => ({ ...row!, id: randomUUID(), code: `${word}C${i}`.toUpperCase(), name: `${word} ${i + 1}` }));
    await db.insert(catalogProducts).values(copies);
    expect(await getSearchProducts(word)).toHaveLength(MOST_SHOWN);
  });

  it('gives at most six products and three collections for the suggestion list', async () => {
    const many = unique();
    for (let index = 0; index < 8; index += 1) await listed({ name: `Chime ${many} ${index}` });
    const found = await getSearchSuggestions(`chime ${many}`);
    expect(found.products).toHaveLength(6);
    for (let index = 0; index < 4; index += 1) {
      const chimes = await addCategory(`Chimes ${many} ${index}`, `chimes-${many.toLowerCase()}-${index}`);
      await listed({ name: `Piece ${index}`, categoryId: chimes.id });
    }
    expect((await getSearchSuggestions(`chimes ${many}`)).collections).toHaveLength(3);
  });

  it('asks the database the same number of times for the suggestion list, however many products', async () => {
    const queries: string[] = [];
    const [{ drizzle }, { default: postgres }] = await Promise.all([import('drizzle-orm/postgres-js'), import('postgres')]);
    const client = postgres(databaseUrl('argiva_it_e2e'), { max: 4, onnotice: () => {} });
    const counting = drizzle(client, { logger: { logQuery: (query) => void queries.push(query) } });
    const word = `Tinkle${unique()}`;
    const asked = async (matches: number) => {
      queries.length = 0;
      expect((await getSearchSuggestions(word, counting as never)).products).toHaveLength(matches);
      return queries.length;
    };
    try {
      await listed({ name: `${word} first` });
      const withOne = await asked(1);
      for (let index = 0; index < 5; index += 1) await listed({ name: `${word} more ${index}` });
      expect(await asked(6)).toBe(withOne);
    } finally {
      await client.end();
    }
  });

  it('applies the similarity migration twice without a fault', async () => {
    const text = readFileSync(new URL('../../../../packages/db/drizzle/0009_search_similarity.sql', import.meta.url), 'utf8');
    await db.execute(sql.raw(text));
    await db.execute(sql.raw(text));
    const [{ found }] = (await db.execute(sql`select count(*)::int as found from pg_extension where extname = 'pg_trgm'`)) as unknown as [{ found: number }];
    expect(found).toBe(1);
  });
});

describe('what the sitemap needs', () => {
  it('gives each published piece its last change and whether it is a sample', async () => {
    const real = await listed({ name: `Mapped ${unique()}` });
    const draft = await f.withSize(f.draft({ name: `Unmapped ${unique()}`, tracking: 'count' }), priceColumns);
    const rows = await getSitemapProducts();
    const row = rows.find((one) => one.slug === real.product.code.toLowerCase());
    expect(row).toMatchObject({ sample: false });
    expect(row!.updatedAt).toBeInstanceOf(Date);
    expect(rows.map((one) => one.slug)).not.toContain(draft.product.code.toLowerCase());
  });
});

describe('what the lists need', () => {
  it('gives the collection, publishing date and the occasions still in use', async () => {
    const category = await addCategory(`Lists ${unique()}`, `lists-${unique()}`);
    const { product } = await listed({ name: `Listed ${unique()}`, categoryId: category.id });
    const publishedAt = new Date('2026-11-01T00:00:00Z');
    await db.update(catalogProducts).set({ publishedAt }).where(eq(catalogProducts.id, product.id));
    const [live] = await db.insert(occasions).values({ name: `Live ${unique()}` }).returning();
    const [retired] = await db.insert(occasions).values({ name: `Retired ${unique()}`, retired: true }).returning();
    try {
      await db.insert(catalogProductOccasions).values([
        { productId: product.id, occasionId: live!.id },
        { productId: product.id, occasionId: retired!.id },
      ]);
      const [found] = await getProductsByCategory(category.id);
      expect(found).toMatchObject({ categorySlug: category.slug, categoryName: category.name, occasions: [live!.name] });
      expect(found!.publishedAt).toEqual(publishedAt);
    } finally {
      await db.delete(catalogProductOccasions).where(eq(catalogProductOccasions.productId, product.id));
      await db.delete(occasions).where(inArray(occasions.id, [live!.id, retired!.id]));
    }
  });

  it('getShopProducts gives every published product and no draft', async () => {
    const other = await addCategory(`Shop all ${unique()}`, `shop-all-${unique()}`);
    const one = await listed({ name: `All one ${unique()}` });
    const two = await listed({ name: `All two ${unique()}`, categoryId: other.id });
    const draft = await f.withSize(f.draft({ name: `All draft ${unique()}`, tracking: 'count' }), priceColumns);
    const ids = (await getShopProducts()).map((product) => product.id);
    expect(ids).toEqual(expect.arrayContaining([one.product.id, two.product.id]));
    expect(ids).not.toContain(draft.product.id);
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
        await getProductsByCategory(category.id, counting as never);
        const all = queries.length;
        queries.length = 0;
        await getShopProducts(counting as never);
        const everything = queries.length;
        const list = all;
        queries.length = 0;
        await getSearchProducts('zzz-no-match', counting as never);
        return { list, everything, search: queries.length };
      };
      await listed({ name: `Count one ${unique()}`, categoryId: category.id });
      const few = await run();
      for (let index = 0; index < 5; index += 1) await listed({ name: `Count more ${unique()}`, categoryId: category.id });
      const many = await run();
      expect(many).toEqual(few);
      // One query for the products, then five sent together (the fifth reads occasions).
      expect(many.list).toBeLessThanOrEqual(6);
      expect(many.everything).toBeLessThanOrEqual(6);
      expect(many.search).toBeLessThanOrEqual(1);
      queries.length = 0;
      await getProductBySlug(`nobody-${unique()}`.toLowerCase(), counting as never);
      expect(queries.length).toBeLessThanOrEqual(1);
    } finally {
      await client.end();
    }
  });
});

describe('the product page read', () => {
  const inCollection = async (name: string, slug: string) => (await addCategory(`${name} ${unique()}`, `${slug}-${unique()}`)).id;

  it('answers null for an unknown, malformed, draft or retired-collection address', async () => {
    const draft = await f.withSize(f.draft({ name: `Draft page ${unique()}`, tracking: 'count' }), priceColumns);
    const categoryId = await inCollection('Retired page', 'retired-page');
    const { product } = await listed({ name: `Retired ${unique()}`, categoryId });
    expect(await getProductPage(product.code)).not.toBeNull();
    await db.update(categories).set({ isActive: false }).where(eq(categories.id, categoryId));
    for (const slug of [`nobody-${unique()}`.toLowerCase(), '..%2f', 'a'.repeat(200), "'; drop table", '', draft.product.code, product.code]) {
      expect(await getProductPage(slug)).toBeNull();
    }
    await db.update(categories).set({ isActive: true }).where(eq(categories.id, categoryId));
    expect(await getProductPage(product.code)).not.toBeNull();
  });

  it('gives the piece, its same-collection neighbours (not itself), addable first then newest, at most four', async () => {
    const categoryId = await inCollection('Related', 'related');
    const elsewhere = await listed({ name: `Elsewhere ${unique()}` });
    const main = await listed({ name: `Main ${unique()}`, categoryId });
    const made: { id: string; code: string }[] = [];
    // Oldest first: a sold-out one, then five addable ones, then a draft that must never appear.
    const soldOut = await listed({ name: `Sold out ${unique()}`, categoryId }, priceColumns, 0);
    made.push(soldOut.product);
    for (let index = 0; index < 5; index += 1) made.push((await listed({ name: `Near ${index} ${unique()}`, categoryId })).product);
    const draft = await f.withSize(f.draft({ name: `Draft near ${unique()}`, tracking: 'count', categoryId }), priceColumns);
    const times = [...made, main.product];
    for (const [index, one] of times.entries()) {
      await db.update(catalogProducts).set({ publishedAt: new Date(Date.UTC(2026, 0, 1 + index)) }).where(eq(catalogProducts.id, one.id));
    }
    const page = await getProductPage(main.product.code.toLowerCase());
    expect(page!.product).toMatchObject({ id: main.product.id, slug: main.product.code.toLowerCase() });
    expect(page!.product.description).toBe('A plain band.');
    expect(RELATED_LIMIT).toBe(4);
    const ids = page!.related.map((one) => one.id);
    expect(ids).toHaveLength(4);
    expect(ids).not.toContain(main.product.id);
    expect(ids).not.toContain(elsewhere.product.id);
    expect(ids).not.toContain(draft.product.id);
    expect(ids).not.toContain(soldOut.product.id);
    // The newest four addable ones, newest first.
    expect(ids).toEqual([made[5]!.id, made[4]!.id, made[3]!.id, made[2]!.id]);
    expect(page!.collections.map((one) => one.slug)).toEqual((await getCategories()).map((one) => one.slug));
  });

  it('puts a sold-out neighbour after the addable ones and leaves the list empty for a collection of one', async () => {
    const categoryId = await inCollection('Pair', 'pair');
    const main = await listed({ name: `Pair main ${unique()}`, categoryId });
    expect((await getProductPage(main.product.code))!.related).toEqual([]);
    const soldOut = await listed({ name: `Pair out ${unique()}`, categoryId }, priceColumns, 0);
    const newer = await listed({ name: `Pair in ${unique()}`, categoryId });
    await db.update(catalogProducts).set({ publishedAt: new Date(Date.UTC(2026, 5, 1)) }).where(eq(catalogProducts.id, soldOut.product.id));
    await db.update(catalogProducts).set({ publishedAt: new Date(Date.UTC(2026, 1, 1)) }).where(eq(catalogProducts.id, newer.product.id));
    expect((await getProductPage(main.product.code))!.related.map((one) => one.id)).toEqual([newer.product.id, soldOut.product.id]);
  });

  it('reads the same piece getProductBySlug does', async () => {
    const { product } = await listed({ name: `Same ${unique()}`, careInstructions: 'Keep dry.' });
    await addPhoto(product.id, 0);
    expect((await getProductPage(product.code))!.product).toEqual(await getProductBySlug(product.code));
  });

  it('keeps an older addable piece in the list behind many newer sold-out ones', async () => {
    const categoryId = await inCollection('Crowded', 'crowded');
    const main = await listed({ name: `Crowd main ${unique()}`, categoryId });
    const older = await listed({ name: `Crowd old ${unique()}`, categoryId });
    await db.update(catalogProducts).set({ publishedAt: new Date(Date.UTC(2025, 0, 1)) }).where(eq(catalogProducts.id, older.product.id));
    for (let index = 0; index < 10; index += 1) {
      const out = await listed({ name: `Crowd out ${index} ${unique()}`, categoryId }, priceColumns, 0);
      await db.update(catalogProducts).set({ publishedAt: new Date(Date.UTC(2026, 0, 1 + index)) }).where(eq(catalogProducts.id, out.product.id));
    }
    const related = (await getProductPage(main.product.code))!.related;
    expect(related).toHaveLength(RELATED_LIMIT);
    expect(related[0]!.id).toBe(older.product.id);
  });

  it('runs the parts read only after both listing reads finish, and not at all for a missing piece', async () => {
    const events: string[] = [];
    let count = 0;
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    type Call = (...args: unknown[]) => unknown;
    const trace = <T extends object>(builder: T): T =>
      new Proxy(builder, {
        get(target, prop, receiver: unknown) {
          if (prop === 'then') {
            return (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
              const n = ++count;
              events.push(`start${n}`);
              const run = Reflect.get(target, 'then') as Call;
              return sleep(25)
                .then(() => new Promise((done, fail) => void run.call(target, done, fail)))
                .then((value) => {
                  events.push(`finish${n}`);
                  return value;
                })
                .then(resolve, reject);
            };
          }
          const value: unknown = Reflect.get(target, prop, target);
          if (typeof value !== 'function') return value;
          return (...args: unknown[]): unknown => {
            const out: unknown = (value as Call).apply(target, args);
            return out === target ? receiver : out !== null && typeof out === 'object' ? trace(out) : out;
          };
        },
      });
    const traced = new Proxy(db, {
      get: (target, prop, receiver: unknown): unknown =>
        prop === 'select' ? (...args: unknown[]) => trace((target.select as Call).apply(target, args) as object) : (Reflect.get(target, prop, receiver) as unknown),
    });
    const categoryId = await inCollection('Sequence', 'sequence');
    const main = await listed({ name: `Seq main ${unique()}`, categoryId });
    await listed({ name: `Seq more ${unique()}`, categoryId });
    await getProductPage(main.product.code, traced);
    const starts = (list: string[]) => list.filter((event) => event.startsWith('start')).length;
    // Two listing reads together, both done, and only then the five parts reads together.
    expect(events.slice(0, 4).sort()).toEqual(['finish1', 'finish2', 'start1', 'start2']);
    expect(events.slice(0, 2)).toEqual(['start1', 'start2']);
    expect(events.slice(4, 9)).toEqual(['start3', 'start4', 'start5', 'start6', 'start7']);
    expect(starts(events)).toBe(7);
    events.length = 0;
    count = 0;
    expect(await getProductPage(`nobody-${unique()}`.toLowerCase(), traced as never)).toBeNull();
    expect(starts(events)).toBe(2);
    expect(events.slice(0, 2)).toEqual(['start1', 'start2']);
  });

  it('waits twice for a found piece and once for a missing one, however many neighbours', async () => {
    const queries: string[] = [];
    const [{ drizzle }, { default: postgres }] = await Promise.all([import('drizzle-orm/postgres-js'), import('postgres')]);
    const client = postgres(databaseUrl('argiva_it_e2e'), { max: 4, onnotice: () => {} });
    const counting = drizzle(client, { logger: { logQuery: (query) => void queries.push(query) } });
    try {
      const categoryId = await inCollection('Waits', 'waits');
      const main = await listed({ name: `Waits main ${unique()}`, categoryId });
      const run = async () => {
        queries.length = 0;
        await getProductPage(main.product.code, counting as never);
        return queries.length;
      };
      const alone = await run();
      for (let index = 0; index < 6; index += 1) await listed({ name: `Waits more ${unique()}`, categoryId });
      const crowded = await run();
      expect(crowded).toBe(alone);
      // Wait 1: the piece and its neighbours. Wait 2: the five part queries for all of them together.
      expect(crowded).toBe(2 + 5);
      queries.length = 0;
      expect(await getProductPage(`nobody-${unique()}`.toLowerCase(), counting as never)).toBeNull();
      // Only wait 1 ran (the code is looked up with its neighbours together).
      expect(queries.length).toBeLessThanOrEqual(2);
    } finally {
      await client.end();
    }
  });
});
