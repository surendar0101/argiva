// What the product screens read besides products. Runs against the throwaway Postgres.
import { stockSettings } from '@argiva/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, ok } from '../../../test/catalog-fixtures';
import { listShopCategories } from './product-reads';
import { getLowStockLimit, saveLowStockLimit } from './stock';

const f = catalogFixtures('choices');
beforeAll(() => f.setUp());
afterAll(() => f.tearDown());

describe('choices for the product screens', () => {
  it('lists the shop categories for every product role, and nobody else', async () => {
    for (const viewer of [f.owner, f.manager, f.editor]) {
      expect(ok(await listShopCategories(viewer)).categories).toContainEqual({
        id: f.categoryId,
        name: expect.any(String) as string,
        active: true,
      });
    }
    expect(await listShopCategories(f.support)).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('gives the overall low-stock limit: 1 until someone saves another', async () => {
    await db.delete(stockSettings);
    expect(ok(await getLowStockLimit(f.editor)).limit).toBe(1);
    ok(await saveLowStockLimit(f.manager, { limit: 4 }));
    expect(ok(await getLowStockLimit(f.owner)).limit).toBe(4);
    expect(await getLowStockLimit(f.support)).toMatchObject({ ok: false, reason: 'forbidden' });
  });
});
