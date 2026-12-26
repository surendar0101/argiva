import type { AdminRole } from '@argiva/domain';
import { indiaDate } from '@argiva/domain';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newToken } from '../../../../lib/new-token';
import { PRICE_CHANGED_MESSAGE } from '../../../../lib/refusal-messages';
import { clearPractice } from '../clear-practice';
import { PRACTICE_ENDED, practicePriceDesk } from './practice-price-desk';
import { saveOffer } from './offer-actions';
import { PhotoUrls } from './photo-urls';
import { saveProducts } from './store';
import type { PracticeProducts } from './types';
import { usePractice } from './use-practice';

/** No server action may be reached from practice. */
const server = vi.hoisted(() => vi.fn(() => Promise.reject(new Error('the server was called'))));
vi.mock('../../../../app/admin/(signed-in)/prices/actions', () =>
  Object.fromEntries(
    ['offersAction', 'pieceRateAction', 'previewOffersAction', 'publishAction', 'reviewAction', 'saveOffersAction', 'saveRatesAction', 'silverRatesAction', 'whyAction'].map((name) => [name, server]),
  ),
);
const network = vi.fn(() => Promise.reject(new Error('the network was used')));
beforeEach(() => vi.stubGlobal('fetch', network));
afterEach(() => {
  expect(server).not.toHaveBeenCalled();
  expect(network).not.toHaveBeenCalled();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

function setup(seed?: PracticeProducts) {
  if (seed) saveProducts(window.localStorage, seed);
  const hook = renderHook(() => usePractice('asha'));
  const host = (role: AdminRole) => ({
    userId: 'asha',
    role,
    apply: (action: Parameters<typeof hook.result.current.apply>[0]) => {
      let outcome!: ReturnType<typeof action>;
      act(() => void (outcome = hook.result.current.apply(action)));
      return outcome;
    },
    read: hook.result.current.read,
    urls: new PhotoUrls(
      () => 'blob:practice',
      () => {},
    ),
  });
  const owner = host('owner');
  return {
    desk: practicePriceDesk(owner),
    as: (role: AdminRole) => practicePriceDesk({ ...owner, role }),
    state: () => owner.read()!,
    apply: owner.apply,
  };
}

const ok = <T extends { ok: boolean }>(answer: T) => {
  expect(answer).toMatchObject({ ok: true });
  return answer as Extract<T, { ok: true }>;
};
const kada = (state: PracticeProducts) => state.products.find((one) => one.name === 'Practice kada')!;
const ring = (state: PracticeProducts) => state.products.find((one) => one.name === 'Practice toe ring')!;
type Review = Awaited<ReturnType<ReturnType<typeof practicePriceDesk>['review']>>;
const publishRows = (review: Review) =>
  ok(review).rows.map((row) => ({
    target: row.target,
    expectedVersion: row.expectedVersion,
    expectedFinalPaise: (row.calculated as { finalPaise: number }).finalPaise,
  }));
/** The rate proposed for the practice silver, as the screen sends it. */
const proposedAt = async (desk: ReturnType<typeof practicePriceDesk>, ratePaisePerGram = 12000) => {
  const [category] = ok(await desk.silverRates()).categories;
  return [{ silverCategoryId: category!.id, expectedVersion: category!.version, ratePaisePerGram }];
};

describe('the practice price desk: rates and publishing', () => {
  it('is practice’s own and reviews at a proposed rate without saving it', async () => {
    const { desk, state } = setup();
    expect(desk).toMatchObject({ space: 'practice', role: 'owner' });
    expect(ok(await desk.review()).rows).toEqual([]);
    const proposed = await proposedAt(desk);
    const [row] = ok(await desk.review({ proposed })).rows;
    expect(row).toMatchObject({ productName: 'Practice kada', productId: kada(state()).id, method: 'calculator', selected: true });
    expect(state().silver[0]!.ratePaisePerGram).toBe(10000);
  });

  it('saves the Owner’s rates all or none, once per token, and names who changed a rate meanwhile', async () => {
    const { desk, as, state } = setup();
    const rates = await proposedAt(desk);
    const token = newToken();
    expect(await as('manager').saveRates({ token: newToken(), rates })).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await desk.saveRates({ token, rates })).toEqual({ ok: true, saved: 1 });
    expect(await desk.saveRates({ token, rates })).toEqual({ ok: true, saved: 1 });
    expect(state().silver[0]!.ratePaisePerGram).toBe(12000);
    const stale = await desk.saveRates({ token: newToken(), rates });
    expect(stale).toMatchObject({ ok: false, reason: 'stale', clashes: [{ name: 'Practice 92.5', ratePaisePerGram: 12000, rateChanged: true }] });
    expect(await desk.review({ proposed: rates })).toMatchObject({ ok: false, reason: 'stale' });
  });

  it('publishes for the Owner once per token, skipping and naming a row that changed', async () => {
    const { desk, state } = setup();
    ok(await desk.saveRates({ token: newToken(), rates: await proposedAt(desk) }));
    const rows = publishRows(await desk.review());
    const gone = { target: { type: 'size' as const, id: ring(state()).sizes[0]!.id }, expectedVersion: 99, expectedFinalPaise: 1, typedPricePaise: 60000 };
    const token = newToken();
    const first = ok(await desk.publish({ token, rows: [...rows, gone] }));
    expect(first).toMatchObject({ mode: 'applied', done: 1, skipped: [{ target: gone.target, name: 'Practice toe ring, Size 12', message: PRICE_CHANGED_MESSAGE }] });
    const revision = state().revision;
    expect(await desk.publish({ token, rows: [...rows, gone] })).toEqual(first);
    expect(state().revision).toBe(revision);
    expect(await desk.publish({ token: newToken(), rows: [] })).toMatchObject({ ok: false, reason: 'invalid_details' });
  });

  it('files a Manager’s prices and the rate as one batch, the rate only with a price', async () => {
    const { as, state } = setup();
    const manager = as('manager');
    const proposed = await proposedAt(manager);
    const rows = publishRows(await manager.review({ proposed }));
    const batchId = newToken();
    expect(await manager.publish({ token: newToken(), rows: rows.map((row) => ({ ...row, expectedFinalPaise: 1 })), proposed, batchId })).toMatchObject({ done: 0 });
    expect(state().rateRequests).toEqual([]);
    expect(await manager.publish({ token: newToken(), rows, proposed, batchId })).toMatchObject({ ok: true, mode: 'requested', done: 1 });
    expect(state().requests).toMatchObject([{ batchId }]);
    expect(state().rateRequests).toMatchObject([{ batchId, ratePaisePerGram: 12000 }]);
    expect(state().silver[0]!.ratePaisePerGram).toBe(10000);
    // Another chunk of the same batch must carry the same rate.
    const other = { target: { type: 'size' as const, id: ring(state()).sizes[0]!.id }, expectedVersion: 1, expectedFinalPaise: 60000, typedPricePaise: 60000 };
    expect(await manager.publish({ token: newToken(), rows: [other], batchId })).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await as('owner').publish({ token: newToken(), rows: [other], proposed, batchId })).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('gives a Catalog Editor nothing', async () => {
    const editor = setup().as('catalog_editor');
    for (const answer of [await editor.review(), await editor.pieceRate(), await editor.offers()]) {
      expect(answer).toMatchObject({ ok: false, reason: 'forbidden' });
    }
  });

  it('lists piece-rate prices and the workings of a price at a proposed rate, with its tile', async () => {
    const { desk, state } = setup();
    expect(ok(await desk.pieceRate())).toMatchObject({ rows: [{ productName: 'Practice toe ring' }, { productName: 'Practice toe ring' }], workedOut: [kada(state()).id] });
    const piece = kada(state()).pieces[0]!;
    const { why } = ok(await desk.why({ target: { type: 'piece', id: piece.id }, proposed: await proposedAt(desk) }));
    expect(why.lines[0]).toMatchObject({ label: 'Silver' });
    expect(why.was).toEqual({ finalPaise: piece.price!.finalPaise, ratePaisePerGram: 10000 });
    expect(why.finalPaise).toBeGreaterThan(piece.price!.finalPaise);
    expect(why.tile).toMatchObject({ name: 'Practice kada', price: { paise: why.finalPaise } });
    expect(kada(state()).pieces[0]!.price).toEqual(piece.price);
  });
});

describe('the practice price desk: offers', () => {
  it('previews what the shop would show, then saves once per token and lists it', async () => {
    const { desk, as, state } = setup();
    const productIds = [ring(state()).id];
    const preview = ok(await desk.previewOffers({ productIds, percentBasisPoints: 1000 }));
    expect(preview.rows).toMatchObject([{ fromPaise: 50000, offerFromPaise: 45000, replaces: false, expectedVersion: 0, refusal: null }]);
    expect(preview.tile).toMatchObject({ price: { paise: 45000 } });
    const input = { token: newToken(), items: [{ productId: productIds[0]!, expectedVersion: 0 }], offer: { percentBasisPoints: 1000, startsOn: null, endsOn: null } };
    const first = ok(await desk.saveOffers(input));
    expect(first).toMatchObject({ mode: 'applied', done: 1, withdrawn: 0, skipped: [] });
    expect(await desk.saveOffers(input)).toEqual(first);
    expect(ok(await desk.offers())).toMatchObject({ rows: [{ name: 'Practice toe ring', label: 'Whole product', state: 'running', version: 1 }], newWaiting: 0 });
    const ended = await as('manager').saveOffers({ token: newToken(), items: [{ target: { type: 'product', id: productIds[0]! }, expectedVersion: 1 }], offer: null });
    expect(ended).toMatchObject({ ok: true, mode: 'requested', done: 1 });
    expect(ok(await desk.offers())).toMatchObject({ rows: [{ waiting: true }], newWaiting: 0 });
  });

  it('counts a new offer asked for, names a skipped one, and drops offers ended over 30 days ago', async () => {
    const day = (back: number) => indiaDate(new Date(Date.now() - back * 86_400_000));
    const { desk, as, state, apply } = setup();
    const id = ring(state()).id;
    ok(await as('manager').saveOffers({ token: newToken(), items: [{ productId: id, expectedVersion: 0 }], offer: { percentBasisPoints: 500, startsOn: null, endsOn: null } }));
    expect(ok(await desk.offers())).toMatchObject({ rows: [], newWaiting: 1 });
    expect(await desk.saveOffers({ token: newToken(), items: [{ productId: id, expectedVersion: 7 }], offer: { percentBasisPoints: 500, startsOn: null, endsOn: null } })).toMatchObject({
      done: 0,
      skipped: [{ name: 'Practice toe ring' }],
    });
    for (const [size, ended] of [day(5), day(40)].entries()) {
      apply((current) => saveOffer(current, 'owner', { target: { type: 'size', id: ring(current).sizes[size]!.id }, expectedVersion: 0, offer: { priceBeforeGstPaise: 40000, startsOn: null, endsOn: ended } }, new Date(Date.parse(ended))));
    }
    expect(ok(await desk.offers()).rows.map((row) => [row.label, row.state])).toEqual([['Size 12', 'ended']]);
  });
});

describe('once practice has ended', () => {
  it('says so to every call and keeps nothing', async () => {
    const { desk } = setup();
    act(() => void clearPractice(window.localStorage));
    expect(await desk.review()).toMatchObject({ ok: false, message: PRACTICE_ENDED });
    expect(await desk.saveOffers({ token: newToken(), items: [], offer: null })).toMatchObject({ ok: false, message: PRACTICE_ENDED });
  });
});
