// The sample shop against the throwaway Postgres (pnpm test:integration).
import {
  catalogOffers,
  catalogPhotos,
  catalogPieces,
  catalogProducts,
  catalogProductSizes,
  categories,
  seedDatabase,
  sizeLists,
  users,
} from '@argiva/db';
import { missingForPublishing, type PublishView } from '@argiva/domain';
import { and, asc, eq, inArray, like } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db } from '../../test/catalog-fixtures';
import type { PhotoStorage } from './storage';
import { localStorageDriver } from './storage/local';
import { addSamples, removeSamples } from './sample-shop';

const f = catalogFixtures('fixture');
let folder = '';
let storage: PhotoStorage;
const deps = () => ({ db, storage, appEnv: 'local' as const });
const samples = () => db.select().from(catalogProducts).where(like(catalogProducts.code, 'SAMPLE-%'));

beforeAll(async () => {
  await f.setUp();
  await seedDatabase(db);
  folder = await mkdtemp(join(tmpdir(), 'argiva-sample-shop-'));
  storage = localStorageDriver(folder, 'local-only-sample-shop-secret');
});
afterAll(async () => {
  await removeSamples(deps());
  await rm(folder, { recursive: true, force: true });
  await f.tearDown();
});

const files = async (): Promise<string[]> => {
  const all = await readdir(join(folder, 'photos'), { recursive: true }).catch(() => []);
  return all.filter((name) => name.endsWith('.webp'));
};

describe('addSamples', () => {
  it('refuses in production, and with no active Owner, saying to create one', async () => {
    await expect(addSamples({ ...deps(), appEnv: 'production' }, 12)).rejects.toThrow(/production/i);
    await expect(removeSamples({ ...deps(), appEnv: 'production' })).rejects.toThrow(/production/i);
    const owners = await db.select({ id: users.id }).from(users).where(and(eq(users.role, 'owner'), eq(users.active, true)));
    await db.update(users).set({ active: false }).where(inArray(users.id, owners.map((o) => o.id)));
    try {
      await expect(addSamples(deps(), 12)).rejects.toThrow(/owner-account create/);
    } finally {
      await db.update(users).set({ active: true }).where(inArray(users.id, owners.map((o) => o.id)));
    }
    expect(await samples()).toHaveLength(0);
  });

  it('adds 12 published products across the six categories, with sample photos, and a second run adds none', async () => {
    expect(await addSamples(deps(), 12)).toEqual({ added: 12 });
    const products = await samples();
    // The oldest active Owner, by the rule addSamples uses: other test files leave Owners here too.
    const [oldest] = await db.select({ id: users.id }).from(users).where(and(eq(users.role, 'owner'), eq(users.active, true))).orderBy(asc(users.createdAt), asc(users.id)).limit(1);
    const ownerId = oldest!.id;
    expect(products.map((p) => p.code).sort()).toEqual(Array.from({ length: 12 }, (_, i) => `SAMPLE-${i + 1}`).sort());
    expect(products.every((p) => p.state === 'published' && p.publishedAt && p.publishedBy === ownerId && p.purityVerified === false)).toBe(true);
    expect(products.every((p) => p.shownFields.weight)).toBe(true);
    expect(new Set(products.map((p) => p.categoryId)).size).toBe(6);
    const slugs = (await db.select().from(categories).where(inArray(categories.id, products.map((p) => p.categoryId)))).map((c) => c.slug);
    expect(slugs.sort()).toEqual(['anklets', 'bangles-and-bracelets', 'chains-and-pendants', 'earrings', 'rings', 'silver-gifting']);

    const photos = await db.select().from(catalogPhotos).where(inArray(catalogPhotos.productId, products.map((p) => p.id)));
    expect(photos).toHaveLength(12);
    expect(photos.every((p) => p.sample && p.createdBy === ownerId && p.pieceId === null)).toBe(true);
    expect((await files()).length).toBeGreaterThanOrEqual(12);

    expect(await addSamples(deps(), 12)).toEqual({ added: 0 });
    expect(await samples()).toHaveLength(12);
  });

  it('passes the same publishing rule as real products', async () => {
    for (const product of await samples()) {
      const sizes = await db.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, product.id));
      const pieces = await db.select().from(catalogPieces).where(eq(catalogPieces.productId, product.id));
      const photos = await db.select().from(catalogPhotos).where(eq(catalogPhotos.productId, product.id));
      const view: PublishView = {
        name: product.name,
        code: product.code,
        categoryId: product.categoryId,
        tracking: product.tracking,
        method: product.method,
        silverCategoryId: product.silverCategoryId,
        purity: product.purity,
        finish: product.finish,
        description: product.description,
        careInstructions: product.careInstructions,
        photos,
        sizes: sizes.map((s) => ({ price: s.priceInput })),
        pieces,
      };
      expect(missingForPublishing(view), product.code).toEqual([]);
    }
  });

  it('includes sizes, a piece product, a running offer and a sold-out product', async () => {
    const products = await samples();
    const ids = products.map((p) => p.id);
    const sizes = await db.select().from(catalogProductSizes).where(inArray(catalogProductSizes.productId, ids));
    expect(products.some((p) => p.tracking === 'piece')).toBe(true);
    expect(products.some((p) => p.sizeListId !== null)).toBe(true);
    expect((await db.select().from(catalogOffers).where(inArray(catalogOffers.productId, ids))).length).toBeGreaterThan(0);
    const soldOut = products.filter((p) => p.tracking === 'count' && sizes.filter((s) => s.productId === p.id).every((s) => s.quantity === 0));
    expect(soldOut.length).toBeGreaterThan(0);
  });

  it('with --count 200 tops up to 200, with numbered names', async () => {
    expect(await addSamples(deps(), 200)).toEqual({ added: 188 });
    const products = await samples();
    expect(products).toHaveLength(200);
    expect(new Set(products.map((p) => p.name)).size).toBe(200);
  });
});

describe('removeSamples', () => {
  it('removes exactly the SAMPLE- products, their photos, files and sample size lists, and nothing else', async () => {
    const real = await f.make();
    const realSize = await f.addSize(real.id, { quantity: 1 });
    const keyPrefix = `photos/${real.id}/${randomUUID()}`;
    await db.insert(catalogPhotos).values({ productId: real.id, position: 0, keyPrefix, width: 400, height: 300, alt: 'real', createdBy: f.owner.id });
    await storage.write(`${keyPrefix}/400.webp`, Buffer.from('real'), 'image/webp');
    const myList = await f.addList([['x', false]]);

    const result = await removeSamples(deps());
    expect(result).toMatchObject({ removed: 200, skipped: [], fileFailures: 0 });
    expect(await samples()).toHaveLength(0);
    expect((await db.select().from(catalogProducts).where(eq(catalogProducts.id, real.id))).length).toBe(1);
    expect(await f.size(realSize.id)).toBeTruthy();
    expect(await db.select().from(catalogPhotos).where(eq(catalogPhotos.productId, real.id))).toHaveLength(1);
    expect(await files()).toHaveLength(1);
    expect(await storage.size(`${keyPrefix}/400.webp`)).toBe(4);
    expect(await db.select().from(sizeLists).where(like(sizeLists.name, 'Sample sizes:%'))).toHaveLength(0);
    expect(await db.select().from(sizeLists).where(eq(sizeLists.id, myList.id))).toHaveLength(1);
  });

  it('leaves a SAMPLE- product alone when one of its photos is not marked sample, and says so', async () => {
    await addSamples(deps(), 2);
    const [first] = await samples();
    const keyPrefix = `photos/${first!.id}/${randomUUID()}`;
    await db.insert(catalogPhotos).values({ productId: first!.id, position: 1, keyPrefix, width: 400, height: 300, alt: 'real photo', createdBy: f.owner.id, sample: false });
    const result = await removeSamples(deps());
    expect(result.removed).toBe(1);
    expect(result.skipped).toEqual([first!.code]);
    expect((await samples()).map((p) => p.code)).toEqual([first!.code]);
    await db.delete(catalogPhotos).where(eq(catalogPhotos.keyPrefix, keyPrefix));
    expect(await removeSamples(deps())).toMatchObject({ removed: 1 });
  });

  it('leaves a SAMPLE- product with no photos alone, since it is not a sample', async () => {
    const draft = await f.make(f.draft({ code: 'SAMPLE-901' }));
    const result = await removeSamples(deps());
    expect(result.skipped).toEqual([draft.code]);
    expect(result.removed).toBe(0);
    expect((await samples()).map((p) => p.code)).toEqual(['SAMPLE-901']);
    await db.delete(catalogProducts).where(eq(catalogProducts.id, draft.id));
  });

  it('reports a file it cannot delete and still removes the rows', async () => {
    await addSamples(deps(), 1);
    const broken: PhotoStorage = { ...storage, remove: () => Promise.reject(new Error('disk')) };
    const result = await removeSamples({ ...deps(), storage: broken });
    expect(result.removed).toBe(1);
    expect(result.fileFailures).toBeGreaterThan(0);
    expect(await samples()).toHaveLength(0);
  });
});
