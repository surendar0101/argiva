// The one Save of the size table. Runs against the throwaway Postgres (pnpm test:integration).
import { randomUUID } from 'node:crypto';
import { catalogOffers, catalogProducts, changeRequests } from '@argiva/db';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import { MAX_SIZE_VALUES } from '../../lib/pricing-limits';
import { savedVersion } from '../../modules/products/page/prices-seen';
import type { Viewer } from '../auth/guard';
import { saveStockTable, type SaveStockTableInput, type StockTableRow } from './stock-table';

const f = catalogFixtures('stocktable');
beforeAll(() => f.setUp());
afterAll(() => f.tearDown());

/** Four sizes of a list of their own, on a draft whose price is typed. */
async function four(over = {}) {
  const list = await f.addList([['6', false], ['8', false], ['10', false], ['12', false]]);
  const product = await f.make(f.draft({ tracking: 'count', sizeListId: list.id, ...over }));
  return { product, values: list.values };
}

const row = (sizeValueId: string | null, over: Partial<StockTableRow> = {}): StockTableRow => ({
  sizeValueId,
  ticked: true,
  quantity: 0,
  weightCentigrams: null,
  expectedVersion: null,
  ...over,
});
const price = (paise: number, expectedVersion = 1) => ({ paise, expectedVersion });

const save = (viewer: Viewer, productId: string, rows: StockTableRow[], over: Partial<SaveStockTableInput> = {}) =>
  saveStockTable(viewer, { productId, expectedVersion: 1, token: randomUUID(), rows, ...over });

const sizeOf = async (productId: string, sizeValueId: string | null) =>
  (await f.sizes(productId)).find((size) => size.sizeValueId === sizeValueId)!;

/** Everything a row's save could have left behind. */
async function traces(productId: string) {
  const sizes = await f.sizes(productId);
  const ids = [productId, ...sizes.map((size) => size.id)];
  return {
    sizes,
    updatedAt: (await f.product(productId)).updatedAt,
    history: (await Promise.all(ids.map((id) => f.audit(id)))).flat().length,
  };
}

describe('saving the whole table', () => {
  it('saves four sizes with stock and prices in one call, with one size entry in History', async () => {
    const { product, values } = await four();
    const result = ok(
      await save(
        f.owner,
        product.id,
        values.map((value, index) => row(value, { quantity: index + 1, price: price(100000 + index * 100) })),
      ),
    );
    expect(result.rows).toEqual(values.map((sizeValueId) => ({ sizeValueId, ok: true })));
    expect(result.version).toBe(2);
    expect((await f.product(product.id)).version).toBe(2);
    expect((await f.product(product.id)).state).toBe('draft');
    for (const [index, value] of values.entries()) {
      const size = await sizeOf(product.id, value);
      expect(size.quantity).toBe(index + 1);
      expect(size.priceInput).toMatchObject({ typedPricePaise: 100000 + index * 100 });
    }
    expect((await f.audit(product.id)).filter((entry) => entry.action === 'stock.sizes_saved')).toHaveLength(1);
  });

  it('names one bad price and saves the other rows, keeping that row its stock', async () => {
    const { product, values } = await four();
    const result = ok(
      await save(
        f.owner,
        product.id,
        values.map((value, index) => row(value, { quantity: 2, price: price(index === 1 ? 0 : 100000) })),
      ),
    );
    expect(result.rows.map((item) => item.ok)).toEqual([true, false, true, true]);
    expect(result.rows[1]!.message).toMatch(/^Stock saved\. /);
    const bad = await sizeOf(product.id, values[1]!);
    expect(bad).toMatchObject({ quantity: 2, priceInput: null });
    expect((await sizeOf(product.id, values[2]!)).priceInput).not.toBeNull();
  });

  it.each([0, -1, 1.5, Number.NaN, 1e12, undefined, '100'])('refuses the price %s and keeps the stock', async (paise) => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }));
    const result = ok(
      await save(f.owner, product.id, [row(null, { quantity: 3, expectedVersion: 1, price: price(paise as number) })]),
    );
    expect(result.rows[0]!.ok).toBe(false);
    expect(await f.size(size.id)).toMatchObject({ quantity: 3, priceInput: null });
  });

  it('turns a Manager\u2019s prices into requests while the stock applies', async () => {
    const { product, values } = await four();
    const result = ok(await save(f.manager, product.id, values.map((value) => row(value, { quantity: 4, price: price(90000) }))));
    expect(result.rows.every((item) => item.ok)).toBe(true);
    for (const value of values) {
      const size = await sizeOf(product.id, value);
      expect(size).toMatchObject({ quantity: 4, priceInput: null });
      expect((await f.audit(size.id)).map((entry) => entry.action)).toContain('stock.quantity_changed');
    }
    const ids = (await f.sizes(product.id)).map((size) => size.id);
    const requests = await db.select().from(changeRequests).where(inArray(changeRequests.targetId, ids));
    expect(requests.map((request) => [request.status, request.requestedBy])).toEqual(ids.map(() => ['pending', f.manager.id]));
  });

  it('refuses an Editor\u2019s price even when sent, and saves the stock of the same call', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }));
    await f.setState(product.id, 'published');
    const result = ok(await save(f.editor, product.id, [row(null, { quantity: 7, expectedVersion: 1, price: price(90000) })]));
    expect(result.rows[0]).toMatchObject({ ok: false });
    expect(result.rows[0]!.message).toMatch(/^Stock saved\. /);
    expect(await f.size(size.id)).toMatchObject({ quantity: 7, priceInput: null });
    expect((await f.audit(size.id)).map((entry) => entry.action)).toEqual(['stock.quantity_changed']);
  });

  it('does not let an Editor tick or untick sizes of a live product', async () => {
    const { product, values } = await four();
    await f.addSize(product.id, { sizeValueId: values[0]! });
    await f.setState(product.id, 'published');
    const result = ok(
      await save(f.editor, product.id, [
        row(values[0]!, { ticked: false, expectedVersion: 1 }),
        row(values[1]!, { quantity: 1 }),
      ]),
    );
    expect(result.rows.map((item) => item.ok)).toEqual([false, false]);
    expect(result.version).toBe(1);
    expect((await f.sizes(product.id)).map((size) => size.sizeValueId)).toEqual([values[0]]);
  });

  it('refuses Support and a viewer the database no longer allows', async () => {
    const { product } = await f.withSize(f.draft({ tracking: 'count' }));
    expect(await save(f.support, product.id, [row(null)])).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await save({ ...f.support, role: 'owner' }, product.id, [row(null)])).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('does not untick a size with stock', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }), { quantity: 2 });
    const result = ok(await save(f.owner, product.id, [row(null, { ticked: false, expectedVersion: 1 })]));
    expect(result.rows[0]!.ok).toBe(false);
    expect(await f.size(size.id)).toMatchObject({ quantity: 2 });
    expect(result.version).toBe(1);
  });

  it('lets only the Owner untick a priced size, and takes its offer with it', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }), {
      ...priceColumns,
      pricedBy: f.owner.id,
      pricedAt: new Date(),
    });
    await db.insert(catalogOffers).values({
      sizeId: size.id,
      priceBeforeGstPaise: 50000,
      updatedBy: f.owner.id,
    });
    const untick = [row(null, { ticked: false, expectedVersion: 1, seenPriceVersion: size.priceVersion })];
    const refused = ok(await save(f.manager, product.id, untick));
    expect(refused.rows[0]!.ok).toBe(false);
    expect(await f.size(size.id)).toBeDefined();
    const done = ok(await save(f.owner, product.id, untick));
    expect(done).toMatchObject({ version: 2, rows: [{ sizeValueId: null, ok: true }] });
    expect(await f.sizes(product.id)).toEqual([]);
    expect(await db.select().from(catalogOffers).where(eq(catalogOffers.sizeId, size.id))).toEqual([]);
  });

  it('refuses a price on an unticked size', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }));
    const result = ok(await save(f.owner, product.id, [row(null, { ticked: false, expectedVersion: 1, price: price(90000) })]));
    expect(result.rows[0]!.ok).toBe(false);
    expect(await f.size(size.id)).toBeDefined();
  });

  it('ticks a new size with a price in the same call', async () => {
    const { product, values } = await four();
    const result = ok(await save(f.owner, product.id, [row(values[0]!, { price: price(50000, 99) })]));
    expect(result.rows[0]).toEqual({ sizeValueId: values[0], ok: true });
    expect((await sizeOf(product.id, values[0]!)).priceInput).toMatchObject({ typedPricePaise: 50000 });
    expect((await sizeOf(product.id, values[0]!)).priceVersion).toBe(savedVersion(null));
  });

  it('prices a size whose weight the same save changes, on a calculator product', async () => {
    const { product, size } = await f.withSize(f.calculator({ tracking: 'count' }), {
      ...priceColumns,
      pricedBy: f.owner.id,
      pricedAt: new Date(),
      weightCentigrams: 500,
    });
    const result = ok(
      await save(f.owner, product.id, [row(null, { expectedVersion: 1, weightCentigrams: 700, price: price(120000, 1) })]),
    );
    expect(result.rows[0]).toEqual({ sizeValueId: null, ok: true });
    expect(await f.size(size.id)).toMatchObject({ weightCentigrams: 700, priceHandSet: true });
    expect((await f.size(size.id)).priceInput).toMatchObject({ typedPricePaise: 120000 });
  });

  // The page sends the price in the box with every new weight of a priced size.
  const weighed = () =>
    f.withSize(f.calculator({ tracking: 'count' }), { ...priceColumns, pricedBy: f.owner.id, pricedAt: new Date(), weightCentigrams: 500 });
  const reweigh = (viewer: Viewer, productId: string, weightCentigrams: number | null, paise: number) =>
    save(viewer, productId, [row(null, { quantity: 0, expectedVersion: 1, weightCentigrams, price: price(paise, 1) })]);

  it('keeps the price shown when the same amount goes with a new weight', async () => {
    const { product, size } = await weighed();
    const result = ok(await reweigh(f.owner, product.id, 700, priceColumns.priceBeforeGstPaise));
    expect(result.rows[0]).toEqual({ sizeValueId: null, ok: true });
    const after = await f.size(size.id);
    expect(after).toMatchObject({ weightCentigrams: 700, priceBeforeGstPaise: priceColumns.priceBeforeGstPaise });
    expect(after.priceInput).toMatchObject({ weightCentigrams: 700, typedPricePaise: priceColumns.priceBeforeGstPaise });
    // The page counts on these steps (savedVersion in modules/products/page/prices-seen.ts).
    expect(after.priceVersion).toBe(savedVersion(size.priceInput ? { priceVersion: size.priceVersion, priced: true } : null, true));
  });

  it.each([
    ['the price cannot be taken', 700, 0],
    ['the weight is taken away', null, priceColumns.priceBeforeGstPaise],
  ])('leaves the size with the price shown or the row untouched when %s', async (_, weightCentigrams, paise) => {
    const { product, size } = await weighed();
    const result = ok(await reweigh(f.owner, product.id, weightCentigrams, paise));
    const after = await f.size(size.id);
    if (result.rows[0]!.ok) expect(after).toMatchObject({ weightCentigrams, priceBeforeGstPaise: paise });
    else expect(after).toEqual(size);
  });

  it('does not let a Manager change the weight of a priced size, price or not', async () => {
    const { product, size } = await weighed();
    const result = ok(await reweigh(f.manager, product.id, 700, priceColumns.priceBeforeGstPaise));
    expect(result.rows[0]!.ok).toBe(false);
    expect(await f.size(size.id)).toEqual(size);
  });

  it('names a price changed by someone else and keeps the stock', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }), { priceVersion: 3 });
    const result = ok(await save(f.owner, product.id, [row(null, { quantity: 5, expectedVersion: 1, price: price(90000, 2) })]));
    expect(result.rows[0]!.ok).toBe(false);
    expect(await f.size(size.id)).toMatchObject({ quantity: 5, priceInput: null });
  });

  it('refuses the whole row when a new weight would clear a price changed by someone else', async () => {
    const { product, size } = await f.withSize(f.calculator({ tracking: 'count' }), {
      ...priceColumns,
      pricedBy: f.owner.id,
      pricedAt: new Date(),
      priceVersion: 2,
      weightCentigrams: 500,
    });
    const result = ok(
      await save(f.owner, product.id, [row(null, { expectedVersion: 1, weightCentigrams: 700, price: price(120000, 1) })]),
    );
    expect(result.rows[0]!.ok).toBe(false);
    expect(await f.size(size.id)).toMatchObject({ weightCentigrams: 500, priceVersion: 2, priceFinalPaise: 82400 });
  });

  it('counts a price that is already saved as done', async () => {
    const { product } = await f.withSize(f.draft({ tracking: 'count' }));
    ok(await save(f.owner, product.id, [row(null, { expectedVersion: 1, price: price(80000) })]));
    const again = ok(await save(f.owner, product.id, [row(null, { expectedVersion: 1, price: price(80000, 2) })]));
    expect(again.rows[0]).toEqual({ sizeValueId: null, ok: true });
  });

  it('names a changed row and does not overwrite it', async () => {
    const { product, values } = await four();
    await f.addSize(product.id, { sizeValueId: values[0]!, quantity: 9, version: 2 });
    const result = ok(
      await save(f.owner, product.id, [row(values[0]!, { quantity: 1, expectedVersion: 1, price: price(1000) }), row(values[1]!)]),
    );
    expect(result.rows.map((item) => item.ok)).toEqual([false, true]);
    expect(await sizeOf(product.id, values[0]!)).toMatchObject({ quantity: 9, priceInput: null });
  });

  it('names a size somebody else added or removed meanwhile', async () => {
    const { product, values } = await four();
    await f.addSize(product.id, { sizeValueId: values[0]! });
    const result = ok(await save(f.owner, product.id, [row(values[0]!), row(values[1]!, { expectedVersion: 1 })]));
    expect(result.rows.map((item) => item.ok)).toEqual([false, false]);
  });

  it('names a size of another product\u2019s list and saves the rest', async () => {
    const { product, values } = await four();
    const result = ok(await save(f.owner, product.id, [row(f.size12, { quantity: 1 }), row(values[0]!, { quantity: 1 })]));
    expect(result.rows.map((item) => item.ok)).toEqual([false, true]);
    expect((await f.sizes(product.id)).map((size) => size.sizeValueId)).toEqual([values[0]]);
  });

  it.each([-1, 1.5, 100_001, Number.NaN, '3'])('names the quantity %s', async (quantity) => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }));
    const result = ok(
      await save(f.owner, product.id, [row(null, { quantity: quantity as number, expectedVersion: 1, price: price(90000) })]),
    );
    expect(result.rows[0]!.ok).toBe(false);
    expect(await f.size(size.id)).toMatchObject({ quantity: 0, priceInput: null });
  });

  it.each([0, -5, 2.5])('names the weight %s', async (weightCentigrams) => {
    const { product } = await f.withSize(f.calculator({ tracking: 'count' }));
    const result = ok(await save(f.owner, product.id, [row(null, { weightCentigrams, expectedVersion: 1 })]));
    expect(result.rows[0]!.ok).toBe(false);
  });

  it('leaves nothing behind from a rolled-back row', async () => {
    // The row ticks a size, which is allowed, and then fails on its quantity: pieces are not counted.
    const list = await f.addList([['6', false]]);
    const product = await f.make(f.draft({ tracking: 'piece', sizeListId: list.id }));
    const before = await traces(product.id);
    const result = ok(await save(f.owner, product.id, [row(list.values[0]!, { quantity: 2, price: price(90000) })]));
    expect(result.rows[0]!.ok).toBe(false);
    expect(await traces(product.id)).toEqual(before);
    expect(result.version).toBe(1);
  });

  it('leaves no request or History behind from a refused price', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }));
    const before = await traces(product.id);
    const result = ok(await save(f.manager, product.id, [row(null, { expectedVersion: 1, price: price(0) })]));
    expect(result.rows[0]!.ok).toBe(false);
    expect(await traces(product.id)).toEqual(before);
    expect(await db.select().from(changeRequests).where(eq(changeRequests.targetId, size.id))).toEqual([]);
  });
});

describe('the whole call', () => {
  it('refuses a stale product version and changes nothing', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }));
    await db.update(catalogProducts).set({ version: 2 }).where(eq(catalogProducts.id, product.id));
    expect(await save(f.owner, product.id, [row(null, { quantity: 4, expectedVersion: 1 })])).toMatchObject({
      ok: false,
      reason: 'stale',
    });
    expect(await f.size(size.id)).toMatchObject({ quantity: 0 });
  });

  it('refuses a product archived meanwhile', async () => {
    const { product } = await f.withSize(f.draft({ tracking: 'count' }));
    await f.setState(product.id, 'archived');
    expect(await save(f.owner, product.id, [row(null, { expectedVersion: 1 })])).toMatchObject({ ok: false, reason: 'archived' });
  });

  it('saves one of two people saving the same row at once', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }));
    const results = await Promise.all(
      [f.owner, f.manager].map(async (viewer, index) =>
        ok(await save(viewer, product.id, [row(null, { quantity: index + 1, expectedVersion: 1 })])),
      ),
    );
    expect(results.map((result) => result.rows[0]!.ok).sort()).toEqual([false, true]);
    expect((await f.size(size.id)).version).toBe(2);
  });

  it('answers a repeated token the same way, saving once, and refuses it with other content', async () => {
    const { product, values } = await four();
    const token = randomUUID();
    const rows = [row(values[0]!, { quantity: 2 }), row(values[1]!, { price: price(0) })];
    const [first, second] = await Promise.all([1, 2].map(() => save(f.owner, product.id, rows, { token })));
    expect(second).toEqual(first);
    expect(ok(first!).rows.map((item) => item.ok)).toEqual([true, false]);
    expect(await save(f.owner, product.id, rows, { token })).toEqual(first);
    expect((await f.sizes(product.id)).length).toBe(2);
    expect((await f.audit(product.id)).filter((entry) => entry.action === 'stock.sizes_saved')).toHaveLength(1);
    expect(await save(f.owner, product.id, [row(values[2]!)], { token })).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await save(f.manager, product.id, rows, { token })).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect((await f.sizes(product.id)).length).toBe(2);
  });

  it('refuses too many rows, a size twice, no rows and malformed rows', async () => {
    const { product } = await four();
    const many = Array.from({ length: MAX_SIZE_VALUES + 1 }, () => row(randomUUID()));
    for (const rows of [many, [], [row(NOWHERE), row(NOWHERE)], [row('x')], [null], [{ ...row(null), ticked: 'yes' }]]) {
      expect(await save(f.owner, product.id, rows as StockTableRow[])).toMatchObject({ ok: false });
    }
    expect(await save(f.owner, product.id, [row(null)], { token: 'x' })).toMatchObject({ ok: false });
    expect(await save(f.owner, NOWHERE, [row(null)])).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await f.sizes(product.id)).toEqual([]);
  });
});

describe('a new weight whose price is refused', () => {
  async function twoPriced() {
    const list = await f.addList([['6', false], ['8', false]]);
    const product = await f.make(f.calculator({ tracking: 'count', sizeListId: list.id }));
    const priced = { ...priceColumns, pricedBy: f.owner.id, pricedAt: new Date(), weightCentigrams: 500 };
    const sizes = [];
    for (const sizeValueId of list.values) sizes.push(await f.addSize(product.id, { sizeValueId, ...priced }));
    return { product, values: list.values, sizes };
  }
  const reweighed = (sizeValueId: string, paise: number) =>
    row(sizeValueId, { quantity: 4, weightCentigrams: 700, expectedVersion: 1, price: price(paise) });

  it('saves nothing of that row, and says so', async () => {
    const { product, values, sizes } = await twoPriced();
    const before = await traces(product.id);
    const result = ok(await save(f.owner, product.id, [reweighed(values[0]!, 0)]));
    expect(result.rows[0]!.ok).toBe(false);
    expect(result.rows[0]!.message).toBe(
      'Enter a price of more than zero rupees that is not too large. Nothing in this row was saved, because the new weight would have removed its price.',
    );
    expect(await traces(product.id)).toEqual(before);
    expect(await f.size(sizes[0]!.id)).toMatchObject({ weightCentigrams: 500, quantity: 0, priceFinalPaise: 82400 });
    expect(result.version).toBe(1);
  });

  it('saves the other rows, and History names only them', async () => {
    const { product, values } = await twoPriced();
    const result = ok(await save(f.owner, product.id, [reweighed(values[0]!, 0), reweighed(values[1]!, 120000)]));
    expect(result.rows.map((item) => item.ok)).toEqual([false, true]);
    expect((await sizeOf(product.id, values[0]!)).priceFinalPaise).toBe(82400);
    const entries = (await f.audit(product.id)).filter((entry) => entry.action === 'stock.sizes_saved');
    expect(entries).toHaveLength(1);
    const details = entries[0]!.details as Record<string, string | number>;
    const weights = (text: unknown) =>
      Object.fromEntries(
        (JSON.parse(text as string) as { sizeValueId: string; weightCentigrams: number }[]).map((size) => [
          size.sizeValueId,
          size.weightCentigrams,
        ]),
      );
    expect(details.version).toBe(2);
    expect(details.removedSizes).toBe(0);
    expect(weights(details.from)).toEqual({ [values[0]!]: 500, [values[1]!]: 500 });
    expect(weights(details.to)).toEqual({ [values[0]!]: 500, [values[1]!]: 700 });
    expect(JSON.parse(details.removedPrices as string)).toEqual([]);
    expect(JSON.parse(details.clearedPrices as string)).toEqual([{ sizeValueId: values[1], finalPaise: 82400 }]);
  });

  it('records the price an unticked size took with it', async () => {
    const { product, values } = await twoPriced();
    ok(await save(f.owner, product.id, [row(values[0]!, { ticked: false, expectedVersion: 1, seenPriceVersion: 1 })]));
    const [entry] = (await f.audit(product.id)).filter((item) => item.action === 'stock.sizes_saved');
    const details = entry!.details as Record<string, string | number>;
    expect(details).toMatchObject({ version: 2, removedSizes: 1 });
    expect(JSON.parse(details.removedPrices as string)).toEqual([{ sizeValueId: values[0], finalPaise: 82400 }]);
    expect(JSON.parse(details.clearedPrices as string)).toEqual([]);
    expect(JSON.parse(details.from as string)).toHaveLength(2);
    expect(JSON.parse(details.to as string)).toEqual([{ sizeValueId: values[1], weightCentigrams: 500 }]);
  });

  it('does not let a Manager reweigh a priced size', async () => {
    const { product, values } = await twoPriced();
    const before = await traces(product.id);
    const result = ok(await save(f.manager, product.id, [reweighed(values[0]!, 120000)]));
    expect(result.rows[0]!.ok).toBe(false);
    expect(await traces(product.id)).toEqual(before);
  });
});

describe('a row message', () => {
  it('says once what happened to a price changed by someone else, when the stock was saved', async () => {
    const { product } = await f.withSize(f.draft({ tracking: 'count' }), { priceVersion: 3 });
    const result = ok(await save(f.owner, product.id, [row(null, { quantity: 5, expectedVersion: 1, price: price(90000, 2) })]));
    expect(result.rows[0]!.message).toBe(
      'Stock saved. The price was not, because it was changed after you opened this page. Reload the page, then type it again.',
    );
  });

  async function colleagueWaiting() {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }));
    ok(await save(f.owner, product.id, [row(null, { expectedVersion: 1, price: price(80000) })]));
    const colleague = await f.addPerson('manager');
    ok(await save(colleague, product.id, [row(null, { expectedVersion: 1, price: price(90000, 2) })]));
    return { product, size };
  }
  const WAITING =
    'The price you typed is the one already in use, so nothing was asked for. Someone else’s request is still waiting: tell the Owner if the price should stay.';

  it.each([
    [0, WAITING],
    [3, `Stock saved. ${WAITING}`],
  ])('tells a Manager that a colleague’s different price is waiting (quantity %i)', async (quantity, message) => {
    const { product, size } = await colleagueWaiting();
    const result = ok(await save(f.manager, product.id, [row(null, { quantity, expectedVersion: 1, price: price(80000, 2) })]));
    expect(result.rows[0]).toEqual({ sizeValueId: null, ok: false, message });
    const requests = await db.select().from(changeRequests).where(eq(changeRequests.targetId, size.id));
    expect(requests.map((request) => request.status)).toEqual(['pending']);
  });
});

describe('a value that cannot be compared', () => {
  const loop: Record<string, unknown> = {};
  loop.self = loop;

  it.each([
    ['a BigInt quantity', { quantity: 1n }],
    ['a BigInt weight', { weightCentigrams: 1n }],
    ['a BigInt price', { price: { paise: 1n, expectedVersion: 1 } }],
    ['a loop', { quantity: loop }],
  ])('refuses %s without throwing', async (_, over) => {
    const { product } = await f.withSize(f.draft({ tracking: 'count' }));
    const sent = [row(null, { expectedVersion: 1, ...(over as unknown as Partial<StockTableRow>) })];
    expect(await save(f.owner, product.id, sent)).toMatchObject({ ok: false, reason: 'invalid_details' });
  });
});

describe('a new weight sent after the price was changed meanwhile', () => {
  const STALE = 'This was changed after you opened it. Nothing was saved. Reload the page and try again.';
  /** 5 g and no price when the page was opened; a colleague has set a price since. */
  const pricedSince = () =>
    f.withSize(f.calculator({ tracking: 'count' }), {
      ...priceColumns,
      pricedBy: f.owner.id,
      pricedAt: new Date(),
      priceVersion: 2,
      weightCentigrams: 500,
    });
  const weigh = (over: Partial<StockTableRow> = {}) => row(null, { expectedVersion: 1, weightCentigrams: 700, ...over });

  it.each(['owner', 'manager', 'editor'] as const)('refuses the row of an %s who saw the older price, with no amount in the answer', async (who) => {
    const { product, size } = await pricedSince();
    const result = ok(await save(f[who], product.id, [weigh({ seenPriceVersion: 1 })]));
    expect(result).toEqual({ ok: true, version: 1, rows: [{ sizeValueId: null, ok: false, message: STALE }] });
    expect(await f.size(size.id)).toEqual(size);
  });

  it('refuses a new weight that says nothing of the price it was typed against', async () => {
    const { product, size } = await pricedSince();
    const result = ok(await save(f.owner, product.id, [weigh()]));
    expect(result.rows[0]).toEqual({ sizeValueId: null, ok: false, message: STALE });
    expect(await f.size(size.id)).toEqual(size);
  });

  it('saves the new weight of a person who saw the price as it is, and answers a repeat the same way', async () => {
    const { product, size } = await f.withSize(f.calculator({ tracking: 'count' }), { priceVersion: 2, weightCentigrams: 500 });
    const token = randomUUID();
    const rows = [weigh({ seenPriceVersion: 2 })];
    const first = ok(await save(f.editor, product.id, rows, { token }));
    expect(first.rows).toEqual([{ sizeValueId: null, ok: true }]);
    expect(ok(await save(f.editor, product.id, rows, { token }))).toEqual(first);
    expect(await f.size(size.id)).toMatchObject({ weightCentigrams: 700 });
  });

  it('does not ask for it where the weight is left as it was', async () => {
    const { product, size } = await pricedSince();
    const result = ok(await save(f.editor, product.id, [weigh({ quantity: 3, weightCentigrams: 500 })]));
    expect(result.rows[0]).toEqual({ sizeValueId: null, ok: true });
    expect(await f.size(size.id)).toMatchObject({ quantity: 3, weightCentigrams: 500 });
  });

  it.each(['2', 1.5, null, {}])('cannot read the seen price version %j', async (seenPriceVersion) => {
    const { product, size } = await pricedSince();
    expect(await save(f.owner, product.id, [weigh({ seenPriceVersion: seenPriceVersion as number })])).toMatchObject({
      ok: false,
      reason: 'invalid_sizes',
    });
    expect(await f.size(size.id)).toEqual(size);
  });
});

describe('unticking a size after its price was changed meanwhile', () => {
  const untick = (over: Partial<StockTableRow> = {}) => row(null, { ticked: false, expectedVersion: 1, ...over });
  /** Without a price when the page was opened; a colleague has set one since. */
  const pricedSince = () =>
    f.withSize(f.draft({ tracking: 'count' }), { ...priceColumns, pricedBy: f.owner.id, pricedAt: new Date(), priceVersion: 2 });

  it.each([{ seenPriceVersion: 1 }, {}])('keeps the size and the price nobody saw: %j', async (seen) => {
    const { product, size } = await pricedSince();
    const result = ok(await save(f.owner, product.id, [untick(seen)]));
    expect(result.rows[0]).toMatchObject({ ok: false, message: expect.stringContaining('changed after you opened it') as string });
    expect(await f.size(size.id)).toEqual(size);
  });

  it('removes it for an Owner who saw that price', async () => {
    const { product, size } = await pricedSince();
    const result = ok(await save(f.owner, product.id, [untick({ seenPriceVersion: 2 })]));
    expect(result.rows[0]).toEqual({ sizeValueId: null, ok: true });
    expect(await f.size(size.id)).toBeUndefined();
  });
});
