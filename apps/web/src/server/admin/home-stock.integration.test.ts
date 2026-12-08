// What the admin home reads about stock. Runs against the throwaway Postgres (pnpm test:integration).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogFixtures, ok } from '../../../test/catalog-fixtures';
import { listProducts } from './product-reads';
import { saveLowStockLimit } from './stock';

const f = catalogFixtures('home');
beforeAll(() => f.setUp());
beforeEach(() => f.emptyCatalog());
afterAll(() => f.tearDown());

const summary = async (id: string) => ok(await listProducts(f.editor)).products.find((product) => product.id === id)!;

describe('what low stock is made of', () => {
  it('by count, names each size at or under the limit, in list order', async () => {
    const product = await f.make(f.draft({ tracking: 'count', sizeListId: f.listId }));
    await f.addSize(product.id, { sizeValueId: f.size14, quantity: 0 });
    await f.addSize(product.id, { sizeValueId: f.size12, quantity: 1 });
    expect(await summary(product.id)).toMatchObject({
      lowStock: true,
      stockLimit: 1,
      lowSizes: [
        { label: '12', quantity: 1 },
        { label: '14', quantity: 0 },
      ],
    });
  });

  it('by count, leaves out the sizes with enough', async () => {
    const product = await f.make(f.draft({ tracking: 'count', sizeListId: f.listId }));
    await f.addSize(product.id, { sizeValueId: f.size12, quantity: 9 });
    await f.addSize(product.id, { sizeValueId: f.size14, quantity: 1 });
    expect((await summary(product.id)).lowSizes).toEqual([{ label: '14', quantity: 1 }]);
  });

  it('by piece, counts the available pieces of the whole product', async () => {
    const { product, size } = await f.withSize();
    await f.addPiece(product.id, size.id);
    await f.addPiece(product.id, size.id, { state: 'sold' });
    expect(await summary(product.id)).toMatchObject({ lowStock: true, stockLimit: 1, availablePieces: 1, lowSizes: [] });
  });

  it('uses the product’s own limit before the overall one', async () => {
    const own = await f.withSize(f.draft({ tracking: 'count', lowStockLimit: 0 }), { quantity: 2 });
    const usual = await f.withSize(f.draft({ tracking: 'count' }), { quantity: 2 });
    expect(await summary(usual.product.id)).toMatchObject({ lowStock: false, stockLimit: 1, lowSizes: [] });
    ok(await saveLowStockLimit(f.manager, { limit: 3 }));
    expect(await summary(usual.product.id)).toMatchObject({ lowStock: true, stockLimit: 3, lowSizes: [{ label: null, quantity: 2 }] });
    expect(await summary(own.product.id)).toMatchObject({ lowStock: false, stockLimit: 0, lowSizes: [] });
  });

  it('names nothing on an archived product', async () => {
    const { product } = await f.withSize(f.draft({ tracking: 'count' }), { quantity: 0 });
    await f.setState(product.id, 'archived');
    const [archived] = ok(await listProducts(f.owner, { filter: 'archived' })).products;
    expect(archived).toMatchObject({ id: product.id, lowStock: false, lowSizes: [] });
  });
});
