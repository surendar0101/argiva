/**
 * Practice for the Prices screens and offers: publishing out-of-date prices, changing many, deciding
 * several requests at once, and offers, by the same rules and with the same words as the real service.
 */
import type { AdminRole, Offer } from '@argiva/domain';
import { indiaDate } from '@argiva/domain';
import { describe, expect, it } from 'vitest';
import { formatRupees } from '../../../../lib/rupees';
import {
  MESSAGES,
  notLowerMessage,
  NO_LONGER_FOR_SALE,
  OWN_REQUEST_WAITING,
  PRICE_CHANGED_MESSAGE,
  STALE_OFFER_MESSAGE,
  STALE_PRICE_MESSAGE,
} from '../../../../lib/refusal-messages';
import { clearPractice } from '../clear-practice';
import {
  archive,
  decideRequest,
  decideRequests,
  loadProducts,
  movePiece,
  PRODUCTS_KEY,
  pieceRateRows,
  practiceOffers,
  practiceRequests,
  publishPrices,
  reviewRows,
  sampleProducts,
  saveOffer,
  savePrice,
  saveProducts,
  saveWhatsapp,
  saveSilver,
  type Outcome,
  type PracticeProducts,
} from './practice-products';
import { readStored } from './stored';
import { toQuery } from '../../../../modules/products/list/query';
import { readView } from '../../../../modules/products/list/read-view';
import { practiceList } from './practice-list';

/** The practice list's rows, by name, as the list screen asks for them. */
const listed = (state: PracticeProducts, params: Record<string, string> = {}) =>
  practiceList(state, toQuery(readView(params, 'name', true)), 'owner').rows;

const refused = (message: string) => ({ ok: false, message });
const done = (outcome: Outcome): PracticeProducts => {
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.state;
};
const named = (state: PracticeProducts, name: string) => state.products.find((product) => product.name === name)!;
const ring = (state: PracticeProducts) => named(state, 'Practice toe ring');
const kada = (state: PracticeProducts) => named(state, 'Practice kada');
const TODAY = indiaDate(new Date());

const ringSize = (state: PracticeProducts, at = 0) => ring(state).sizes[at]!;
const kadaPiece = (state: PracticeProducts) => kada(state).pieces[0]!;
const size = (id: string) => ({ type: 'size' as const, id });
const piece = (id: string) => ({ type: 'piece' as const, id });
const priceSize = (state: PracticeProducts, id: string, typedPricePaise: number, role: AdminRole = 'owner') =>
  savePrice(state, role, { target: size(id), typedPricePaise });
const priceOf = (state: PracticeProducts, id: string) =>
  [...state.products.flatMap((product) => product.sizes), ...state.products.flatMap((product) => product.pieces)].find((one) => one.id === id)!;

/** The silver rate goes up, so the kada's saved price is out of date. */
const risen = (state = sampleProducts(), rate = 12000) => done(saveSilver(state, 'owner', { ...state.silver[0]!, ratePaisePerGram: rate }));

describe('which prices are out of date', () => {
  it('lists nothing at first, and after a rate change the saved prices that no longer match', () => {
    expect(reviewRows(sampleProducts())).toEqual([]);
    const rows = reviewRows(risen());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      target: piece(kadaPiece(risen()).id),
      productName: 'Practice kada',
      productCode: 'PK-1',
      label: 'Piece PK-1-1',
      handSet: false,
      selected: true,
      waitingRequest: false,
    });
    expect(rows[0]!.calculated.ok && rows[0]!.calculated.finalPaise).toBeGreaterThan(rows[0]!.now.finalPaise);
  });

  it('lists a hand-set price unticked, with the price it keeps and the calculated one', () => {
    const start = sampleProducts();
    const typed = done(savePrice(start, 'owner', { target: piece(kadaPiece(start).id), typedPricePaise: 500000 }));
    expect(reviewRows(typed)).toEqual([]);
    const [row] = reviewRows(risen(typed));
    expect(row).toMatchObject({ handSet: true, selected: false });
    expect(row!.kept?.ok && row!.kept.finalPaise).toBe(500000);
    expect(row!.calculated.ok).toBe(true);
  });

  it('shows a request already waiting, and leaves out archived products and pieces no longer for sale', () => {
    const state = risen();
    const asked = done(savePrice(state, 'manager', { target: piece(kadaPiece(state).id), typedPricePaise: 400000 }));
    expect(reviewRows(asked)[0]!.waitingRequest).toBe(true);
    const sold = done(movePiece(state, 'owner', { pieceId: kadaPiece(state).id, to: 'sold' }));
    expect(reviewRows(sold)).toEqual([]);
    const gone = done(archive(state, 'owner', { productId: kada(state).id, restore: false }));
    expect(reviewRows(gone)).toEqual([]);
  });

  it('starts a row with a request waiting unticked, and says so on the piece-rate rows too', () => {
    const state = risen();
    const asked = done(savePrice(state, 'manager', { target: piece(kadaPiece(state).id), typedPricePaise: 400000 }));
    expect(reviewRows(asked)[0]).toMatchObject({ waitingRequest: true, selected: false });
    const withRing = done(priceSize(asked, ringSize(asked).id, 60000, 'manager'));
    expect(pieceRateRows(withRing).map((row) => row.waitingRequest)).toEqual([true, false]);
  });

  it('refuses the same price asked twice by a Manager, keeping the first request', () => {
    const state = sampleProducts();
    const first = done(priceSize(state, ringSize(state).id, 60000, 'manager'));
    const [request] = first.requests;
    expect(priceSize(first, ringSize(state).id, 60000, 'manager')).toEqual(refused(OWN_REQUEST_WAITING));
    const rows = pieceRateRows(first).filter((row) => row.target.id === ringSize(state).id);
    const again = done(
      publishPrices(first, 'manager', rows.map((row) => ({ target: row.target, expectedVersion: row.expectedVersion, expectedFinalPaise: 60000, typedPricePaise: 60000 }))),
    );
    expect(again.requests).toEqual([request]);
    expect(done(priceSize(first, ringSize(state).id, 65000, 'manager')).requests).toHaveLength(1);
  });

  it('lists the piece-rate prices to change together, sizes and pieces, never calculator ones', () => {
    const rows = pieceRateRows(sampleProducts());
    expect(rows.map((row) => [row.productName, row.label, row.now.finalPaise])).toEqual([
      ['Practice toe ring', 'Size 12', 50000],
      ['Practice toe ring', 'Size 14', 50000],
    ]);
  });
});

describe('publishing prices', () => {
  const publishRow = (row: ReturnType<typeof reviewRows>[number], extra: { typedPricePaise?: number; expectedFinalPaise?: number } = {}) => ({
    target: row.target,
    expectedVersion: row.expectedVersion,
    expectedFinalPaise: row.calculated.ok ? row.calculated.finalPaise : 0,
    ...extra,
  });

  it('applies the Owner’s at once', () => {
    const state = risen();
    const [row] = reviewRows(state);
    const outcome = publishPrices(state, 'owner', [publishRow(row!)]);
    expect(outcome).toMatchObject({ ok: true, publish: { mode: 'applied', done: 1, skipped: [] } });
    const next = done(outcome);
    expect(priceOf(next, row!.target.id).price!.finalPaise).toBe(row!.calculated.ok && row!.calculated.finalPaise);
    expect(reviewRows(next)).toEqual([]);
  });

  it('sends a Manager’s to the Owner and changes nothing until then', () => {
    const state = risen();
    const [row] = reviewRows(state);
    const outcome = publishPrices(state, 'manager', [publishRow(row!)]);
    expect(outcome).toMatchObject({ ok: true, publish: { mode: 'requested', done: 1, skipped: [] } });
    const next = done(outcome);
    expect(priceOf(next, row!.target.id).price).toEqual(row!.now);
    expect(next.requests).toHaveLength(1);
    const approved = done(decideRequest(next, 'owner', { requestId: next.requests[0]!.id, decision: 'approve' }));
    expect(priceOf(approved, row!.target.id).price!.finalPaise).toBe(row!.calculated.ok && row!.calculated.finalPaise);
  });

  it('refuses a Catalog Editor, an empty list, too many and the same price twice', () => {
    const state = risen();
    const [row] = reviewRows(state);
    expect(publishPrices(state, 'catalog_editor', [publishRow(row!)])).toEqual(refused(MESSAGES.forbidden));
    expect(publishPrices(state, 'owner', [])).toEqual(refused(MESSAGES.invalid_details));
    expect(publishPrices(state, 'owner', Array.from({ length: 201 }, () => publishRow(row!)))).toEqual(refused(MESSAGES.invalid_details));
    expect(publishPrices(state, 'owner', [publishRow(row!), publishRow(row!)])).toEqual(refused(MESSAGES.invalid_details));
  });

  it('skips a price that changed meanwhile and names it, and carries on with the rest', () => {
    const state = risen();
    const [row] = reviewRows(state);
    const ringRow = { target: size(ringSize(state).id), expectedVersion: ringSize(state).priceVersion, expectedFinalPaise: 60000, typedPricePaise: 60000 };
    // The kada piece is priced by someone else while the page is open.
    const moved = done(savePrice(state, 'owner', { target: row!.target, typedPricePaise: 450000 }));
    const outcome = publishPrices(moved, 'owner', [publishRow(row!), ringRow]);
    expect(outcome).toMatchObject({
      ok: true,
      publish: { mode: 'applied', done: 1, skipped: [{ target: { type: 'piece', id: kadaPiece(state).id }, name: 'Practice kada, Piece PK-1-1', message: PRICE_CHANGED_MESSAGE }] },
    });
    const next = done(outcome);
    expect(priceOf(next, row!.target.id).price!.finalPaise).toBe(450000);
    expect(priceOf(next, ringSize(state).id).price!.finalPaise).toBe(60000);
  });

  it('skips a price whose final price is not the one that was shown', () => {
    const state = risen();
    const [row] = reviewRows(state);
    const outcome = publishPrices(state, 'owner', [{ ...publishRow(row!), expectedFinalPaise: 1 }]);
    expect(outcome).toMatchObject({ ok: true, publish: { done: 0, skipped: [{ message: PRICE_CHANGED_MESSAGE }] } });
    expect(done(outcome)).toEqual({ ...state, revision: state.revision + 1 });
  });

  it('skips a piece that was sold, a price that is the same, a bad typed price and an item that is gone', () => {
    const state = risen();
    const [row] = reviewRows(state);
    const sold = done(movePiece(state, 'owner', { pieceId: row!.target.id, to: 'sold' }));
    const first = ringSize(state);
    const unchanged = { target: size(first.id), expectedVersion: first.priceVersion, expectedFinalPaise: 50000, typedPricePaise: 50000 };
    const second = ringSize(state, 1);
    const bad = { target: size(second.id), expectedVersion: second.priceVersion, expectedFinalPaise: 1, typedPricePaise: 0 };
    const missing = { target: size('99999999-9999-4999-8999-999999999999'), expectedVersion: 1, expectedFinalPaise: 1 };
    const outcome = publishPrices(sold, 'owner', [publishRow(row!), unchanged, bad, missing]);
    expect(outcome).toMatchObject({
      ok: true,
      publish: {
        done: 0,
        skipped: [
          { name: 'Practice kada, Piece PK-1-1', message: NO_LONGER_FOR_SALE },
          { name: 'Practice toe ring, Size 12', message: MESSAGES.nothing_changed },
          { name: 'Practice toe ring, Size 14', message: MESSAGES.invalid_price },
          { name: 'An item that no longer exists', message: MESSAGES.not_found },
        ],
      },
    });
  });

  it('keeps a typed price when asked, and replaces it with the calculated one when not', () => {
    const start = sampleProducts();
    const typed = done(savePrice(start, 'owner', { target: piece(kadaPiece(start).id), typedPricePaise: 500000 }));
    const state = risen(typed);
    const [row] = reviewRows(state);
    // What the person sees as the new price when they keep theirs is the kept price.
    const kept = row!.kept!.ok ? row!.kept!.finalPaise : 0;
    const keep = done(publishPrices(state, 'owner', [publishRow(row!, { typedPricePaise: row!.now.beforeGstPaise, expectedFinalPaise: kept })]));
    expect(priceOf(keep, row!.target.id).price).toMatchObject({ finalPaise: 500000, handSet: true });
    const replace = done(publishPrices(state, 'owner', [publishRow(row!)]));
    expect(priceOf(replace, row!.target.id).price).toMatchObject({ handSet: false });
  });

  it('changes many piece-rate prices together, a Manager’s waiting for the Owner', () => {
    const state = sampleProducts();
    const rows = pieceRateRows(state).map((row, at) => ({
      target: row.target,
      expectedVersion: row.expectedVersion,
      expectedFinalPaise: 55000 + at * 5000,
      typedPricePaise: 55000 + at * 5000,
    }));
    const asked = done(publishPrices(state, 'manager', rows));
    expect(asked.requests).toHaveLength(2);
    expect(priceOf(asked, ringSize(state).id).price!.finalPaise).toBe(50000);
    const applied = done(publishPrices(state, 'owner', rows));
    expect([priceOf(applied, ringSize(state).id), priceOf(applied, ringSize(state, 1).id)].map((one) => one.price!.finalPaise)).toEqual([55000, 60000]);
  });
});

describe('deciding several requests at once', () => {
  /** A Manager asks for a ring price and a kada price. */
  function asked() {
    const start = sampleProducts();
    const first = done(priceSize(start, ringSize(start).id, 60000, 'manager'));
    const both = done(savePrice(first, 'manager', { target: piece(kadaPiece(start).id), typedPricePaise: 450000 }));
    return { state: both, ids: both.requests.map((one) => one.id) };
  }

  it('approves them all and says how many', () => {
    const { state, ids } = asked();
    const outcome = decideRequests(state, 'owner', { requestIds: ids, decision: 'approve' });
    expect(outcome).toMatchObject({ ok: true, batch: { done: 2, skipped: [] } });
    const next = done(outcome);
    expect(next.requests).toEqual([]);
    expect(priceOf(next, ringSize(state).id).price!.finalPaise).toBe(60000);
  });

  it('rejects them all', () => {
    const { state, ids } = asked();
    const next = done(decideRequests(state, 'owner', { requestIds: ids, decision: 'reject' }));
    expect(next.requests).toEqual([]);
    expect(priceOf(next, ringSize(state).id).price!.finalPaise).toBe(50000);
  });

  it('skips one that is out of date, names it, and decides the rest', () => {
    const { state, ids } = asked();
    // The rate changes: the kada's price was worked out from it, the ring's was not.
    const moved = done(saveSilver(state, 'owner', { ...state.silver[0]!, ratePaisePerGram: 12000 }));
    const outcome = decideRequests(moved, 'owner', { requestIds: ids, decision: 'approve' });
    expect(outcome).toMatchObject({
      ok: true,
      batch: { done: 1, skipped: [{ name: 'Practice kada, Piece PK-1-1', message: STALE_PRICE_MESSAGE }] },
    });
    expect(done(outcome).requests).toHaveLength(1);
  });

  it('names a request that is gone, and refuses a Manager, a Catalog Editor, nothing and too many', () => {
    const { state, ids } = asked();
    const outcome = decideRequests(state, 'owner', { requestIds: ['99999999-9999-4999-8999-999999999999', ids[0]!], decision: 'approve' });
    expect(outcome).toMatchObject({
      batch: { done: 1, skipped: [{ name: 'A request that no longer exists', message: MESSAGES.not_found }] },
    });
    for (const role of ['manager', 'catalog_editor'] as const) {
      expect(decideRequests(state, role, { requestIds: ids, decision: 'approve' })).toEqual(refused(MESSAGES.forbidden));
    }
    expect(decideRequests(state, 'owner', { requestIds: [], decision: 'approve' })).toEqual(refused(MESSAGES.invalid_details));
    expect(decideRequests(state, 'owner', { requestIds: Array.from({ length: 201 }, () => ids[0]!), decision: 'approve' })).toEqual(refused(MESSAGES.invalid_details));
    expect(decideRequests(state, 'owner', { requestIds: ids, decision: 'maybe' as never })).toEqual(refused(MESSAGES.invalid_decision));
  });
});

const offer = (values: Partial<Offer> = {}): Offer => ({ priceBeforeGstPaise: 40000, startsOn: null, endsOn: null, ...values });
const putOffer = (state: PracticeProducts, role: AdminRole, target: { type: 'product' | 'size' | 'piece'; id: string }, wanted: Offer | null, expectedVersion = 0, now?: Date) =>
  saveOffer(state, role, { target, expectedVersion, offer: wanted }, now);

describe('offers', () => {
  const onRing = (state: PracticeProducts) => ({ type: 'size' as const, id: ringSize(state).id });

  it('applies the Owner’s at once and shows it, with what customers would pay', () => {
    const state = sampleProducts();
    const outcome = putOffer(state, 'owner', onRing(state), offer());
    expect(outcome).toMatchObject({ ok: true, status: 'applied' });
    const next = done(outcome);
    const shown = practiceOffers(next, ring(next).id);
    expect(shown.sizes[ringSize(next).id]).toEqual({ version: 1, offer: offer() });
    expect(shown.sizes[ringSize(next, 1).id]).toEqual({ version: 0, offer: null });
    expect(shown.product).toEqual({ version: 0, offer: null });
    expect(listed(next, { chip: 'on_offer' }).map((one) => one.name)).toEqual(['Practice toe ring']);
  });

  it('puts a percentage off a whole product, and a price on a piece', () => {
    const state = sampleProducts();
    const whole = done(putOffer(state, 'owner', { type: 'product', id: ring(state).id }, { percentBasisPoints: 1000, startsOn: null, endsOn: null }));
    expect(practiceOffers(whole, ring(whole).id).product.offer).toMatchObject({ percentBasisPoints: 1000 });
    const one = done(putOffer(state, 'owner', piece(kadaPiece(state).id), offer({ priceBeforeGstPaise: 300000 })));
    expect(practiceOffers(one, kada(one).id).pieces[kadaPiece(one).id]!.version).toBe(1);
  });

  it('sends a Manager’s to the Owner, who approves it', () => {
    const state = sampleProducts();
    const outcome = putOffer(state, 'manager', onRing(state), offer());
    expect(outcome).toMatchObject({ ok: true, status: 'requested' });
    const next = done(outcome);
    expect(practiceOffers(next, ring(next).id).sizes[ringSize(next).id]!.offer).toBeNull();
    expect(practiceOffers(next, ring(next).id).waiting[ringSize(next).id]).toMatchObject({ offer: offer(), requestedBy: { name: 'Practice Manager' } });
    expect(practiceRequests(next)).toMatchObject([
      { targetType: 'size_offer', name: 'Practice toe ring', target: 'Size 12', after: offer(), removes: false, stale: false, normal: { finalPaise: 50000 } },
    ]);
    const approved = done(decideRequest(next, 'owner', { requestId: practiceRequests(next)[0]!.id, decision: 'approve' }));
    expect(practiceOffers(approved, ring(approved).id).sizes[ringSize(approved).id]).toEqual({ version: 1, offer: offer() });
    expect(practiceRequests(approved)).toEqual([]);
  });

  it('rejecting leaves things as they were', () => {
    const next = done(putOffer(sampleProducts(), 'manager', onRing(sampleProducts()), offer()));
    const rejected = done(decideRequest(next, 'owner', { requestId: practiceRequests(next)[0]!.id, decision: 'reject' }));
    expect(rejected.offers).toEqual([]);
    expect(rejected.offerRequests).toEqual([]);
  });

  it('refuses the same offer asked twice by a Manager, and archiving sets aside every waiting offer request', () => {
    const state = sampleProducts();
    const first = done(putOffer(state, 'manager', onRing(state), offer()));
    expect(putOffer(first, 'manager', onRing(state), offer())).toEqual(refused(OWN_REQUEST_WAITING));
    const whole = done(putOffer(first, 'manager', { type: 'product', id: ring(state).id }, { percentBasisPoints: 1000, startsOn: null, endsOn: null }));
    expect(whole.offerRequests).toHaveLength(2);
    const archived = done(archive(whole, 'owner', { productId: ring(state).id, restore: false }));
    expect(archived.offerRequests).toEqual([]);
  });

  it('refuses a Catalog Editor', () => {
    const state = sampleProducts();
    expect(putOffer(state, 'catalog_editor', onRing(state), offer())).toEqual(refused(MESSAGES.forbidden));
  });

  it('a newer request replaces the one waiting, and the Owner’s offer replaces any waiting', () => {
    const state = sampleProducts();
    const first = done(putOffer(state, 'manager', onRing(state), offer()));
    const again = done(putOffer(first, 'manager', onRing(state), offer({ priceBeforeGstPaise: 35000 })));
    expect(practiceRequests(again)).toMatchObject([{ after: { priceBeforeGstPaise: 35000 } }]);
    const owned = done(putOffer(again, 'owner', onRing(state), offer({ priceBeforeGstPaise: 30000 })));
    expect(practiceRequests(owned)).toEqual([]);
  });

  it('says nothing changed for the same offer; a Manager sending what is in use takes their request back', () => {
    const state = done(putOffer(sampleProducts(), 'owner', onRing(sampleProducts()), offer()));
    expect(putOffer(state, 'owner', onRing(state), offer(), 1)).toEqual(refused(MESSAGES.nothing_changed));
    expect(putOffer(state, 'owner', onRing(state), null, 1).ok).toBe(true);
    expect(putOffer(sampleProducts(), 'owner', onRing(state), null)).toEqual(refused(MESSAGES.nothing_changed));
    const asked = done(putOffer(state, 'manager', onRing(state), offer({ priceBeforeGstPaise: 35000 }), 1));
    expect(putOffer(asked, 'manager', onRing(state), offer(), 1)).toMatchObject({ ok: true, status: 'withdrawn', state: { offerRequests: [] } });
  });

  it('refuses an offer made against a version that has moved on', () => {
    const state = done(putOffer(sampleProducts(), 'owner', { type: 'size', id: ringSize(sampleProducts()).id }, offer()));
    expect(putOffer(state, 'owner', onRing(state), offer({ priceBeforeGstPaise: 30000 }), 0)).toEqual(refused(MESSAGES.stale));
  });

  it('removes an offer, and the version keeps counting up', () => {
    const state = done(putOffer(sampleProducts(), 'owner', onRing(sampleProducts()), offer()));
    const removed = done(putOffer(state, 'owner', onRing(state), null, 1));
    expect(practiceOffers(removed, ring(removed).id).sizes[ringSize(removed).id]).toEqual({ version: 2, offer: null });
    expect(listed(removed, { chip: 'on_offer' })).toEqual([]);
  });

  it('is held to the real rules: lower than the price, a price to compare with, right kind of value', () => {
    const state = sampleProducts();
    expect(putOffer(state, 'owner', onRing(state), offer({ priceBeforeGstPaise: 50000 }))).toEqual(refused(notLowerMessage(formatRupees(50000))));
    expect(putOffer(state, 'owner', onRing(state), offer({ priceBeforeGstPaise: 60000 }))).toEqual(refused(notLowerMessage(formatRupees(50000))));
    const unpriced = kada(state).pieces[1]!;
    expect(putOffer(state, 'owner', piece(unpriced.id), offer())).toEqual(refused(MESSAGES.offer_no_price));
    expect(putOffer(state, 'owner', onRing(state), { percentBasisPoints: 1000, startsOn: null, endsOn: null })).toEqual(refused(MESSAGES.invalid_offer_value));
    expect(putOffer(state, 'owner', { type: 'product', id: ring(state).id }, offer())).toEqual(refused(MESSAGES.invalid_offer_value));
    expect(putOffer(state, 'owner', onRing(state), offer({ priceBeforeGstPaise: 0 }))).toEqual(refused(MESSAGES.invalid_offer_value));
    expect(putOffer(state, 'owner', onRing(state), { ...offer(), percentBasisPoints: undefined, startsOn: '2026-02-30' })).toEqual(refused(MESSAGES.invalid_offer_dates));
    expect(putOffer(state, 'owner', onRing(state), offer({ startsOn: '2099-02-01', endsOn: '2099-01-01' }))).toEqual(refused(MESSAGES.offer_dates_order));
    expect(putOffer(state, 'owner', onRing(state), offer({ endsOn: '2020-01-01' }))).toEqual(refused(MESSAGES.offer_ended));
    expect(putOffer(state, 'owner', { type: 'size', id: '99999999-9999-4999-8999-999999999999' }, offer())).toEqual(refused(MESSAGES.not_found));
  });

  it('a whole product needs a price on some size or piece', () => {
    const state = sampleProducts();
    const bare = { ...state, products: state.products.map((one) => (one.id === ring(state).id ? { ...one, sizes: one.sizes.map((s) => ({ ...s, price: null })) } : one)) };
    expect(putOffer(bare, 'owner', { type: 'product', id: ring(state).id }, { percentBasisPoints: 1000, startsOn: null, endsOn: null })).toEqual(refused(MESSAGES.offer_no_price));
  });

  it('works in India time: it is already the next day there late in the evening, UTC', () => {
    const state = sampleProducts();
    // 19:00 UTC on 14 December is 00:30 on 15 December in India.
    const lateEvening = new Date('2026-12-14T19:00:00Z');
    expect(putOffer(state, 'owner', onRing(state), offer({ endsOn: '2026-12-14' }), 0, lateEvening)).toEqual(refused(MESSAGES.offer_ended));
    expect(putOffer(state, 'owner', onRing(state), offer({ endsOn: '2026-12-15' }), 0, lateEvening).ok).toBe(true);
    expect(practiceOffers(state, ring(state).id).today).toBe(TODAY);
    expect(practiceOffers(state, ring(state).id, lateEvening).today).toBe('2026-12-15');
  });

  it('refuses an offer on an archived product, and on a sold or withdrawn piece', () => {
    const state = sampleProducts();
    const archived = done(archive(state, 'owner', { productId: ring(state).id, restore: false }));
    expect(putOffer(archived, 'owner', onRing(state), offer())).toEqual(refused(MESSAGES.archived));
    const sold = done(movePiece(state, 'owner', { pieceId: kadaPiece(state).id, to: 'sold' }));
    expect(putOffer(sold, 'owner', piece(kadaPiece(state).id), offer({ priceBeforeGstPaise: 300000 }))).toEqual(refused(MESSAGES.offer_closed));
  });

  it('cannot be approved once it is no longer below the price, and says so', () => {
    const state = sampleProducts();
    const asked = done(putOffer(state, 'manager', onRing(state), offer({ priceBeforeGstPaise: 45000 })));
    // The Owner lowers the price to ₹400 meanwhile.
    const lowered = done(priceSize(asked, ringSize(state).id, 40000));
    expect(practiceRequests(lowered)[0]).toMatchObject({ stale: true });
    expect(decideRequest(lowered, 'owner', { requestId: lowered.offerRequests[0]!.id, decision: 'approve' })).toEqual(
      refused(notLowerMessage(formatRupees(40000))),
    );
  });

  it('cannot be approved when the item has had a newer offer, and says the offer was changed', () => {
    const state = sampleProducts();
    const asked = done(putOffer(state, 'manager', onRing(state), offer()));
    // The saved record moves on without the request being set aside (as a damaged copy on a device could).
    const moved = { ...asked, offers: [{ type: 'size' as const, targetId: ringSize(state).id, version: 3, offer: null }] };
    expect(decideRequest(moved, 'owner', { requestId: asked.offerRequests[0]!.id, decision: 'approve' })).toEqual(refused(STALE_OFFER_MESSAGE));
  });

  it('is decided together with prices, an offer named with "(offer)" when skipped', () => {
    const state = sampleProducts();
    const asked = done(putOffer(state, 'manager', onRing(state), offer({ priceBeforeGstPaise: 45000 })));
    const priced = done(savePrice(asked, 'manager', { target: size(ringSize(state, 1).id), typedPricePaise: 70000 }));
    const lowered = done(priceSize(priced, ringSize(state).id, 40000));
    const ids = [...lowered.requests, ...lowered.offerRequests].map((one) => one.id);
    const outcome = decideRequests(lowered, 'owner', { requestIds: ids, decision: 'approve' });
    expect(outcome).toMatchObject({
      batch: { done: 1, skipped: [{ name: 'Practice toe ring, Size 12 (offer)', message: notLowerMessage(formatRupees(40000)) }] },
    });
  });

  it('is listed oldest first with price requests', () => {
    const state = sampleProducts();
    const first = done(priceSize(state, ringSize(state, 1).id, 70000, 'manager'));
    const both = done(putOffer(first, 'manager', onRing(state), offer()));
    expect(practiceRequests(both).map((one) => one.targetType)).toEqual(['size_price', 'size_offer']);
  });
});

describe('offers kept on the device', () => {
  const kept = (state: PracticeProducts) => JSON.parse(JSON.stringify(state)) as Record<string, unknown>;

  it('reads practice saved before offers existed as having no offers', () => {
    const old = kept(sampleProducts());
    delete old.offers;
    delete old.offerRequests;
    const read = readStored(old);
    expect(read).toEqual(sampleProducts());
    expect(read!.offers).toEqual([]);
    const storage = { getItem: () => JSON.stringify(old), setItem: () => {}, removeItem: () => {} };
    expect(loadProducts(storage)).toEqual({ state: sampleProducts(), warning: null });
  });

  it('reads practice saved before Ask on WhatsApp existed as off with no number, and damaged values the same', () => {
    const old = kept(sampleProducts());
    delete old.whatsapp;
    expect(readStored(old)).toEqual(sampleProducts());
    expect(readStored(old)!.whatsapp).toEqual({ enabled: false, number: '' });
    for (const whatsapp of ['broken', { enabled: 'yes' }, { enabled: true, number: 5 }]) {
      expect(readStored({ ...old, whatsapp })!.whatsapp).toEqual({ enabled: false, number: '' });
    }
  });

  it('keeps the practice WhatsApp setting through a save and a load, and refuses like the real one', () => {
    const start = sampleProducts();
    expect(saveWhatsapp(start, 'owner', { enabled: true, number: '' })).toEqual({ ok: false, message: MESSAGES.whatsapp_number_required });
    expect(saveWhatsapp(start, 'owner', { enabled: false, number: 'abc' })).toEqual({ ok: false, message: MESSAGES.invalid_whatsapp_number });
    expect(saveWhatsapp(start, 'owner', { enabled: false, number: '' })).toEqual({ ok: false, message: MESSAGES.nothing_changed });
    for (const role of ['manager', 'catalog_editor'] as const) {
      expect(saveWhatsapp(start, role, { enabled: true, number: '9876543210' }).ok).toBe(false);
    }
    const state = done(saveWhatsapp(start, 'owner', { enabled: true, number: '+91 98765-43210' }));
    expect(state.whatsapp).toEqual({ enabled: true, number: '919876543210' });
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), removeItem: (key: string) => void values.delete(key) };
    expect(saveProducts(storage, state)).toBeNull();
    expect(loadProducts(storage)).toEqual({ state, warning: null });
  });

  it('keeps a saved offer and a waiting request through a save and a load', () => {
    const start = sampleProducts();
    const target = { type: 'size' as const, id: ringSize(start).id };
    const state = done(putOffer(done(putOffer(start, 'owner', target, offer())), 'manager', { type: 'size', id: ringSize(start, 1).id }, offer({ endsOn: '2099-12-31' })));
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), removeItem: (key: string) => void values.delete(key) };
    expect(saveProducts(storage, state)).toBeNull();
    expect(loadProducts(storage)).toEqual({ state, warning: null });
  });

  it('shows damaged offers as no offer, without losing the rest of practice', () => {
    const start = sampleProducts();
    const target = ringSize(start).id;
    const good = { type: 'size', targetId: target, version: 1, offer: offer() };
    const bad = [
      'not an offer',
      { type: 'size', targetId: ringSize(start, 1).id, version: 1, offer: { priceBeforeGstPaise: 'cheap', startsOn: null, endsOn: null } },
      { type: 'size', targetId: ringSize(start, 1).id, version: -4, offer: offer() },
      { type: 'size', targetId: '99999999-9999-4999-8999-999999999999', version: 1, offer: offer() },
      { type: 'product', targetId: ring(start).id, version: 1, offer: offer() },
      good,
      good,
    ];
    const damaged = { ...kept(start), offers: bad, offerRequests: [{ nonsense: true }, null, 5] };
    const read = readStored(damaged)!;
    expect(read.offers).toEqual([good]);
    expect(read.offerRequests).toEqual([]);
    expect(read.products).toEqual(start.products);
    for (const wrong of ['a string', 7, { size: 1 }, null]) {
      expect(readStored({ ...kept(start), offers: wrong, offerRequests: wrong })).toEqual(start);
    }
  });

  it('is cleared with the rest of practice at sign-out', () => {
    const start = sampleProducts();
    const state = done(putOffer(start, 'owner', { type: 'size', id: ringSize(start).id }, offer()));
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), removeItem: (key: string) => void values.delete(key) };
    saveProducts(storage, state);
    expect(values.has(PRODUCTS_KEY)).toBe(true);
    clearPractice(storage);
    expect(values.has(PRODUCTS_KEY)).toBe(false);
    expect(loadProducts(storage).state.offers).toEqual([]);
  });
});
