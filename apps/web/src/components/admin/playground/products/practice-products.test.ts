import { can, mayEditDetails, mayMovePiece, type AdminRole, type PieceState, type ProductState } from '@argiva/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProductDraft } from '../../../../lib/product-schema';
import {
  COPY_CATEGORY_DEACTIVATED,
  COPY_SILVER_DEACTIVATED,
  MESSAGES,
  MISSING_PRODUCT_CHARGE,
  missingPieceChargeMessage,
  orphanedPieceChargesMessage,
  STALE_PRICE_MESSAGE,
  SIZE_PRICE_WAITING,
} from '../../../../lib/refusal-messages';
import { PRACTICE_KEY, savePractice, samplePractice } from '../practice-store';
import {
  addPieces,
  archive,
  copyProduct,
  copyRealProduct,
  decideRequest,
  loadProducts,
  movePiece,
  practiceChoices,
  practiceRequests,
  practiceView,
  PRODUCTS_KEY,
  reset,
  resetProducts,
  sampleProducts,
  saveList,
  savePrice,
  saveProduct,
  saveProducts,
  saveSettings,
  saveSilver,
  saveSizes,
  setLowStockLimit,
  setQuantity,
  suggestCode,
  suggestPrice,
  updatePiece,
  type Outcome,
  type PracticeProducts,
} from './practice-products';
import { toQuery } from '../../../../modules/products/list/query';
import { readView } from '../../../../modules/products/list/read-view';
import { practiceList } from './practice-list';

/** The practice list's rows, by name, as the list screen asks for them. */
const listed = (state: PracticeProducts, params: Record<string, string> = {}) =>
  practiceList(state, toQuery(readView(params, 'name', true)), 'owner').rows;

const PHOTO_ID = '11111111-1111-4111-8111-111111111111';
const ROLES: AdminRole[] = ['owner', 'manager', 'catalog_editor'];
const refused = (message: string) => ({ ok: false, message });

/** The state after a change that must succeed. */
function done(outcome: Outcome): PracticeProducts {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.state;
}

const named = (state: PracticeProducts, name: string) => state.products.find((product) => product.name === name)!;
const toeRing = (state: PracticeProducts) => named(state, 'Practice toe ring');
const kada = (state: PracticeProducts) => named(state, 'Practice kada');
const byId = (state: PracticeProducts, id: string) => state.products.find((product) => product.id === id)!;
const view = (state: PracticeProducts, id: string) => practiceView(state, id)!;

function draft(state: PracticeProducts, changes: Partial<ProductDraft> = {}): ProductDraft {
  return {
    name: 'Practice anklet',
    code: 'PA-1',
    categoryId: state.categories[0]!.id,
    tracking: 'count',
    method: 'piece_rate',
    purity: '80',
    finish: 'plain',
    ...changes,
  };
}

/** A new product with one size, of the given kind. */
function made(tracking: 'piece' | 'count', method: 'piece_rate' | 'calculator', state = sampleProducts()) {
  const created = saveProduct(
    state,
    'owner',
    draft(state, { tracking, method, ...(method === 'calculator' ? { silverCategoryId: state.silver[0]!.id } : {}) }),
  );
  if (!created.ok) throw new Error(created.message);
  const id = created.id!;
  const weighed = method === 'calculator' && tracking === 'count' ? { weightCentigrams: 1000 } : {};
  const sized = done(saveSizes(created.state, 'owner', { productId: id, sizes: [{ sizeValueId: null, ...weighed }] }));
  return { state: sized, id, sizeId: byId(sized, id).sizes[0]!.id };
}

const priceSize = (state: PracticeProducts, id: string, typedPricePaise?: number, role: AdminRole = 'owner') =>
  savePrice(state, role, { target: { type: 'size', id }, typedPricePaise });
const pricePiece = (state: PracticeProducts, id: string, typedPricePaise?: number, role: AdminRole = 'owner') =>
  savePrice(state, role, { target: { type: 'piece', id }, typedPricePaise });
const inState = (state: PracticeProducts, id: string, productState: ProductState): PracticeProducts => ({
  ...state,
  products: state.products.map((product) =>
    product.id === id
      ? {
          ...product,
          state: productState,
          // A published product has what publishing needs.
          ...(productState === 'published'
            ? { careInstructions: 'Wipe dry.', photos: [{ id: PHOTO_ID, pieceId: null, alt: product.name }] }
            : {}),
        }
      : product,
  ),
});
const inPieceState = (state: PracticeProducts, pieceId: string, pieceState: PieceState): PracticeProducts => ({
  ...state,
  products: state.products.map((product) => ({
    ...product,
    pieces: product.pieces.map((piece) => (piece.id === pieceId ? { ...piece, state: pieceState } : piece)),
  })),
});

function memory(start: Record<string, string> = {}) {
  const values = new Map(Object.entries(start));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('offers when sizes can no longer be priced', () => {
  it('switching a calculator product to be tracked by piece removes its size offers and sets aside their requests', () => {
    const { state, id, sizeId } = made('count', 'calculator');
    const asked = {
      ...state,
      offers: [{ type: 'size' as const, targetId: sizeId, version: 1, offer: { priceBeforeGstPaise: 40000, startsOn: null, endsOn: null } }],
      offerRequests: [
        { id: 'r1', type: 'size' as const, targetId: sizeId, baseVersion: 1, before: null, offer: null, createdAt: new Date().toISOString() },
      ],
    };
    const product = byId(asked, id);
    const next = done(saveProduct(asked, 'owner', { ...draft(asked, { tracking: 'piece', method: 'calculator', silverCategoryId: product.silverCategoryId! }), id }));
    expect(next.offers).toMatchObject([{ targetId: sizeId, version: 2, offer: null }]);
    expect(next.offerRequests).toEqual([]);
  });
});

describe('samples and storage', () => {
  it('starts with a made-up piece-rate toe ring by count and a calculator kada by piece', () => {
    const state = sampleProducts();
    expect(toeRing(state)).toMatchObject({ method: 'piece_rate', tracking: 'count', state: 'draft' });
    expect(kada(state)).toMatchObject({ method: 'calculator', tracking: 'piece', state: 'draft' });
    expect(kada(state).pieces.map((piece) => piece.state)).toEqual(['available', 'waiting_price']);
    expect(listed(state).map((product) => [product.name, product.stock.low, product.needsPrice])).toEqual([
      ['Practice kada', true, true],
      ['Practice toe ring', true, false],
    ]);
  });

  it('keeps practice under its own key and leaves stage 1 practice alone', () => {
    expect(PRODUCTS_KEY).toBe('argiva.practice.products.v1');
    const storage = memory();
    savePractice(storage, samplePractice());
    const before = storage.values.get(PRACTICE_KEY);
    const changed = done(setLowStockLimit(sampleProducts(), 'owner', { limit: 3 }));
    expect(saveProducts(storage, changed)).toBeNull();
    expect(loadProducts(storage)).toEqual({ state: changed, warning: null });
    resetProducts(storage);
    expect(storage.values.has(PRODUCTS_KEY)).toBe(false);
    expect(storage.values.get(PRACTICE_KEY)).toBe(before);
  });

  it.each([
    ['not JSON', '{'],
    ['another shape', '{"products":[]}'],
    ['too long', ' '.repeat(2_000_001)],
    ['a size of a missing value', JSON.stringify(sampleProducts()).replace(/"sizeValueId":"[0-9a-f-]+"/, '"sizeValueId":null')],
    ['a missing category', JSON.stringify({ ...sampleProducts(), categories: [] })],
    ['a bad price', JSON.stringify(sampleProducts()).replace(/"finalPaise":\d+/, '"finalPaise":"free"')],
  ])('shows the samples with a message when what is stored is %s', (_what, stored) => {
    const loaded = loadProducts(memory({ [PRODUCTS_KEY]: stored }));
    expect(loaded.state).toEqual(sampleProducts());
    expect(loaded.warning).toContain('could not be read');
  });

  it('says so when the browser will not keep practice', () => {
    expect(loadProducts(null).warning).toContain('not letting');
    expect(saveProducts(null, sampleProducts())).toContain('could not be kept');
    expect(resetProducts(null).warning).toContain('could not be removed');
    expect(loadProducts(memory()).warning).toBeNull();
  });

  it('reset restores the samples for every role', () => {
    const changed = done(setLowStockLimit(sampleProducts(), 'owner', { limit: 3 }));
    for (const role of ROLES) expect(done(reset(changed, role))).toEqual(sampleProducts());
  });

  it('sends nothing to the server', () => {
    const fetch = vi.fn();
    const beacon = vi.fn();
    const request = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('XMLHttpRequest', request);
    vi.stubGlobal('navigator', { sendBeacon: beacon });
    const storage = memory();
    let state = loadProducts(storage).state;
    const ring = toeRing(state);
    state = done(setQuantity(state, 'owner', { sizeId: ring.sizes[0]!.id, quantity: 9 }));
    state = done(priceSize(state, ring.sizes[0]!.id, 60000, 'manager'));
    state = done(decideRequest(state, 'owner', { requestId: state.requests[0]!.id, decision: 'approve' }));
    state = done(copyProduct(state, 'owner', { productId: ring.id }));
    saveProducts(storage, state);
    resetProducts(storage);
    expect(fetch).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});

describe('the four kinds of product', () => {
  it('piece rate by count: a typed price and a quantity', () => {
    const { state, id, sizeId } = made('count', 'piece_rate');
    expect(priceSize(state, sizeId)).toMatchObject({ ok: false });
    const priced = done(priceSize(state, sizeId, 50000));
    const stocked = done(setQuantity(priced, 'catalog_editor', { sizeId, quantity: 4 }));
    expect(view(stocked, id).sizes[0]).toMatchObject({ quantity: 4, price: { finalPaise: 50000 } });
  });

  it('calculator by count: a weight per size gives the suggestion, and a new weight clears the price', () => {
    const { state, id, sizeId } = made('count', 'calculator');
    const suggested = suggestPrice(state, 'owner', { type: 'size', id: sizeId });
    expect(suggested).toMatchObject({ ok: true, result: { ok: true } });
    const priced = done(priceSize(state, sizeId));
    expect(view(priced, id).sizes[0]!.price).toMatchObject({ finalPaise: 150000, handSet: false });
    const reweighed = done(saveSizes(priced, 'owner', { productId: id, sizes: [{ sizeValueId: null, weightCentigrams: 1100 }] }));
    expect(view(reweighed, id).sizes[0]!.price).toBeNull();
    expect(view(reweighed, id).sizes[0]!.priceVersion).toBeGreaterThan(view(priced, id).sizes[0]!.priceVersion);
  });

  it('piece rate by piece: a new piece takes the size price, and a size price reaches waiting pieces', () => {
    const { state, id, sizeId } = made('piece', 'piece_rate');
    const waiting = done(addPieces(state, 'catalog_editor', { productId: id, sizeId, count: 2 }));
    expect(byId(waiting, id).pieces.map((piece) => piece.state)).toEqual(['waiting_price', 'waiting_price']);
    const priced = done(priceSize(waiting, sizeId, 70000));
    expect(byId(priced, id).pieces.map((piece) => [piece.state, piece.price?.finalPaise])).toEqual([
      ['available', 70000],
      ['available', 70000],
    ]);
    const more = done(addPieces(priced, 'owner', { productId: id, sizeId, weights: '5.5' }));
    expect(byId(more, id).pieces[2]).toMatchObject({ state: 'available', weightCentigrams: 550, price: { finalPaise: 70000 } });
    // Pieces with a price keep it.
    const repriced = done(priceSize(more, sizeId, 80000));
    expect(byId(repriced, id).pieces.map((piece) => piece.price?.finalPaise)).toEqual([70000, 70000, 70000]);
  });

  it('calculator by piece: each piece waits and is priced from its own weight', () => {
    const { state, id, sizeId } = made('piece', 'calculator');
    expect(addPieces(state, 'owner', { productId: id, sizeId, count: 1 })).toMatchObject({ ok: false });
    expect(priceSize(state, sizeId, 1000)).toEqual(refused(MESSAGES.wrong_target));
    const added = done(addPieces(state, 'owner', { productId: id, sizeId, weights: '10\n20' }));
    const [first, second] = byId(added, id).pieces;
    expect([first!.state, second!.state]).toEqual(['waiting_price', 'waiting_price']);
    const priced = done(pricePiece(added, first!.id));
    expect(byId(priced, id).pieces[0]).toMatchObject({ state: 'available', price: { finalPaise: 150000 } });
  });

  it('reads weights by the same rules as the real screen', () => {
    const { state, id, sizeId } = made('piece', 'calculator');
    const add = (weights: string) => addPieces(state, 'owner', { productId: id, sizeId, weights });
    for (const weights of ['', '24,6', '0', '100000.01', 'abc', '1\n'.repeat(101)]) expect(add(weights).ok).toBe(false);
    expect(add('100000').ok).toBe(true);
    const heavy = saveSizes(made('count', 'calculator').state, 'owner', {
      productId: made('count', 'calculator').id,
      sizes: [{ sizeValueId: null, weightCentigrams: 10_000_001 }],
    });
    expect(heavy.ok).toBe(false);
  });
});

describe('who can do what', () => {
  it.each(ROLES)('lists, limit, archive, price and approval follow the permissions of %s', (role) => {
    const state = sampleProducts();
    const ring = toeRing(state);
    const allowed = (outcome: Outcome, permission: Parameters<typeof can>[1]) => {
      if (can(role, permission)) expect(outcome.ok).toBe(true);
      else expect(outcome).toEqual(refused(MESSAGES.forbidden));
    };
    allowed(saveList(state, role, { kind: 'occasion', tag: { name: 'Practice festival', retired: false } }), 'lists.manage');
    allowed(setLowStockLimit(state, role, { limit: 2 }), 'lists.manage');
    allowed(archive(state, role, { productId: ring.id }), 'products.manage');
    allowed(priceSize(state, ring.sizes[0]!.id, 61000, role), 'products.price');
    const asked = done(priceSize(state, ring.sizes[0]!.id, 61000, 'manager'));
    allowed(decideRequest(asked, role, { requestId: asked.requests[0]!.id, decision: 'approve' }), 'pricing.approve');
    expect(suggestPrice(state, role, { type: 'size', id: ring.sizes[0]!.id }).ok).toBe(can(role, 'products.price'));
  });

  it('refuses someone without the permission before looking at what they typed', () => {
    const state = sampleProducts();
    const no = refused(MESSAGES.forbidden);
    expect(saveList(state, 'catalog_editor', { kind: 'occasion', tag: { name: ' ', retired: false } })).toEqual(no);
    expect(saveList(state, 'catalog_editor', { kind: 'size_list', list: { name: ' ', values: [] } })).toEqual(no);
    expect(setLowStockLimit(state, 'catalog_editor', { limit: -1 })).toEqual(no);
    expect(priceSize(state, toeRing(state).sizes[0]!.id, -1, 'catalog_editor')).toEqual(no);
  });

  it.each(ROLES.flatMap((role) => (['draft', 'published', 'archived'] as const).map((state) => [role, state] as const)))(
    '%s editing a %s product follows mayEditDetails',
    (role, productState) => {
      const start = sampleProducts();
      const { id, sizes } = kada(start);
      const state = inState(start, id, productState);
      const current = byId(state, id);
      const attempts = [
        saveProduct(state, role, { ...current, id, description: 'Changed in practice' }),
        saveSizes(state, role, { productId: id, sizes: [] }),
        updatePiece(state, role, { pieceId: current.pieces[1]!.id, weightCentigrams: 2600 }),
      ];
      for (const attempt of attempts) {
        if (productState === 'archived') expect(attempt).toEqual(refused(MESSAGES.archived));
        else if (!mayEditDetails(role, productState)) expect(attempt).toEqual(refused(MESSAGES.forbidden));
        // The only size has pieces, so nobody can remove it.
        else if (attempt === attempts[1]) expect(attempt).toEqual(refused('The one size has pieces or stock, so it cannot be removed.'));
        else expect(attempt.ok).toBe(true);
      }
      // Stock changes are open to every role except on an archived product.
      const stock = [
        addPieces(state, role, { productId: id, sizeId: sizes[0]!.id, weights: '9' }),
        movePiece(state, role, { pieceId: current.pieces[0]!.id, to: 'sold' }),
        setQuantity(state, role, { sizeId: toeRing(state).sizes[0]!.id, quantity: 8 }),
      ];
      expect(stock[0]!.ok).toBe(productState !== 'archived');
      expect(stock[1]!.ok).toBe(productState !== 'archived');
      expect(stock[2]!.ok).toBe(true);
    },
  );

  const STATES: PieceState[] = ['waiting_price', 'available', 'sold', 'withdrawn'];
  it.each(ROLES)('moving pieces as %s follows mayMovePiece', (role) => {
    const start = sampleProducts();
    const priced = kada(start).pieces[0]!;
    for (const from of STATES) {
      for (const to of STATES) {
        const outcome = movePiece(inPieceState(start, priced.id, from), role, { pieceId: priced.id, to });
        // This piece has a price, so putting it back always makes it available.
        const real = (from === 'sold' || from === 'withdrawn') && to === 'waiting_price' ? 'available' : to;
        if (mayMovePiece(role, from, real)) {
          expect(kada(done(outcome)).pieces[0]!.state).toBe(real);
        } else {
          expect(outcome).toEqual(refused(mayMovePiece('owner', from, real) ? MESSAGES.forbidden : MESSAGES.invalid_move));
        }
      }
    }
  });

  const ASK = 'This has a saved price, so only the Owner can change it. Ask the Owner to make this change.';

  it.each(['manager', 'catalog_editor'] as const)('a %s never clears or removes a saved price', (role) => {
    const counted = made('count', 'calculator');
    const priced = done(priceSize(counted.state, counted.sizeId));
    const sizes = (weightCentigrams: number) => ({ productId: counted.id, sizes: [{ sizeValueId: null, weightCentigrams }] });
    expect(saveSizes(priced, role, sizes(1100))).toEqual(refused(ASK));
    expect(saveSizes(priced, role, { productId: counted.id, sizes: [] })).toEqual(refused(ASK));
    expect(saveSizes(counted.state, role, sizes(1100)).ok).toBe(true);
    expect(saveSizes(priced, 'owner', sizes(1100)).ok).toBe(true);

    const state = sampleProducts();
    const [withPrice, without] = kada(state).pieces;
    const noDesign = [{ kind: 'remove' as const, id: 'design' }];
    for (const input of [{ weightCentigrams: 2500 }, { lineOverrides: noDesign }]) {
      expect(updatePiece(state, role, { pieceId: withPrice!.id, ...input })).toEqual(refused(ASK));
      expect(updatePiece(state, 'owner', { pieceId: withPrice!.id, ...input }).ok).toBe(true);
    }
    expect(updatePiece(state, role, { pieceId: without!.id, weightCentigrams: 2600 }).ok).toBe(true);
  });

  it('an editor cannot set a price, or change the charges of an unpriced piece, as a Manager can', () => {
    const counted = made('count', 'calculator');
    expect(priceSize(counted.state, counted.sizeId, 1, 'catalog_editor')).toEqual(refused(MESSAGES.forbidden));
    const state = sampleProducts();
    const input = { pieceId: kada(state).pieces[1]!.id, lineOverrides: [{ kind: 'remove' as const, id: 'design' }] };
    expect(updatePiece(state, 'catalog_editor', input)).toEqual(refused(MESSAGES.charges_locked));
    expect(updatePiece(state, 'manager', input).ok).toBe(true);
  });

  it('an editor cannot change charges, and what they send is ignored', () => {
    const start = sampleProducts();
    const { id } = kada(start);
    const removal = [{ kind: 'remove' as const, id: 'design' }];
    const owned = done(saveProduct(start, 'owner', { ...kada(start), id, lineOverrides: removal }));
    expect(kada(owned).lineOverrides).toEqual(removal);
    const edited = done(saveProduct(owned, 'catalog_editor', { ...kada(owned), id, lineOverrides: [], name: 'Practice kada two' }));
    expect(byId(edited, id).lineOverrides).toEqual(removal);
    const created = saveProduct(start, 'catalog_editor', draft(start, { method: 'calculator', silverCategoryId: start.silver[0]!.id, lineOverrides: removal }));
    expect(created.ok && byId(created.state, created.id!).lineOverrides).toEqual([]);
    // A new silver category would orphan the changes.
    const second = done(saveSilver(owned, 'owner', { ...owned.silver[0]!, id: undefined, name: 'Practice 80', purity: '80' }));
    const moved = saveProduct(second, 'catalog_editor', { ...kada(second), id, silverCategoryId: second.silver[1]!.id });
    expect(moved.ok).toBe(false);
    expect(!moved.ok && moved.message).toContain('This product has charge changes');
  });

  it('lets every role copy a product', () => {
    const state = sampleProducts();
    for (const role of ROLES) expect(copyProduct(state, role, { productId: kada(state).id }).ok).toBe(true);
  });
});

describe('charges that would be orphaned, or are', () => {
  const polish = { id: 'polish', name: 'Polish', basis: 'fixed' as const, value: 5000, customerVisible: true };
  const added = [{ kind: 'add' as const, line: polish }];
  const dearer = [{ kind: 'change' as const, id: 'polish', value: 9000 }];
  const noMaking = [{ kind: 'remove' as const, id: 'making' }];
  const withCharges = () => {
    const start = sampleProducts();
    const owned = done(saveProduct(start, 'owner', { ...kada(start), id: kada(start).id, lineOverrides: added }));
    const piece = kada(owned).pieces[1]!;
    return { state: done(updatePiece(owned, 'owner', { pieceId: piece.id, lineOverrides: dearer })), piece };
  };
  const bare = (state: PracticeProducts) =>
    done(saveSilver(state, 'owner', { ...state.silver[0]!, id: state.silver[0]!.id, lines: [state.silver[0]!.lines[0]!] }));

  it('refuses removing a charge a piece changes, or a silver category without it, in the real words', () => {
    const { state, piece } = withCharges();
    const message = orphanedPieceChargesMessage([piece.code]);
    for (const role of ['owner', 'manager'] as const) {
      expect(saveProduct(state, role, { ...kada(state), id: kada(state).id, lineOverrides: [] })).toEqual(refused(message));
    }
    const other = done(saveSilver(state, 'owner', { ...state.silver[0]!, id: undefined, name: 'Practice 80', lines: [] }));
    expect(
      saveProduct(other, 'owner', { ...kada(other), id: kada(other).id, silverCategoryId: other.silver[1]!.id, lineOverrides: [] }),
    ).toEqual(refused(message));
    const cleared = done(updatePiece(state, 'owner', { pieceId: piece.id, lineOverrides: [] }));
    expect(saveProduct(cleared, 'owner', { ...kada(cleared), id: kada(cleared).id, lineOverrides: [] }).ok).toBe(true);
  });

  it('says what to do when a charge is gone, and the way out works', () => {
    const start = sampleProducts();
    const piece = kada(start).pieces[1]!;
    const owned = done(updatePiece(start, 'owner', { pieceId: piece.id, lineOverrides: noMaking }));
    const gone = bare(owned);
    const target = { type: 'piece' as const, id: piece.id };
    const words = missingPieceChargeMessage(piece.code);
    const suggested = suggestPrice(gone, 'owner', target);
    expect(suggested.ok && suggested.result).toMatchObject({ ok: false, detail: words });
    expect(pricePiece(gone, piece.id)).toEqual(refused(words));
    const cleared = done(updatePiece(gone, 'owner', { pieceId: piece.id, lineOverrides: [] }));
    expect(pricePiece(cleared, piece.id).ok).toBe(true);

    const productWide = done(saveProduct(start, 'owner', { ...kada(start), id: kada(start).id, lineOverrides: noMaking }));
    const without = bare(productWide);
    expect(pricePiece(without, piece.id)).toEqual(refused(MISSING_PRODUCT_CHARGE));
    const saved = done(saveProduct(without, 'owner', { ...kada(without), id: kada(without).id, lineOverrides: [] }));
    expect(pricePiece(saved, piece.id).ok).toBe(true);
  });

  it('will not copy a product whose silver or shop category is deactivated', () => {
    const start = sampleProducts();
    const silverOff = done(saveSilver(start, 'owner', { ...start.silver[0]!, active: false }));
    expect(copyProduct(silverOff, 'catalog_editor', { productId: kada(start).id })).toEqual(refused(COPY_SILVER_DEACTIVATED));
    const shopOff = { ...start, categories: start.categories.map((one) => ({ ...one, active: false })) };
    expect(copyProduct(shopOff, 'owner', { productId: toeRing(start).id })).toEqual(refused(COPY_CATEGORY_DEACTIVATED));
  });
});

describe('prices waiting for the Owner', () => {
  const asked = () => {
    const state = sampleProducts();
    const size = toeRing(state).sizes[0]!;
    const outcome = priceSize(state, size.id, 60000, 'manager');
    if (!outcome.ok) throw new Error(outcome.message);
    expect(outcome.status).toBe('requested');
    return { state: outcome.state, size, requestId: outcome.state.requests[0]!.id };
  };

  it('keeps the old price until approval, then applies the new one', () => {
    const { state, size, requestId } = asked();
    expect(toeRing(state).sizes[0]!.price!.finalPaise).toBe(50000);
    expect(view(state, toeRing(state).id).pendingPriceRequests).toMatchObject([{ targetId: size.id, price: { finalPaise: 60000 } }]);
    expect(practiceRequests(state)).toMatchObject([{ stale: false, target: 'Size 12', after: { finalPaise: 60000 } }]);
    const approved = done(decideRequest(state, 'owner', { requestId, decision: 'approve' }));
    expect(toeRing(approved).sizes[0]!.price!.finalPaise).toBe(60000);
    expect(approved.requests).toEqual([]);
  });

  it('rejecting leaves the price', () => {
    const { state, requestId } = asked();
    const rejected = done(decideRequest(state, 'owner', { requestId, decision: 'reject' }));
    expect(toeRing(rejected).sizes[0]!.price!.finalPaise).toBe(50000);
    expect(rejected.requests).toEqual([]);
    expect(decideRequest(rejected, 'owner', { requestId, decision: 'approve' })).toEqual(refused(MESSAGES.not_found));
  });

  it('restocking does not cancel it, whichever way stock moves', () => {
    const { state, size, requestId } = asked();
    const restocked = done(setQuantity(state, 'catalog_editor', { sizeId: size.id, quantity: 40 }));
    const sold = done(setQuantity(restocked, 'catalog_editor', { sizeId: size.id, quantity: 0 }));
    expect(practiceRequests(sold)[0]!.stale).toBe(false);
    expect(decideRequest(sold, 'owner', { requestId, decision: 'approve' }).ok).toBe(true);
  });

  it.each([
    ['rounding', (state: PracticeProducts) => saveSettings(state, 'owner', { rounding: { stepPaise: 1000, mode: 'up' }, gst: state.gst })],
    ['GST', (state: PracticeProducts) => saveSettings(state, 'owner', { rounding: state.rounding, gst: { enabled: true, rateBasisPoints: 300 } })],
    ['the saved price', (state: PracticeProducts) => priceSize(state, toeRing(state).sizes[0]!.id, 55000)],
  ])('is out of date, or gone, once %s changes', (what, change) => {
    const { state, requestId } = asked();
    const changed = done(change(state));
    const approval = decideRequest(changed, 'owner', { requestId, decision: 'approve' });
    // A price saved by the Owner takes the request's place altogether.
    expect(approval).toEqual(refused(what === 'the saved price' ? MESSAGES.not_found : STALE_PRICE_MESSAGE));
  });

  it.each([
    ['rate', (state: PracticeProducts) => saveSilver(state, 'owner', { ...state.silver[0]!, ratePaisePerGram: 12000 })],
    ['charges', (state: PracticeProducts) => saveSilver(state, 'owner', { ...state.silver[0]!, lines: [] })],
    ['weight', (state: PracticeProducts) => updatePiece(state, 'owner', { pieceId: kada(state).pieces[0]!.id, weightCentigrams: 2500 })],
  ])('for a calculator piece is out of date once the %s changes', (what, change) => {
    const start = sampleProducts();
    const piece = kada(start).pieces[0]!;
    const state = done(pricePiece(start, piece.id, 999900, 'manager'));
    const changed = done(change(state));
    const approval = decideRequest(changed, 'owner', { requestId: state.requests[0]!.id, decision: 'approve' });
    // A new weight sets the request aside.
    expect(approval).toEqual(refused(what === 'weight' ? MESSAGES.not_found : STALE_PRICE_MESSAGE));
  });

  it('a later rate or settings change alters no saved price', () => {
    const start = sampleProducts();
    const raised = done(saveSilver(start, 'owner', { ...start.silver[0]!, ratePaisePerGram: 20000 }));
    const taxed = done(saveSettings(raised, 'owner', { rounding: start.rounding, gst: { enabled: true, rateBasisPoints: 300 } }));
    expect(taxed.products).toEqual(start.products);
  });

  it('only the Owner changes the practice rate and settings', () => {
    const state = sampleProducts();
    for (const role of ['manager', 'catalog_editor'] as const) {
      expect(saveSilver(state, role, { ...state.silver[0]!, ratePaisePerGram: 20000 }).ok).toBe(false);
      expect(saveSettings(state, role, { rounding: state.rounding, gst: state.gst }).ok).toBe(false);
    }
  });

  it('a Manager sending the price in use takes the request back', () => {
    const { state, size } = asked();
    const back = priceSize(state, size.id, 50000, 'manager');
    expect(back).toMatchObject({ ok: true, status: 'withdrawn', state: { requests: [] } });
    expect(priceSize(sampleProducts(), size.id, 50000, 'manager')).toEqual(refused(MESSAGES.nothing_changed));
    expect(priceSize(sampleProducts(), size.id, 50000)).toEqual(refused(MESSAGES.nothing_changed));
  });

  it('a newer request replaces the one waiting', () => {
    const { state, size } = asked();
    const again = done(priceSize(state, size.id, 65000, 'manager'));
    expect(again.requests).toMatchObject([{ price: { finalPaise: 65000 } }]);
  });

  it.each(['sold', 'withdrawn'] as const)('approving for a %s piece does not bring it back', (to) => {
    const start = sampleProducts();
    const piece = kada(start).pieces[0]!;
    const state = done(pricePiece(start, piece.id, 999900, 'manager'));
    const gone = done(movePiece(state, 'catalog_editor', { pieceId: piece.id, to }));
    const approved = done(decideRequest(gone, 'owner', { requestId: state.requests[0]!.id, decision: 'approve' }));
    expect(kada(approved).pieces[0]).toMatchObject({ state: to, price: { finalPaise: 999900 } });
  });

  it('approving a piece-rate size price also prices the waiting pieces, and says how many', () => {
    const { state, id, sizeId } = made('piece', 'piece_rate');
    const added = done(addPieces(state, 'owner', { productId: id, sizeId, count: 3 }));
    const waiting = done(priceSize(added, sizeId, 70000, 'manager'));
    expect(practiceRequests(waiting)[0]).toMatchObject({ waitingPieces: 3, target: 'One size' });
    const approved = done(decideRequest(waiting, 'owner', { requestId: waiting.requests[0]!.id, decision: 'approve' }));
    expect(byId(approved, id).pieces.map((piece) => piece.state)).toEqual(['available', 'available', 'available']);
  });

  it('a size price leaves a piece with its own waiting request alone', () => {
    const { state, id, sizeId } = made('piece', 'piece_rate');
    const added = done(addPieces(state, 'owner', { productId: id, sizeId, count: 2 }));
    const own = byId(added, id).pieces[0]!.id;
    const asked = done(priceSize(done(pricePiece(added, own, 500000, 'manager')), sizeId, 90000, 'manager'));
    const sizeRequest = asked.requests.find((request) => request.targetId === sizeId)!;
    expect(practiceRequests(asked).find((request) => request.id === sizeRequest.id)).toMatchObject({ waitingPieces: 1 });
    const first = done(decideRequest(asked, 'owner', { requestId: sizeRequest.id, decision: 'approve' }));
    expect(byId(first, id).pieces.map((piece) => piece.state)).toEqual(['waiting_price', 'available']);
    const back = done(movePiece(done(movePiece(first, 'owner', { pieceId: own, to: 'withdrawn' })), 'owner', { pieceId: own, to: 'available' }));
    expect(byId(back, id).pieces[0]).toMatchObject({ state: 'waiting_price', price: null });
    const both = done(decideRequest(back, 'owner', { requestId: first.requests[0]!.id, decision: 'approve' }));
    expect(byId(both, id).pieces.map((piece) => piece.price?.finalPaise)).toEqual([500000, 90000]);
  });

  it('refuses a new weight while a price for the size waits, but not to the Owner', () => {
    const { state, id, sizeId } = made('count', 'calculator');
    const asked = done(priceSize(state, sizeId, 90000, 'manager'));
    const sizes = { productId: id, sizes: [{ sizeValueId: null, weightCentigrams: 1100 }] };
    for (const role of ['manager', 'catalog_editor'] as const) expect(saveSizes(asked, role, sizes)).toMatchObject({ ok: false, message: SIZE_PRICE_WAITING });
    expect(done(saveSizes(asked, 'owner', sizes)).requests).toEqual([]);
  });

  it('a put-back piece with no price takes its size price for piece rate, else waits', () => {
    const ring = made('piece', 'piece_rate');
    const one = done(addPieces(ring.state, 'owner', { productId: ring.id, sizeId: ring.sizeId, count: 1 }));
    const pieceId = byId(one, ring.id).pieces[0]!.id;
    const withdrawn = done(movePiece(one, 'owner', { pieceId, to: 'withdrawn' }));
    const unpriced = done(movePiece(withdrawn, 'manager', { pieceId, to: 'available' }));
    expect(byId(unpriced, ring.id).pieces[0]).toMatchObject({ state: 'waiting_price', price: null });
    const priced = done(priceSize(withdrawn, ring.sizeId, 70000));
    expect(byId(priced, ring.id).pieces[0]).toMatchObject({ state: 'withdrawn', price: null });
    const back = done(movePiece(priced, 'manager', { pieceId, to: 'waiting_price' }));
    expect(byId(back, ring.id).pieces[0]).toMatchObject({ state: 'available', price: { finalPaise: 70000 } });

    const start = sampleProducts();
    const waiting = kada(start).pieces[1]!;
    const gone = done(movePiece(start, 'owner', { pieceId: waiting.id, to: 'withdrawn' }));
    const again = done(movePiece(gone, 'owner', { pieceId: waiting.id, to: 'available' }));
    expect(kada(again).pieces[1]!.state).toBe('waiting_price');
  });

  it('a new weight clears a calculator piece price and it waits again', () => {
    const start = sampleProducts();
    const piece = kada(start).pieces[0]!;
    const changed = done(updatePiece(start, 'owner', { pieceId: piece.id, weightCentigrams: 2500 }));
    expect(kada(changed).pieces[0]).toMatchObject({ state: 'waiting_price', price: null, weightCentigrams: 2500 });
    expect(updatePiece(start, 'owner', { pieceId: piece.id, weightCentigrams: null }).ok).toBe(false);
    expect(updatePiece(start, 'owner', { pieceId: piece.id, weightCentigrams: 2410 })).toEqual(refused(MESSAGES.nothing_changed));
  });
});

describe('sizes, structure, codes and copies', () => {
  it('refuses to untick a size with pieces or stock', () => {
    const state = sampleProducts();
    const ring = toeRing(state);
    expect(saveSizes(state, 'owner', { productId: ring.id, sizes: [] })).toEqual(
      refused('Size 12 has pieces or stock, so it cannot be removed.'),
    );
    const { id } = kada(state);
    expect(saveSizes(state, 'owner', { productId: id, sizes: [] }).ok).toBe(false);
  });

  it('locks the way of tracking and pricing, and the size list, once there are pieces, stock or prices', () => {
    const state = sampleProducts();
    for (const product of [toeRing(state), kada(state)]) {
      const tracking = product.tracking === 'count' ? 'piece' : 'count';
      expect(saveProduct(state, 'owner', { ...product, id: product.id, tracking })).toEqual(refused(MESSAGES.structure_locked));
      expect(saveProduct(state, 'owner', { ...product, id: product.id, sizeListId: product.sizeListId ? null : state.sizeLists[0]!.id })).toEqual(
        refused(MESSAGES.sizes_in_use),
      );
    }
    const empty = made('count', 'calculator');
    const product = byId(empty.state, empty.id);
    const changed = done(saveProduct(empty.state, 'owner', { ...product, id: empty.id, tracking: 'piece' }));
    expect(byId(changed, empty.id).sizes[0]!.weightCentigrams).toBeNull();
  });

  it('never uses a piece code again', () => {
    const { state, id, sizeId } = made('piece', 'piece_rate');
    const two = done(addPieces(state, 'owner', { productId: id, sizeId, count: 2 }));
    expect(byId(two, id).pieces.map((piece) => piece.code)).toEqual(['PA-1-1', 'PA-1-2']);
    const renamed = done(saveProduct(two, 'owner', { ...byId(two, id), id, code: 'pa-2' }));
    // Another product takes the old code: its pieces must not repeat the first one's.
    const second = saveProduct(renamed, 'owner', draft(renamed, { tracking: 'piece' }));
    if (!second.ok) throw new Error(second.message);
    const sized = done(saveSizes(second.state, 'owner', { productId: second.id!, sizes: [{ sizeValueId: null }] }));
    const added = addPieces(sized, 'owner', { productId: second.id!, sizeId: byId(sized, second.id!).sizes[0]!.id, count: 1 });
    expect(added).toMatchObject({ ok: true, codes: ['PA-1-3'] });
  });

  it('copies details, sizes, weights and charges, but no prices, stock or pieces', () => {
    for (const name of ['Practice toe ring', 'Practice kada']) {
      const state = sampleProducts();
      const source = named(state, name);
      const copied = copyProduct(state, 'catalog_editor', { productId: source.id });
      if (!copied.ok) throw new Error(copied.message);
      const copy = byId(copied.state, copied.id!);
      expect(copy).toMatchObject({ name: `${name} (copy)`, state: 'draft', pieces: [], method: source.method });
      expect(copy.code).not.toBe(source.code);
      expect(copy.sizes.map((size) => [size.sizeValueId, size.weightCentigrams, size.quantity, size.price])).toEqual(
        source.sizes.map((size) => [size.sizeValueId, size.weightCentigrams, 0, null]),
      );
      expect(copied.state.requests).toEqual([]);
    }
  });

  it('allows nothing on an archived product except restore and copy, and drops waiting prices', () => {
    const start = sampleProducts();
    const ring = toeRing(start);
    const size = ring.sizes[0]!;
    const asked = done(priceSize(start, size.id, 60000, 'manager'));
    const state = done(archive(asked, 'manager', { productId: ring.id }));
    expect(state.requests).toEqual([]);
    for (const outcome of [
      saveProduct(state, 'owner', { ...toeRing(state), id: ring.id, name: 'x' }),
      saveSizes(state, 'owner', { productId: ring.id, sizes: [] }),
      setQuantity(state, 'owner', { sizeId: size.id, quantity: 1 }),
      priceSize(state, size.id, 100),
    ]) {
      expect(outcome).toEqual(refused(MESSAGES.archived));
    }
    expect(listed(state).map((product) => product.name)).not.toContain('Practice toe ring');
    expect(listed(state, { chip: 'archived' })).toMatchObject([{ stock: { low: false } }]);
    expect(archive(state, 'owner', { productId: ring.id })).toEqual(refused(MESSAGES.nothing_changed));
    expect(copyProduct(state, 'catalog_editor', { productId: ring.id }).ok).toBe(true);
    const restored = done(archive(state, 'owner', { productId: ring.id, restore: true }));
    expect(toeRing(restored).state).toBe('draft');
  });

  it('warns of low stock by the saved limit, overall and per product', () => {
    const state = sampleProducts();
    const ring = toeRing(state);
    const low = (from: PracticeProducts) => listed(from).find((product) => product.id === ring.id)!;
    expect(low(state).stock.low).toBe(true);
    expect(low(done(setLowStockLimit(state, 'manager', { limit: 0 }))).stock.low).toBe(false);
    const own = done(saveProduct(state, 'owner', { ...ring, id: ring.id, lowStockLimit: 5 }));
    expect(low(own).stock.low).toBe(true);
    expect(setLowStockLimit(state, 'owner', { limit: -1 }).ok).toBe(false);
    expect(listed(state, { chip: 'low_stock', q: 'toe' })).toHaveLength(1);
    // By piece, only once it has had a piece.
    const empty = made('piece', 'piece_rate');
    expect(listed(empty.state).find((product) => product.id === empty.id)!.stock.low).toBe(false);
  });

  it('saves size lists: used values are retired, not deleted, and cannot be newly ticked', () => {
    const state = sampleProducts();
    const list = state.sizeLists[0]!;
    const without = done(saveList(state, 'owner', { kind: 'size_list', list: { id: list.id, name: list.name, values: [] } }));
    expect(without.sizeLists[0]!.values).toMatchObject([
      { label: '12', retired: true },
      { label: '14', retired: true },
    ]);
    const empty = saveProduct(without, 'owner', draft(without, { sizeListId: list.id }));
    if (!empty.ok) throw new Error(empty.message);
    const ticked = saveSizes(empty.state, 'owner', { productId: empty.id!, sizes: [{ sizeValueId: list.values[0]!.id }] });
    expect(ticked).toEqual(refused(MESSAGES.invalid_sizes));
    expect(saveList(state, 'owner', { kind: 'size_list', list: { name: list.name.toUpperCase(), values: [] } })).toEqual(
      refused(MESSAGES.duplicate_name),
    );
  });

  it('checks details as the real screen does', () => {
    const state = sampleProducts();
    const save = (changes: Partial<ProductDraft>) => saveProduct(state, 'owner', draft(state, changes));
    expect(save({ name: ' ' })).toEqual(refused(MESSAGES.invalid_name));
    expect(save({ code: 'a b' })).toEqual(refused(MESSAGES.invalid_code));
    expect(save({ code: toeRing(state).code.toLowerCase() })).toEqual(refused(MESSAGES.duplicate_code));
    expect(save({ purity: null })).toEqual(refused(MESSAGES.invalid_purity));
    expect(save({ method: 'calculator' })).toEqual(refused(MESSAGES.invalid_silver_category));
    expect(save({ categoryId: state.silver[0]!.id.replace(/.$/, '0') })).toEqual(refused(MESSAGES.invalid_category));
    expect(suggestCode(state, state.categories[0]!.id)).toBe('PTR-2');
  });
});

describe('copying a real product into practice', () => {
  /** A real product as the server would send it, with ids practice has not got. */
  function real() {
    const source = sampleProducts();
    const id = (n: number) => `99999999-9999-4999-8999-${String(n).padStart(12, '0')}`;
    const original = view(source, kada(source).id);
    const product = {
      ...original,
      id: id(1),
      name: 'Real kada',
      code: kada(source).code,
      categoryId: id(2),
      silverCategoryId: id(3),
      state: 'published' as const,
    };
    const choices = {
      ...practiceChoices(source),
      categories: [{ id: id(2), name: 'Kadas', active: true }],
      silver: [{ ...practiceChoices(source).silver[0]!, id: id(3), name: 'Hand-made', ratePaisePerGram: 11111 }],
    };
    return { product, choices };
  }

  it('adds a separate copy with its sizes, pieces and saved prices', () => {
    const state = sampleProducts();
    const { product, choices } = real();
    const copied = copyRealProduct(state, 'catalog_editor', product, choices);
    if (!copied.ok) throw new Error(copied.message);
    const copy = byId(copied.state, copied.id!);
    // Real photos are never copied, and a published product needs one, so it comes in as a draft.
    expect(copy).toMatchObject({ name: 'Real kada', state: 'draft', photos: [] });
    expect(copy.id).not.toBe(product.id);
    expect(copy.code).not.toBe(kada(state).code);
    expect(copy.pieces.map((piece) => piece.price?.finalPaise)).toEqual(product.pieces.map((piece) => piece.price?.finalPaise));
    const taken = new Set(kada(state).pieces.map((piece) => piece.code));
    expect(copy.pieces.some((piece) => taken.has(piece.code))).toBe(false);
    expect(copied.state.silver.at(-1)).toMatchObject({ name: 'Hand-made', ratePaisePerGram: 11111 });
    const storage = memory();
    saveProducts(storage, copied.state);
    expect(loadProducts(storage).warning).toBeNull();
    expect(movePiece(copied.state, 'catalog_editor', { pieceId: copy.pieces[0]!.id, to: 'sold' }).ok).toBe(true);
  });

  it('keeps a hidden shop category hidden', () => {
    const { product, choices } = real();
    const hidden = { ...choices, categories: [{ ...choices.categories[0]!, active: false }] };
    const copied = done(copyRealProduct(sampleProducts(), 'owner', product, hidden));
    expect(copied.categories.at(-1)).toMatchObject({ name: 'Kadas', active: false });
  });

  it('refuses what practice could not keep', () => {
    const { product, choices } = real();
    const missing = copyRealProduct(sampleProducts(), 'owner', product, { ...choices, silver: [] });
    expect(missing.ok).toBe(false);
    const long = copyRealProduct(sampleProducts(), 'owner', { ...product, name: 'x'.repeat(81) }, choices);
    expect(long.ok).toBe(false);
  });
});

describe('the practice silver rate and settings say what is wrong, as the real ones do', () => {
  const state = sampleProducts();
  const silver = state.silver[0]!;

  it.each([
    ['name', { name: '  ' }, MESSAGES.invalid_name],
    ['rate', { ratePaisePerGram: 0 }, MESSAGES.invalid_rate],
    ['purity', { purity: 'x' as never }, MESSAGES.invalid_purity],
    ['finish', { finish: 'x' as never }, MESSAGES.invalid_finish],
    ['status', { active: 'x' as never }, MESSAGES.invalid_status],
    [
      'charge',
      { lines: [{ id: 'a', name: '', basis: 'fixed' as const, value: 1, customerVisible: true }] },
      'Charge 1: enter a name of up to 60 characters.',
    ],
  ])('names the %s', (_field, changes, message) => {
    expect(saveSilver(state, 'owner', { ...silver, ...changes })).toEqual(refused(message));
  });

  it('answers nothing_changed for what is already saved', () => {
    expect(saveSilver(state, 'owner', { ...silver })).toEqual(refused(MESSAGES.nothing_changed));
    expect(saveSettings(state, 'owner', { rounding: state.rounding, gst: state.gst })).toEqual(refused(MESSAGES.nothing_changed));
  });

  it('says which GST box is wrong', () => {
    const save = (gst: unknown) => saveSettings(state, 'owner', { rounding: state.rounding, gst: gst as never });
    expect(save({ enabled: 'yes', rateBasisPoints: 300 })).toEqual(refused(MESSAGES.invalid_gst));
    expect(save({ enabled: true, rateBasisPoints: -1 })).toEqual(refused(MESSAGES.invalid_gst_rate));
  });
});
