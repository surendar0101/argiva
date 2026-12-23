// One-time tokens (once.ts) and who last changed a product. Runs against the throwaway Postgres
// (pnpm test:integration).
import { adminOnce, catalogPhotos } from '@argiva/db';
import { inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogFixtures, db, ok, priceColumns } from '../../../test/catalog-fixtures';
import type { AuditTransaction } from './audit';
import { once } from './once';
import { setPhotoAlt } from './photos';
import { addPieces } from './pieces';
import { inTransaction, stop } from './pricing-shared';
import { updateProduct } from './products';
import { publishProduct } from './publishing';
import { saveSizes } from './stock';

const f = catalogFixtures('once');
beforeAll(() => f.setUp());
beforeEach(() => db.delete(adminOnce));
afterAll(async () => {
  await db.delete(adminOnce);
  await f.tearDown();
});

type Answer = { made: number };
const input = (token: string = crypto.randomUUID(), userId = f.owner.id, action = 'product.copy') => ({ token, userId, action });
const run = (of: ReturnType<typeof input>, work: (tx: AuditTransaction) => Promise<Answer>) =>
  inTransaction({ db }, async (tx) => ({ ok: true as const, answer: await once(tx, of, () => work(tx)) }));
const tokens = async () => (await db.select({ token: adminOnce.token }).from(adminOnce)).map((row) => row.token);
/** Work that only answers, or only refuses. */
const answers = (made: number) => () => Promise.resolve({ made });
const refuses = () => Promise.resolve().then((): never => stop('stale'));
const pause = () => new Promise((resolve) => setTimeout(resolve, 200));

describe('once', () => {
  it('does the work once for two calls at the same moment, and gives both the same answer', async () => {
    const same = input();
    let done = 0;
    const work = async () => {
      done += 1;
      const made = done;
      // Long enough for the other call to arrive while this one is still open.
      await pause();
      return { made };
    };
    const [first, second] = await Promise.all([run(same, work), run(same, work)]);
    expect(done).toBe(1);
    expect(first).toEqual({ ok: true, answer: { made: 1 } });
    expect(second).toEqual(first);
  });

  it('gives a later repeat the stored answer without doing the work again', async () => {
    const same = input();
    await run(same, answers(1));
    expect(await run(same, answers(2))).toEqual({ ok: true, answer: { made: 1 } });
  });

  it('leaves no token behind when the work fails, so a retry works', async () => {
    const same = input();
    const refused = await run(same, refuses);
    expect(refused).toMatchObject({ ok: false, reason: 'stale' });
    expect(await tokens()).toEqual([]);
    expect(await run(same, answers(2))).toEqual({ ok: true, answer: { made: 2 } });
  });

  it('lets the second call do the work when the first one, still open, fails', async () => {
    const same = input();
    let calls = 0;
    const work = async (): Promise<Answer> => {
      calls += 1;
      if (calls > 1) return { made: calls };
      await pause();
      return stop('stale');
    };
    const results = await Promise.all([run(same, work), run(same, work)]);
    expect(results.filter((result) => result.ok)).toEqual([{ ok: true, answer: { made: 2 } }]);
  });

  it("refuses another person's token, and a token used for something else", async () => {
    const mine = input();
    await run(mine, answers(1));
    let done = 0;
    const work = () => Promise.resolve({ made: (done += 1) });
    for (const other of [{ ...mine, userId: f.manager.id }, { ...mine, action: 'product.create' }]) {
      expect(await run(other, work)).toMatchObject({ ok: false, reason: 'invalid_details' });
    }
    expect(done).toBe(0);
  });

  it('refuses a token that is not a UUID', async () => {
    let done = 0;
    expect(await run(input('again'), () => Promise.resolve({ made: (done += 1) }))).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(done).toBe(0);
  });

  it('removes at most 50 tokens older than 24 hours when a new one is stored', async () => {
    const aged = (count: number, age: string) =>
      Array.from({ length: count }, () => ({
        ...input(),
        answer: {},
        createdAt: sql`now() - ${age}::interval`,
      }));
    const old = aged(60, '25 hours');
    const recent = aged(1, '23 hours');
    await db.insert(adminOnce).values([...old, ...recent]);
    const oldLeft = async () => db.$count(adminOnce, inArray(adminOnce.token, old.map((row) => row.token)));

    const first = input();
    await run(first, answers(1));
    expect(await oldLeft()).toBe(10);
    // A repeat stores nothing new, so it removes nothing.
    await run(first, answers(2));
    expect(await oldLeft()).toBe(10);
    await run(input(), answers(1));
    expect(await oldLeft()).toBe(0);
    expect(await tokens()).toContain(recent[0]!.token);
  });
});

describe('who last changed a product', () => {
  const updatedBy = async (id: string) => (await f.product(id)).updatedBy;

  it('is empty on a new product, and is set by a details save', async () => {
    const product = await f.make();
    expect(await updatedBy(product.id)).toBeNull();
    ok(await updateProduct(f.editor, { ...product, name: 'Toe ring, wide' }));
    expect(await updatedBy(product.id)).toBe(f.editor.id);
  });

  it('is set by a size save and by adding pieces', async () => {
    const product = await f.make(f.draft({ sizeListId: f.listId }));
    const sized = ok(await saveSizes(f.manager, { productId: product.id, expectedVersion: 1, sizes: [{ sizeValueId: f.size12 }] }));
    expect(await updatedBy(product.id)).toBe(f.manager.id);
    const [size] = await f.sizes(product.id);
    ok(await addPieces(f.owner, { productId: product.id, expectedVersion: sized.version, sizeId: size!.id, count: 1 }));
    expect(await updatedBy(product.id)).toBe(f.owner.id);
  });

  it('is set by a photo change and by publishing', async () => {
    const draft = f.draft({ careInstructions: 'Wipe with a soft cloth.', returnEligibility: 'No returns.', description: 'A toe ring.' });
    const { product } = await f.withSize({ ...draft, tracking: 'count' }, { ...priceColumns, quantity: 3 });
    const [photo] = await db
      .insert(catalogPhotos)
      .values({ productId: product.id, position: 0, keyPrefix: `photos/${product.id}/once`, width: 640, height: 480, alt: 'Before', createdBy: f.owner.id })
      .returning();
    const changed = ok(await setPhotoAlt(f.editor, { photoId: photo!.id, expectedVersion: 1, alt: 'After' }));
    expect(await updatedBy(product.id)).toBe(f.editor.id);
    ok(await publishProduct(f.manager, { id: product.id, expectedVersion: changed.version }));
    expect(await updatedBy(product.id)).toBe(f.manager.id);
  });
});
