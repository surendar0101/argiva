// One-time tokens (once.ts) and who last changed a product. Runs against the throwaway Postgres
// (pnpm test:integration).
import { adminOnce, catalogPhotos, catalogProducts } from '@argiva/db';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogFixtures, db, ok, priceColumns } from '../../../test/catalog-fixtures';
import type { AuditTransaction } from './audit';
import { decideRequest, decideRequests } from './change-requests';
import { saveOffer } from './offers';
import { once } from './once';
import { setPhotoAlt } from './photos';
import { addPieces, movePiece, updatePiece } from './pieces';
import { publishPrices } from './price-review';
import { savePrice } from './prices';
import { inTransaction, stop } from './pricing-shared';
import { copyProduct, createProduct, updateProduct } from './products';
import { publishProduct } from './publishing';
import { saveSizes, setQuantity } from './stock';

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

  it('takes only answers that come back from JSON as they went in, and no refusal', () => {
    // Never run: the type checker is what is tested.
    const types = (tx: AuditTransaction, maybe: { note: string | undefined }, either: { ok: boolean }) => {
      // @ts-expect-error a Date comes back as text
      void once(tx, input(), () => Promise.resolve({ at: new Date() }));
      // @ts-expect-error a Date deeper down too
      void once(tx, input(), () => Promise.resolve({ rows: [{ at: new Date() }] }));
      // @ts-expect-error JSON cannot hold a bigint
      void once(tx, input(), () => Promise.resolve({ paise: 1n }));
      // @ts-expect-error an undefined field is dropped
      void once(tx, input(), () => Promise.resolve({ note: undefined }));
      // @ts-expect-error nor may a field that is sometimes undefined be required
      void once(tx, input(), () => Promise.resolve(maybe));
      // @ts-expect-error a function is dropped
      void once(tx, input(), () => Promise.resolve({ run: () => 1 }));
      // @ts-expect-error a returned refusal would be kept as the answer
      void once(tx, input(), () => Promise.resolve({ ok: false as const }));
      // @ts-expect-error nor an answer that may be one
      void once(tx, input(), () => Promise.resolve(either));
      const plain: { ok: true; id: string; note?: string; rows: { n: number | null }[] } = { ok: true, id: '', rows: [] };
      void once(tx, input(), () => Promise.resolve(plain)).then((answer) => answer.rows);
    };
    expect(types).toBeTypeOf('function');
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

  it('is set on a new product and on a copy, and by a details save', async () => {
    const product = await f.make();
    expect(await updatedBy(product.id)).toBe(f.owner.id);
    const made = ok(await createProduct(f.manager, f.draft()));
    expect(await updatedBy(made.id)).toBe(f.manager.id);
    const copy = ok(await copyProduct(f.editor, product.id, crypto.randomUUID()));
    expect(await updatedBy(copy.id)).toBe(f.editor.id);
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

/** What a price, offer or stock change of one product leaves on the product itself. */
describe('a change to one size, piece or offer', () => {
  const LONG_AGO = new Date('2000-01-01T00:00:00Z');
  const forget = (id: string) => db.update(catalogProducts).set({ updatedBy: null, updatedAt: LONG_AGO }).where(eq(catalogProducts.id, id));

  /** Forgets who changed the product, runs `change`, and checks who it names; the version must stay. */
  async function names(id: string, who: { id: string } | null, change: () => Promise<unknown>) {
    await forget(id);
    const before = (await f.product(id)).version;
    await change();
    const after = await f.product(id);
    expect(after.updatedBy).toBe(who?.id ?? null);
    if (who) expect(after.updatedAt.getTime()).toBeGreaterThan(LONG_AGO.getTime());
    else expect(after.updatedAt).toEqual(LONG_AGO);
    expect(after.version).toBe(before);
  }
  const counted = (quantity = 3) => f.withSize(f.draft({ tracking: 'count' }), { quantity });
  const price = (id: string, expectedVersion: number, typedPricePaise: number) => ({
    target: { type: 'size' as const, id },
    expectedVersion,
    typedPricePaise,
  });
  const offerOn = (id: string, expectedVersion: number, percentBasisPoints: number | null) => ({
    target: { type: 'product' as const, id },
    expectedVersion,
    offer: percentBasisPoints === null ? null : { percentBasisPoints, startsOn: null, endsOn: null },
  });
  async function requested(saved: ReturnType<typeof savePrice>) {
    const result = ok(await saved);
    if (result.status !== 'requested') throw new Error(result.status);
    return result.requestId;
  }

  it('records a price the Owner saves, and nothing for one refused or unchanged', async () => {
    const { product, size } = await counted();
    await names(product.id, f.owner, async () => ok(await savePrice(f.owner, price(size.id, size.priceVersion, 10000))));
    await names(product.id, null, async () =>
      expect(await savePrice(f.owner, price(size.id, size.priceVersion + 1, 10000))).toMatchObject({ reason: 'nothing_changed' }),
    );
    await names(product.id, null, async () =>
      expect(await savePrice(f.owner, price(size.id, size.priceVersion, 20000))).toMatchObject({ reason: 'stale' }),
    );
  });

  it('records the approver of a price, and nothing when it is asked for, withdrawn or rejected', async () => {
    const { product, size } = await counted();
    ok(await savePrice(f.owner, price(size.id, 1, 10000)));
    const version = (await f.size(size.id)).priceVersion;
    await names(product.id, null, () => requested(savePrice(f.manager, price(size.id, version, 20000))));
    await names(product.id, null, async () =>
      expect(ok(await savePrice(f.manager, price(size.id, version, 10000))).status).toBe('withdrawn'),
    );
    const rejected = await requested(savePrice(f.manager, price(size.id, version, 20000)));
    await names(product.id, null, async () => ok(await decideRequest(f.owner, rejected, 'reject')));
    const approved = await requested(savePrice(f.manager, price(size.id, version, 20000)));
    await names(product.id, f.owner, async () => ok(await decideRequest(f.owner, approved, 'approve')));
  });

  it('records an offer saved, ended or approved, and nothing when it is only asked for', async () => {
    const { product } = await f.withSize(f.draft({ tracking: 'count' }), { ...priceColumns, quantity: 3 });
    await names(product.id, f.owner, async () => ok(await saveOffer(f.owner, offerOn(product.id, 0, 1000))));
    await names(product.id, null, async () =>
      expect(await saveOffer(f.owner, offerOn(product.id, 1, 1000))).toMatchObject({ reason: 'nothing_changed' }),
    );
    await names(product.id, f.owner, async () => ok(await saveOffer(f.owner, offerOn(product.id, 1, null))));
    let asked = '';
    await names(product.id, null, async () => (asked = await requested(saveOffer(f.manager, offerOn(product.id, 2, 500)))));
    const second = await f.addPerson('owner');
    await names(product.id, second, async () => expect(ok(await decideRequests(second, [asked], 'approve')).done).toBe(1));
  });

  describe('several requests approved together', () => {
    /** A counted product with two sizes, and a Manager's new price asked for each. */
    async function askedTwice() {
      const { product, size } = await f.withSize(f.draft({ tracking: 'count', sizeListId: f.listId }), {
        sizeValueId: f.size12,
        quantity: 3,
      });
      const other = await f.addSize(product.id, { sizeValueId: f.size14, quantity: 3 });
      const requests: string[] = [];
      for (const one of [size, other]) {
        ok(await savePrice(f.owner, price(one.id, 1, 10000)));
        const version = (await f.size(one.id)).priceVersion;
        requests.push(await requested(savePrice(f.manager, price(one.id, version, 20000))));
      }
      return { product, requests };
    }
    const approve = async (ids: string[]) => expect(ok(await decideRequests(f.owner, ids, 'approve')).done).toBe(ids.length);

    it('records the approver when they are all for one product', async () => {
      const { product, requests } = await askedTwice();
      const offer = await requested(saveOffer(f.manager, offerOn(product.id, 0, 500)));
      await names(product.id, f.owner, () => approve([...requests, offer]));
    });

    it('records the approver for a single request', async () => {
      const { product, requests } = await askedTwice();
      await names(product.id, f.owner, () => approve([requests[0]!]));
    });

    it('records nothing when they are for several products, and still approves them all', async () => {
      const first = await askedTwice();
      const second = await askedTwice();
      await forget(second.product.id);
      await names(first.product.id, null, () => approve([...first.requests, ...second.requests]));
      expect(await f.product(second.product.id)).toMatchObject({ updatedBy: null, updatedAt: LONG_AGO });
      for (const id of [...first.requests, ...second.requests]) expect((await f.request(id)).status).toBe('approved');
    });
  });

  it('records a quantity change, and nothing for one refused or unchanged', async () => {
    const { product, size } = await counted(3);
    const set = (quantity: number, expectedVersion: number) => setQuantity(f.editor, { sizeId: size.id, expectedVersion, quantity });
    await names(product.id, f.editor, async () => ok(await set(4, size.version)));
    await names(product.id, null, async () => expect(await set(4, size.version + 1)).toMatchObject({ reason: 'nothing_changed' }));
    await names(product.id, null, async () => expect(await set(5, size.version)).toMatchObject({ reason: 'stale' }));
  });

  it('records a piece moved or changed', async () => {
    const { product, size } = await f.withSize();
    const piece = await f.addPiece(product.id, size.id);
    await names(product.id, f.editor, async () => ok(await movePiece(f.editor, { pieceId: piece.id, expectedVersion: 1, to: 'sold' })));
    await names(product.id, null, async () =>
      expect(await movePiece(f.editor, { pieceId: piece.id, expectedVersion: 1, to: 'sold' })).toMatchObject({ reason: 'stale' }),
    );
    await names(product.id, f.manager, async () =>
      ok(await updatePiece(f.manager, { pieceId: piece.id, expectedVersion: 2, weightCentigrams: 250 })),
    );
    await names(product.id, null, async () =>
      expect(await updatePiece(f.manager, { pieceId: piece.id, expectedVersion: 3, weightCentigrams: 250 })).toMatchObject({
        reason: 'nothing_changed',
      }),
    );
  });

  it('records nothing when prices are published from the price review, which changes many products at once', async () => {
    const { product, size } = await counted();
    ok(await savePrice(f.owner, price(size.id, 1, 10000)));
    const first = await f.size(size.id);
    ok(await savePrice(f.owner, price(size.id, first.priceVersion, 20000)));
    await names(product.id, null, async () => {
      const published = await publishPrices(f.owner, { token: crypto.randomUUID(), rows: [
        {
          target: { type: 'size', id: size.id },
          expectedVersion: first.priceVersion + 1,
          expectedFinalPaise: first.priceFinalPaise!,
          typedPricePaise: 10000,
        },
      ] });
      expect(ok(published).done).toBe(1);
    });
  });
});
