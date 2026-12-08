// Adding, moving and changing pieces. Runs against the throwaway Postgres (pnpm test:integration).
import { catalogProductSizes } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, NOWHERE, ok, priceColumns } from '../../../test/catalog-fixtures';
import { addPieces, movePiece, updatePiece } from './pieces';
import { updateProduct } from './products';

const f = catalogFixtures('pieces');
beforeAll(() => f.setUp());
afterAll(() => f.tearDown());

const roles = ['owner', 'manager', 'catalog_editor', 'support'] as const;
const person = (role: (typeof roles)[number]) =>
  ({ owner: f.owner, manager: f.manager, catalog_editor: f.editor, support: f.support })[role];

const message = (result: unknown) => (result as { message: string }).message;

const add = (
  product: { id: string },
  size: { id: string },
  what: { weights?: string; count?: number },
  expectedVersion = 1,
  viewer = f.owner,
) => addPieces(viewer, { productId: product.id, expectedVersion, sizeId: size.id, ...what });

/** A piece of a new product, added straight to the database. */
async function onePiece(over: Parameters<typeof f.addPiece>[2] = {}, calculator = true) {
  const { product, size } = await f.withSize(calculator ? f.calculator() : f.draft());
  const piece = await f.addPiece(product.id, size.id, over);
  return { product, size, piece };
}

describe('adding pieces', () => {
  it('gives piece-rate pieces the size price, with who set it and when', async () => {
    const pricedAt = new Date('2026-01-02T03:04:05Z');
    const { product, size } = await f.withSize(f.draft({ code: 'COPY-ME' }), { ...priceColumns, pricedBy: f.owner.id, pricedAt });
    await f.setState(product.id, 'published');
    const result = ok(await add(product, size, { weights: '24.1, 25' }, 1, f.editor));
    expect(result).toMatchObject({ version: 2, codes: ['COPY-ME-1', 'COPY-ME-2'] });
    const pieces = await f.pieces(product.id);
    expect(pieces.map((p) => p.weightCentigrams)).toEqual([2410, 2500]);
    for (const piece of pieces) {
      expect(piece).toMatchObject({ ...priceColumns, pricedBy: f.owner.id, pricedAt, state: 'available', version: 1, priceVersion: 1 });
    }
    expect(await f.product(product.id)).toMatchObject({ version: 2, nextPieceNumber: 3 });
    expect((await f.audit(product.id)).at(-1)).toMatchObject({
      action: 'stock.pieces_added',
      userId: f.editor.id,
      details: { added: 2, sizeId: size.id, version: 2 },
    });
    expect(await f.size(size.id)).toMatchObject({ version: 1, priceVersion: 1 });
  });

  it('makes piece-rate pieces wait when the size has no price, and takes a count', async () => {
    const { product, size } = await f.withSize();
    ok(await add(product, size, { count: 100 }));
    const pieces = await f.pieces(product.id);
    expect(pieces).toHaveLength(100);
    expect(pieces[0]).toMatchObject({ state: 'waiting_price', priceInput: null, weightCentigrams: null });
    expect((await f.product(product.id)).nextPieceNumber).toBe(101);
  });

  it('makes calculator pieces wait for a price even when the size has one', async () => {
    const { product, size } = await f.withSize(f.calculator(), priceColumns);
    await f.setState(product.id, 'published');
    ok(await add(product, size, { weights: '12' }, 1, f.editor));
    expect(await f.pieces(product.id)).toMatchObject([{ state: 'waiting_price', priceInput: null, weightCentigrams: 1200 }]);
  });

  it('refuses the same form sent twice (review focus 1)', async () => {
    const { product, size } = await f.withSize();
    ok(await add(product, size, { weights: '10' }));
    expect(await add(product, size, { weights: '10' })).toMatchObject({ ok: false, reason: 'stale' });
    expect(await f.pieces(product.id)).toHaveLength(1);
  });

  it('adds once when two are sent at the same moment', async () => {
    const { product, size } = await f.withSize();
    const results = await Promise.all([add(product, size, { count: 1 }), add(product, size, { count: 1 })]);
    expect(results.map((r) => (r.ok ? 'ok' : r.reason)).sort()).toEqual(['ok', 'stale']);
    expect(await f.pieces(product.id)).toHaveLength(1);
  });

  it.each([
    ['24.1, 24,6', '"24,6"'],
    ['10\n\n0', '"0"'],
    ['-1', '"-1"'],
    ['10; 24.123', '"24.123"'],
    ['   \n ', 'at least one weight'],
    ['10\n100000.01\n11', '"100000.01"'],
    ['10\n100000.01', '100000 g'],
    [`1\n${'9'.repeat(500)}`, '"99999999999999999999..."'],
    ['a\u0000b\u202Ec\u200B', '"abc"'],
    ['\u200B', 'hidden characters'],
    [Array.from({ length: 101 }, () => '1').join('\n'), 'at most 100 weights'],
    [`${'x'.repeat(500)}`, 'is not a weight'],
  ])('refuses the weights %j and saves nothing (review focus 2)', async (weights, said) => {
    const { product, size } = await f.withSize();
    const result = await add(product, size, { weights });
    expect(result).toMatchObject({ ok: false, reason: 'invalid_item_weight' });
    expect(message(result)).toContain(said);
    expect(message(result).length).toBeLessThan(200);
    expect(message(result)).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    expect(await f.pieces(product.id)).toEqual([]);
    expect(await f.product(product.id)).toMatchObject({ version: 1, nextPieceNumber: 1 });
  });

  it('says a pasted text is too long, not that it has too many weights', async () => {
    const { product, size } = await f.withSize();
    const result = await add(product, size, { weights: '1\n'.repeat(3000) });
    expect(result).toMatchObject({ ok: false, reason: 'invalid_item_weight' });
    expect(message(result)).toContain('too long');
    expect(message(result)).not.toContain('100 weights');
  });

  it('takes exactly 100 weights and the heaviest allowed', async () => {
    const { product, size } = await f.withSize();
    ok(await add(product, size, { weights: Array.from({ length: 99 }, () => '1').join('\n') + '\n100000' }));
    expect(await f.pieces(product.id)).toHaveLength(100);
  });

  it.each<[string, { weights?: unknown; count?: unknown }]>([
    ['both', { weights: '1', count: 1 }],
    ['neither', {}],
    ['a count of 0', { count: 0 }],
    ['a count of 101', { count: 101 }],
    ['half a piece', { count: 1.5 }],
    ['a number for weights', { weights: 5 }],
  ])('refuses %s', async (_, what) => {
    const { product, size } = await f.withSize();
    expect(await add(product, size, what as { count: number })).toMatchObject({ ok: false, reason: 'invalid_pieces' });
    expect(await f.pieces(product.id)).toEqual([]);
  });

  it('refuses calculator pieces without weights', async () => {
    const { product, size } = await f.withSize(f.calculator());
    const result = await add(product, size, { count: 2 });
    expect(result).toMatchObject({ ok: false, reason: 'invalid_pieces' });
    expect(message(result)).toContain('weight');
  });

  it('refuses pieces on a by-count product, and a size of another product', async () => {
    const counted = await f.withSize(f.draft({ tracking: 'count' }));
    expect(await add(counted.product, counted.size, { count: 1 })).toMatchObject({ reason: 'wrong_tracking' });
    const { product } = await f.withSize();
    expect(await add(product, counted.size, { count: 1 })).toMatchObject({ reason: 'not_found' });
    expect(await add(product, { id: NOWHERE }, { count: 1 })).toMatchObject({ reason: 'not_found' });
    expect(await addPieces(f.owner, undefined as never)).toMatchObject({ reason: 'invalid_details' });
  });

  it('never repeats a code after a product code is reused (review focus 5)', async () => {
    const first = await f.withSize(f.draft({ code: 'KDA' }));
    ok(await add(first.product, first.size, { count: 2 }));
    ok(await updateProduct(f.owner, { ...first.product, expectedVersion: 2, code: 'KDA-OLD' }));
    const second = await f.withSize(f.draft({ code: 'KDA' }));
    expect(ok(await add(second.product, second.size, { count: 2 })).codes).toEqual(['KDA-3', 'KDA-4']);
    // The renamed product goes on from its own number, under its new code.
    expect(ok(await add(first.product, first.size, { count: 1 }, 3)).codes).toEqual(['KDA-OLD-3']);
    ok(await updateProduct(f.owner, { ...second.product, expectedVersion: 2, code: 'KDA-NEW' }));
    ok(await updateProduct(f.owner, { ...first.product, expectedVersion: 4, code: 'KDA' }));
    expect(ok(await add(first.product, first.size, { count: 1 }, 5)).codes).toEqual(['KDA-5']);
  });

  it.each(roles)('is a stock change, never on an archived product: %s', async (role) => {
    for (const state of ['draft', 'published', 'archived'] as const) {
      const { product, size } = await f.withSize();
      await f.setState(product.id, state);
      const result = await add(product, size, { count: 1 }, 1, person(role));
      expect(result.ok, `${role} ${state}`).toBe(role !== 'support' && state !== 'archived');
    }
  });
});

describe('moving pieces', () => {
  it('marks sold without touching the price versions, and records it', async () => {
    const { product, size, piece } = await onePiece({ ...priceColumns });
    await f.setState(product.id, 'published');
    const requestId = await f.pendingRequest('piece_price', piece.id);
    expect(ok(await movePiece(f.editor, { pieceId: piece.id, expectedVersion: 1, to: 'sold' }))).toMatchObject({
      version: 2,
      state: 'sold',
    });
    expect(await f.piece(piece.id)).toMatchObject({ state: 'sold', version: 2, priceVersion: 1, priceFinalPaise: 82400 });
    expect((await f.request(requestId)).status).toBe('pending');
    expect((await f.size(size.id)).version).toBe(1);
    expect(await f.audit(piece.id)).toMatchObject([
      { action: 'stock.piece_changed', userId: f.editor.id, details: { productId: product.id, from: 'available', to: 'sold' } },
    ]);
  });

  it.each(['sold', 'withdrawn'] as const)('lets only owner and manager undo %s', async (state) => {
    const { piece } = await onePiece({ state, ...priceColumns });
    const back = { pieceId: piece.id, expectedVersion: 1, to: 'available' as const };
    expect(await movePiece(f.editor, back)).toMatchObject({ reason: 'forbidden' });
    expect(ok(await movePiece(f.manager, back)).state).toBe('available');
  });

  it.each([
    ['available', true],
    ['waiting_price', true],
    ['available', false],
    ['waiting_price', false],
  ] as const)('decides where an undone piece goes, asked for %s, priced %s', async (to, priced) => {
    const { piece } = await onePiece({ state: 'sold', ...(priced ? priceColumns : {}) });
    const expected = priced ? 'available' : 'waiting_price';
    expect(ok(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, to })).state).toBe(expected);
    expect((await f.piece(piece.id)).state).toBe(expected);
  });

  /** Withdraws a piece that is waiting for a price, then returns it as it then is. */
  async function withdrawnWhileWaiting(calculator = false) {
    const made = await onePiece({ state: 'waiting_price' }, calculator);
    ok(await movePiece(f.editor, { pieceId: made.piece.id, expectedVersion: 1, to: 'withdrawn' }));
    return made;
  }
  const priceSize = (sizeId: string, pricedAt: Date) =>
    db.update(catalogProductSizes).set({ ...priceColumns, pricedBy: f.owner.id, pricedAt }).where(eq(catalogProductSizes.id, sizeId));
  const putBack = (pieceId: string) => movePiece(f.manager, { pieceId, expectedVersion: 2, to: 'available' });

  it('gives a piece-rate piece put back the price its size has got since', async () => {
    const { size, piece } = await withdrawnWhileWaiting();
    const pricedAt = new Date('2026-02-03T04:05:06Z');
    await priceSize(size.id, pricedAt);
    expect(ok(await putBack(piece.id))).toMatchObject({ state: 'available', version: 3 });
    expect(await f.piece(piece.id)).toMatchObject({ ...priceColumns, pricedBy: f.owner.id, pricedAt, state: 'available', priceVersion: 2 });
    expect((await f.audit(piece.id)).at(-1)!.details).toMatchObject({ from: 'withdrawn', to: 'available', takenFinalPaise: 82400 });
  });

  it('leaves it waiting while the size has no price', async () => {
    const { piece } = await withdrawnWhileWaiting();
    expect(ok(await putBack(piece.id)).state).toBe('waiting_price');
    expect(await f.piece(piece.id)).toMatchObject({ priceInput: null, priceVersion: 1 });
  });

  it('never gives a calculator piece the size price', async () => {
    const { size, piece } = await withdrawnWhileWaiting(true);
    await priceSize(size.id, new Date());
    expect(ok(await putBack(piece.id)).state).toBe('waiting_price');
    expect(await f.piece(piece.id)).toMatchObject({ priceInput: null, priceVersion: 1 });
  });

  it('keeps the price a piece already has', async () => {
    const own = { ...priceColumns, priceFinalPaise: 99900 };
    const { size, piece } = await onePiece({ state: 'withdrawn', ...own }, false);
    await priceSize(size.id, new Date());
    ok(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, to: 'available' }));
    expect(await f.piece(piece.id)).toMatchObject({ priceFinalPaise: 99900, priceVersion: 1 });
  });

  it('does not let an editor put it back, priced size or not', async () => {
    const { size, piece } = await withdrawnWhileWaiting();
    await priceSize(size.id, new Date());
    expect(await movePiece(f.editor, { pieceId: piece.id, expectedVersion: 2, to: 'available' })).toMatchObject({ reason: 'forbidden' });
    expect(await f.piece(piece.id)).toMatchObject({ state: 'withdrawn', priceInput: null });
  });

  it.each([
    ['waiting_price', 'available'],
    ['waiting_price', 'sold'],
    ['sold', 'withdrawn'],
    ['withdrawn', 'sold'],
    ['available', 'waiting_price'],
  ] as const)('refuses %s to %s', async (state, to) => {
    const { piece } = await onePiece({ state });
    expect(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, to })).toMatchObject({ reason: 'invalid_move' });
    expect((await f.piece(piece.id)).state).toBe(state);
  });

  it('refuses a stale move, a state that is not one, and a missing piece', async () => {
    const { piece } = await onePiece();
    expect(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 2, to: 'sold' })).toMatchObject({ reason: 'stale' });
    expect(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, to: 'lost' as never })).toMatchObject({
      reason: 'invalid_move',
    });
    expect(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, to: 'available' })).toMatchObject({
      reason: 'invalid_move',
    });
    expect(await movePiece(f.owner, { pieceId: NOWHERE, expectedVersion: 1, to: 'sold' })).toMatchObject({ reason: 'not_found' });
  });

  it.each(roles)('is a stock change, never on an archived product: %s', async (role) => {
    for (const state of ['draft', 'published', 'archived'] as const) {
      const { product, piece } = await onePiece();
      await f.setState(product.id, state);
      const result = await movePiece(person(role), { pieceId: piece.id, expectedVersion: 1, to: 'withdrawn' });
      expect(result.ok, `${role} ${state}`).toBe(role !== 'support' && state !== 'archived');
    }
  });
});

describe('changing a piece', () => {
  it.each<[string, { weightCentigrams?: number; lineOverrides?: { kind: 'change'; id: string; value: number }[] }]>([
    ['weight', { weightCentigrams: 200 }],
    ['charges', { lineOverrides: [{ kind: 'change', id: 'design', value: 100 }] }],
  ])('clears the price of a calculator piece when its %s changes', async (_, change) => {
    const { product, piece } = await onePiece({ ...priceColumns, pricedBy: f.owner.id, pricedAt: new Date() });
    const requestId = await f.pendingRequest('piece_price', piece.id);
    expect(ok(await updatePiece(f.manager, { pieceId: piece.id, expectedVersion: 1, ...change }))).toMatchObject({
      version: 2,
      state: 'waiting_price',
    });
    expect(await f.piece(piece.id)).toMatchObject({
      ...change,
      state: 'waiting_price',
      version: 2,
      priceVersion: 2,
      priceBeforeGstPaise: null,
      priceFinalPaise: null,
      priceHandSet: null,
      priceInput: null,
      pricedBy: null,
      pricedAt: null,
    });
    expect((await f.request(requestId)).status).toBe('superseded');
    expect(await f.audit(requestId)).toMatchObject([
      { action: 'change_request.superseded', details: { targetType: 'piece_price', itemId: piece.id, replacedBy: null } },
    ]);
    expect(await f.audit(piece.id)).toMatchObject([
      { action: 'stock.piece_changed', details: { productId: product.id, priceCleared: true, previousFinalPaise: 82400 } },
    ]);
  });

  it('leaves the price version alone when there was no price', async () => {
    const { piece } = await onePiece({ state: 'waiting_price' });
    const requestId = await f.pendingRequest('piece_price', piece.id);
    ok(await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 200 }));
    expect(await f.piece(piece.id)).toMatchObject({ priceVersion: 1, version: 2, state: 'waiting_price' });
    expect((await f.request(requestId)).status).toBe('superseded');
  });

  it.each(['sold', 'withdrawn'] as const)('keeps a %s piece %s', async (state) => {
    const { piece } = await onePiece({ state, ...priceColumns });
    ok(await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 200 }));
    expect(await f.piece(piece.id)).toMatchObject({ state, priceInput: null, priceVersion: 2 });
  });

  it('keeps the price of a piece-rate piece, whose weight may be cleared', async () => {
    const { piece } = await onePiece({ ...priceColumns }, false);
    const requestId = await f.pendingRequest('piece_price', piece.id);
    ok(await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: null }));
    expect(await f.piece(piece.id)).toMatchObject({ weightCentigrams: null, state: 'available', priceVersion: 1, priceFinalPaise: 82400 });
    expect((await f.request(requestId)).status).toBe('pending');
    expect(
      await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 2, lineOverrides: [{ kind: 'remove', id: 'design' }] }),
    ).toMatchObject({ reason: 'invalid_lines' });
  });

  it.each([0, -1, 1.5, 10_000_001, null, '5'])('refuses the calculator weight %j', async (weight) => {
    const { piece } = await onePiece();
    expect(
      await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: weight as number }),
    ).toMatchObject({ reason: 'invalid_item_weight' });
  });

  it.each<[string, unknown]>([
    ['a charge that is not there', [{ kind: 'change', id: 'nope', value: 1 }]],
    ['a charge the product removed', [{ kind: 'change', id: 'design', value: 1 }]],
    ['a negative amount', [{ kind: 'change', id: 'extra', value: -1 }]],
    ['not a list', 'x'],
    [
      'too many charges',
      Array.from({ length: 20 }, (_, i) => ({
        kind: 'add',
        line: { id: `a${i}`, name: 'Add', basis: 'fixed', value: 1, customerVisible: true },
      })),
    ],
  ])('checks piece charges after the product charges: %s', async (_, lineOverrides) => {
    const { product, size } = await f.withSize(
      f.calculator({
        lineOverrides: [
          { kind: 'remove', id: 'design' },
          { kind: 'add', line: { id: 'extra', name: 'Extra', basis: 'fixed', value: 5, customerVisible: true } },
        ],
      }),
    );
    const piece = await f.addPiece(product.id, size.id);
    expect(
      await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, lineOverrides: lineOverrides as never }),
    ).toMatchObject({ reason: 'invalid_lines' });
    ok(await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, lineOverrides: [{ kind: 'change', id: 'extra', value: 9 }] }));
  });

  it('refuses a stale change, no change, and a missing piece', async () => {
    const { piece } = await onePiece({ ...priceColumns });
    expect(await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 2, weightCentigrams: 5 })).toMatchObject({ reason: 'stale' });
    expect(await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 100, lineOverrides: [] })).toMatchObject({
      reason: 'nothing_changed',
    });
    expect(await updatePiece(f.owner, { pieceId: piece.id, expectedVersion: 1 })).toMatchObject({ reason: 'nothing_changed' });
    expect(await updatePiece(f.owner, { pieceId: NOWHERE, expectedVersion: 1 })).toMatchObject({ reason: 'not_found' });
    expect(await f.piece(piece.id)).toMatchObject({ priceFinalPaise: 82400, version: 1 });
  });

  it.each(roles)('is a details change: %s', async (role) => {
    for (const state of ['draft', 'published', 'archived'] as const) {
      const { product, piece } = await onePiece();
      await f.setState(product.id, state);
      const result = await updatePiece(person(role), { pieceId: piece.id, expectedVersion: 1, weightCentigrams: 300 });
      const allowed = state !== 'archived' && (role === 'owner' || role === 'manager' || (role === 'catalog_editor' && state === 'draft'));
      expect(result.ok, `${role} ${state}`).toBe(allowed);
    }
  });
});
