// Quick add. Runs against the throwaway Postgres (pnpm test:integration).
import { randomUUID } from 'node:crypto';
import { catalogProducts, categories, changeRequests } from '@argiva/db';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, ok } from '../../../test/catalog-fixtures';
import type { Viewer } from '../auth/guard';
import { careFromLast, codeTaken, quickAdd, type QuickAddInput } from './quick-add';

const f = catalogFixtures('quickadd');
const made: string[] = [];
beforeAll(() => f.setUp());
afterAll(async () => {
  await f.emptyCatalog();
  if (made.length) await db.delete(categories).where(inArray(categories.id, made));
  await f.tearDown();
});

const input = (over: Partial<QuickAddInput> = {}): QuickAddInput => ({
  token: randomUUID(),
  details: f.draft({ tracking: 'count' }),
  sizes: [{ sizeValueId: null, quantity: 1 }],
  prices: [{ sizeValueId: null, paise: 90000 }],
  ...over,
});
const inCategory = () => db.select().from(catalogProducts).where(eq(catalogProducts.categoryId, f.categoryId));
const add = (viewer: Viewer, over: Partial<QuickAddInput> = {}) => quickAdd(viewer, input(over));

/** Refused with this reason, and no product made. */
async function makesNothing(viewer: Viewer, over: Partial<QuickAddInput>, reason?: string) {
  const before = (await inCategory()).length;
  const requests = (await db.select().from(changeRequests)).length;
  const result = await add(viewer, over);
  expect(result).toMatchObject({ ok: false, ...(reason ? { reason } : {}) });
  expect((await inCategory()).length).toBe(before);
  expect((await db.select().from(changeRequests)).length).toBe(requests);
}

describe('quick add', () => {
  it('makes a draft with its one size, stock and price', async () => {
    const result = ok(await add(f.owner));
    const product = await f.product(result.id);
    expect(product).toMatchObject({ state: 'draft', publishedAt: null, code: result.code, version: result.version });
    const [size] = await f.sizes(result.id);
    expect(size).toMatchObject({ sizeValueId: null, quantity: 1 });
    expect(size!.priceInput).toMatchObject({ typedPricePaise: 90000 });
    // What Publish is then asked to match.
    expect(result.prices).toBe(`${size!.id}:${size!.priceVersion}`);
    // One transaction, so both rows carry the same time.
    expect((await f.audit(result.id)).map((entry) => entry.action).sort()).toEqual(['product.saved', 'stock.sizes_saved']);
  });

  it('takes sizes from a list, and no size at all', async () => {
    const sizes = [{ sizeValueId: f.size12, quantity: 2 }, { sizeValueId: f.size14, quantity: 0 }];
    const listed = ok(
      await add(f.owner, {
        details: f.draft({ tracking: 'count', sizeListId: f.listId }),
        sizes,
        prices: [{ sizeValueId: f.size14, paise: 70000 }],
      }),
    );
    expect((await f.sizes(listed.id)).map((size) => [size.sizeValueId, size.quantity]).sort()).toEqual(
      [[f.size12, 2], [f.size14, 0]].sort(),
    );
    const bare = ok(await add(f.owner, { sizes: [], prices: [] }));
    expect(await f.sizes(bare.id)).toEqual([]);
    expect(bare.version).toBe(1);
  });

  it('gives a blank code the next free one, and refuses a taken code', async () => {
    const first = ok(await add(f.owner, { details: f.draft({ tracking: 'count', code: '  ' }) }));
    expect(first.code).toMatch(/^[A-Z0-9]+-\d+$/);
    await makesNothing(f.owner, { details: f.draft({ tracking: 'count', code: first.code.toLowerCase() }) }, 'duplicate_code');
  });

  it('gives two people with a blank code at the same time a code each', async () => {
    const blank = () => input({ details: f.draft({ tracking: 'count', code: '' }) });
    const [first, second] = await Promise.all([quickAdd(f.owner, blank()), quickAdd(f.manager, blank())]);
    expect(ok(first).code).not.toBe(ok(second).code);
  });

  it('makes nothing for a quantity on a product tracked by piece', async () => {
    await makesNothing(f.owner, { details: f.draft({ tracking: 'piece' }), prices: [] }, 'wrong_tracking');
  });

  it('refuses a value that cannot be compared without throwing', async () => {
    const big = 1n as unknown as number;
    await makesNothing(f.owner, { sizes: [{ sizeValueId: null, quantity: big }] });
    await makesNothing(f.owner, { sizes: [{ sizeValueId: null, quantity: 1, weightCentigrams: big }] });
    await makesNothing(f.owner, { prices: [{ sizeValueId: null, paise: big }] });
    await makesNothing(f.owner, { details: f.draft({ tracking: 'count', name: big as unknown as string }) });
  });

  it('turns a Manager\u2019s price into a request', async () => {
    const result = ok(await add(f.manager));
    const [size] = await f.sizes(result.id);
    expect(size).toMatchObject({ quantity: 1, priceInput: null });
    const [request] = await db.select().from(changeRequests).where(eq(changeRequests.targetId, size!.id));
    expect(request).toMatchObject({ status: 'pending', requestedBy: f.manager.id });
    expect((await f.product(result.id)).state).toBe('draft');
  });

  it('refuses an Editor\u2019s price, and saves an Editor\u2019s draft without one', async () => {
    await makesNothing(f.editor, {}, 'forbidden');
    const result = ok(await add(f.editor, { prices: [] }));
    expect((await f.sizes(result.id))[0]).toMatchObject({ quantity: 1, priceInput: null });
  });

  it('refuses Support', async () => {
    await makesNothing(f.support, { prices: [] }, 'forbidden');
    await makesNothing({ ...f.support, role: 'owner' }, { prices: [] }, 'forbidden');
  });

  it.each([0, -1, 1.5, 1e12, Number.NaN, undefined])('makes nothing for the price %s', async (paise) => {
    await makesNothing(f.owner, { prices: [{ sizeValueId: null, paise: paise as number }] }, 'invalid_price');
  });

  it('makes nothing for a bad quantity, size or list of prices', async () => {
    await makesNothing(f.owner, { sizes: [{ sizeValueId: null, quantity: -1 }] }, 'invalid_quantity');
    await makesNothing(f.owner, { sizes: [{ sizeValueId: f.size12, quantity: 1 }] });
    await makesNothing(f.owner, { sizes: [] }, 'invalid_sizes');
    const one = { sizeValueId: null, paise: 90000 };
    await makesNothing(f.owner, { prices: [one, one] }, 'invalid_sizes');
    // A calculator product tracked by piece has no size price.
    await makesNothing(f.owner, { details: f.calculator(), sizes: [{ sizeValueId: null, quantity: 0 }] });
  });

  it('answers a repeated token with the same product and refuses it with other content', async () => {
    const sent = input();
    const [first, second] = await Promise.all([quickAdd(f.owner, sent), quickAdd(f.owner, sent)]);
    expect(second).toEqual(first);
    expect(await quickAdd(f.owner, sent)).toEqual(first);
    const rows = await db.select().from(catalogProducts).where(eq(catalogProducts.code, ok(first).code));
    expect(rows).toHaveLength(1);
    await makesNothing(f.owner, { ...sent, sizes: [{ sizeValueId: null, quantity: 2 }] }, 'invalid_details');
    await makesNothing(f.manager, sent, 'invalid_details');
  });

  it('does the work on a retry after a refusal', async () => {
    const sent = input({ prices: [{ sizeValueId: null, paise: 90000 }] });
    expect(await quickAdd(f.editor, sent)).toMatchObject({ ok: false });
    ok(await quickAdd(f.owner, sent));
  });
});

describe('care and codes', () => {
  it('takes care from the newest product of the category that has some and is not archived', async () => {
    const [category] = await db.insert(categories).values({ name: f.next(), slug: f.next() }).returning();
    made.push(category!.id);
    const of = async (name: string, care: string | null, createdAt: string, state: 'draft' | 'archived' = 'draft') => {
      const product = await f.make(f.draft({ name, categoryId: category!.id, careInstructions: care }));
      await db.update(catalogProducts).set({ createdAt: new Date(createdAt), state }).where(eq(catalogProducts.id, product.id));
    };
    expect(await careFromLast(f.editor, category!.id)).toBeNull();
    await of('Old', 'Old care', '2026-01-01');
    await of('Newer', 'Newer care', '2026-02-01');
    await of('No care', null, '2026-03-01');
    await of('Gone', 'Archived care', '2026-04-01', 'archived');
    expect(await careFromLast(f.editor, category!.id)).toEqual({ care: 'Newer care', from: 'Newer' });
    expect(await careFromLast(f.support, category!.id)).toBeNull();
    expect(await careFromLast(f.owner, 'x')).toBeNull();
  });

  it('says whether a code is taken, ignoring capitals and spaces', async () => {
    const product = await f.make(f.draft());
    expect(await codeTaken(f.editor, ` ${product.code.toLowerCase()} `)).toBe(true);
    expect(await codeTaken(f.editor, `${product.code}-NO`)).toBe(false);
    expect(await codeTaken(f.editor, '')).toBe(false);
    expect(await codeTaken(f.support, product.code)).toBe(false);
  });
});
