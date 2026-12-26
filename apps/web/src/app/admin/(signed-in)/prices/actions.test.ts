// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as actions from './actions';

const m = vi.hoisted(() => ({
  openAdminSaveAs: vi.fn(),
  revalidatePath: vi.fn(),
  saveRates: vi.fn(),
  listPriceReview: vi.fn(),
  publishPrices: vi.fn(),
  listPieceRatePrices: vi.fn(),
  whyPrice: vi.fn(),
  previewOffers: vi.fn(),
  saveOffers: vi.fn(),
  listAllOffers: vi.fn(),
  listCategories: vi.fn(),
  listWaitingRates: vi.fn(),
}));
vi.mock('../../../../server/admin/open-admin', () => ({ openAdminSaveAs: m.openAdminSaveAs }));
vi.mock('../../../../server/admin/rate-change', () => ({ saveRates: m.saveRates, listWaitingRates: m.listWaitingRates }));
vi.mock('../../../../server/admin/price-review', () => ({
  listPriceReview: m.listPriceReview,
  publishPrices: m.publishPrices,
  listPieceRatePrices: m.listPieceRatePrices,
}));
vi.mock('../../../../server/admin/why-price', () => ({ whyPrice: m.whyPrice }));
vi.mock('../../../../server/admin/bulk-offers', () => ({
  previewOffers: m.previewOffers,
  saveOffers: m.saveOffers,
  listAllOffers: m.listAllOffers,
}));
vi.mock('../../../../server/admin/categories', () => ({ listCategories: m.listCategories }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath }));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'owner' as const };
const input = { marker: 1 } as never;

beforeEach(() => {
  vi.resetAllMocks();
  m.openAdminSaveAs.mockResolvedValue({ allowed: true, viewer });
});

type Case = [string, 'products.price' | 'pricing.edit', () => Promise<unknown>, keyof typeof m, unknown[]];
const cases: Case[] = [
  ['saveRatesAction', 'pricing.edit', () => actions.saveRatesAction(input, 'u1'), 'saveRates', [input]],
  ['reviewAction', 'products.price', () => actions.reviewAction({ proposed: [] }, 'u1'), 'listPriceReview', [{ proposed: [] }]],
  ['publishAction', 'products.price', () => actions.publishAction(input, 'u1'), 'publishPrices', [input]],
  ['whyAction', 'products.price', () => actions.whyAction(input, 'u1'), 'whyPrice', [input]],
  ['pieceRateAction', 'products.price', () => actions.pieceRateAction('u1'), 'listPieceRatePrices', []],
  ['previewOffersAction', 'products.price', () => actions.previewOffersAction(input, 'u1'), 'previewOffers', [input]],
  ['saveOffersAction', 'products.price', () => actions.saveOffersAction(input, 'u1'), 'saveOffers', [input]],
  ['offersAction', 'products.price', () => actions.offersAction('u1'), 'listAllOffers', []],
];
const writes = new Set(['saveRatesAction', 'publishAction', 'saveOffersAction']);

describe('the price actions', () => {
  it.each(cases)('%s asks its gate and does nothing when refused', async (_name, gate, call, service) => {
    const refusal = { ok: false, reason: 'signed_out', message: 'You are signed out.' };
    m.openAdminSaveAs.mockResolvedValue({ allowed: false, refusal });
    expect(await call()).toEqual(refusal);
    expect(m.openAdminSaveAs).toHaveBeenCalledWith(gate, 'u1');
    expect(m[service]).not.toHaveBeenCalled();
  });

  it.each(cases)('%s gives the service the viewer and what was sent, and answers as it does', async (name, _gate, call, service, args) => {
    const answer = { ok: true, saved: 1 };
    m[service].mockResolvedValue(answer);
    expect(await call()).toBe(answer);
    expect(m[service]).toHaveBeenCalledWith(viewer, ...args);
    expect(m.revalidatePath.mock.calls).toEqual(writes.has(name) ? [['/admin', 'layout']] : []);
  });

  it.each(cases.filter(([name]) => writes.has(name)))('%s redraws nothing when refused by the service', async (_name, _gate, call, service) => {
    m[service].mockResolvedValue({ ok: false, reason: 'stale', message: 'Look again.' });
    await call();
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it('reads the review when the browser sends nothing or nonsense', async () => {
    await actions.reviewAction(undefined, 'u1');
    await actions.reviewAction(null as never, 'u1');
    expect(m.listPriceReview.mock.calls).toEqual([
      [viewer, { proposed: undefined }],
      [viewer, { proposed: undefined }],
    ]);
  });

  it('gives the silver rates with only what a rate change needs', async () => {
    m.listWaitingRates.mockResolvedValue({ ok: true, waiting: { v1: 9700 } });
    const updatedAt = new Date('2026-12-03T00:00:00Z');
    m.listCategories.mockResolvedValue({
      ok: true,
      categories: [{ id: 'v1', name: '92.5 silver', ratePaisePerGram: 9500, version: 3, active: true, updatedAt, purity: '92.5', lines: [] }],
    });
    expect(await actions.silverRatesAction('u1')).toEqual({
      ok: true,
      categories: [{ id: 'v1', name: '92.5 silver', ratePaisePerGram: 9500, version: 3, active: true, updatedAt, waitingPaise: 9700 }],
    });
    expect(m.openAdminSaveAs).toHaveBeenCalledWith('products.price', 'u1');
    m.listCategories.mockResolvedValue({ ok: false, reason: 'unavailable', message: 'x' });
    expect(await actions.silverRatesAction('u1')).toEqual({ ok: false, reason: 'unavailable', message: 'x' });
  });
});
