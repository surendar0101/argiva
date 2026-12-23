// Saving, requesting and approving offers. Runs against the throwaway Postgres (pnpm test:integration).
import { catalogOffers, catalogProductSizes, changeRequests } from '@argiva/db';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { catalogFixtures, db, ok, priceColumns } from '../../../test/catalog-fixtures';
import { decideRequest, decideRequests, listPendingRequests } from './change-requests';
import { listOffers, saveOffer, type OfferTarget, type SaveOfferInput } from './offers';
import { movePiece } from './pieces';
import { listProducts } from './product-reads';
import { archiveProduct, copyProduct, updateProduct } from './products';
import { savePrice } from './prices';
import type { PricingDeps } from './pricing-shared';

const f = catalogFixtures('offers');
beforeAll(() => f.setUp());
afterAll(() => f.tearDown());
afterEach(() => db.delete(catalogOffers));

// Every date below is read against this moment: 15 December 2026, India time.
const at = (iso: string): PricingDeps => ({ db, now: () => new Date(iso) });
const deps = at('2026-12-15T06:00:00Z');

const productTarget = (id: string): OfferTarget => ({ type: 'product', id });
const sizeTarget = (id: string): OfferTarget => ({ type: 'size', id });
const pieceTarget = (id: string): OfferTarget => ({ type: 'piece', id });
const typed = (priceBeforeGstPaise: number, startsOn: string | null = null, endsOn: string | null = null) => ({ priceBeforeGstPaise, startsOn, endsOn });
const percent = (percentBasisPoints: number, startsOn: string | null = null, endsOn: string | null = null) => ({ percentBasisPoints, startsOn, endsOn });
const save = (viewer: typeof f.owner, target: OfferTarget, offer: SaveOfferInput['offer'], expectedVersion = 0, using: PricingDeps = deps) =>
  saveOffer(viewer, { target, expectedVersion, offer }, using);

/** A piece-rate product tracked by count, its one size priced at Rs 800 before GST (Rs 824 with GST). */
const priced = () => f.withSize(f.draft({ tracking: 'count' }), priceColumns);
const row = async (column: 'productId' | 'sizeId' | 'pieceId', id: string) =>
  (await db.select().from(catalogOffers).where(eq(catalogOffers[column], id)))[0];

describe('saving an offer as the Owner', () => {
  it('applies a size offer at once, as version 1, and records it', async () => {
    const { product, size } = await priced();
    expect(ok(await save(f.owner, sizeTarget(size.id), typed(70000, '2026-12-20', '2026-12-31')))).toMatchObject({ status: 'applied', id: size.id, version: 1 });
    expect(await row('sizeId', size.id)).toMatchObject({
      productId: null,
      priceBeforeGstPaise: 70000,
      percentBasisPoints: null,
      startsOn: '2026-12-20',
      endsOn: '2026-12-31',
      version: 1,
      updatedBy: f.owner.id,
    });
    expect((await f.audit(size.id)).at(-1)).toMatchObject({
      action: 'offer.saved',
      entityType: 'product_size',
      userId: f.owner.id,
      details: { productId: product.id, targetType: 'size_offer', version: 1, from: null },
    });
  });

  it('applies a product percentage and a piece price', async () => {
    const { product, size } = await priced();
    const piece = await f.addPiece(product.id, size.id, { ...priceColumns });
    expect(ok(await save(f.owner, productTarget(product.id), percent(1250)))).toMatchObject({ status: 'applied', version: 1 });
    expect(ok(await save(f.owner, pieceTarget(piece.id), typed(60000)))).toMatchObject({ status: 'applied', version: 1 });
    expect(await row('productId', product.id)).toMatchObject({ percentBasisPoints: 1250, priceBeforeGstPaise: null, startsOn: null, endsOn: null });
    expect(await row('pieceId', piece.id)).toMatchObject({ priceBeforeGstPaise: 60000 });
    expect((await f.audit(piece.id)).at(-1)).toMatchObject({ action: 'offer.saved', entityType: 'piece' });
    expect((await f.audit(product.id)).at(-1)).toMatchObject({ action: 'offer.saved', entityType: 'product' });
  });

  it('replaces the offer and raises the version, keeping the old one in the record', async () => {
    const { size } = await priced();
    ok(await save(f.owner, sizeTarget(size.id), typed(70000)));
    expect(ok(await save(f.owner, sizeTarget(size.id), typed(65000, null, '2026-12-31'), 1))).toMatchObject({ status: 'applied', version: 2 });
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: 65000, endsOn: '2026-12-31', version: 2 });
    const last = (await f.audit(size.id)).at(-1)!;
    expect(JSON.parse((last.details as { from: string }).from)).toMatchObject({ priceBeforeGstPaise: 70000 });
    expect(JSON.parse((last.details as { to: string }).to)).toMatchObject({ priceBeforeGstPaise: 65000, endsOn: '2026-12-31' });
  });

  it('removes the offer but keeps the row, so the version keeps counting', async () => {
    const { size } = await priced();
    ok(await save(f.owner, sizeTarget(size.id), typed(70000)));
    expect(ok(await save(f.owner, sizeTarget(size.id), null, 1))).toMatchObject({ status: 'applied', version: 2 });
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: null, percentBasisPoints: null, startsOn: null, endsOn: null, version: 2 });
    expect((await f.audit(size.id)).at(-1)).toMatchObject({ action: 'offer.removed' });
    expect(await save(f.owner, sizeTarget(size.id), null, 2)).toMatchObject({ ok: false, reason: 'nothing_changed' });
    expect(ok(await save(f.owner, sizeTarget(size.id), typed(70000), 2))).toMatchObject({ status: 'applied', version: 3 });
  });

  it('says nothing changed for the same offer', async () => {
    const { product, size } = await priced();
    ok(await save(f.owner, sizeTarget(size.id), typed(70000, null, '2026-12-31')));
    expect(await save(f.owner, sizeTarget(size.id), typed(70000, null, '2026-12-31'), 1)).toMatchObject({ ok: false, reason: 'nothing_changed' });
    expect(await save(f.owner, productTarget(product.id), null)).toMatchObject({ ok: false, reason: 'nothing_changed' });
  });

  it('refuses an old version, also when there was no offer', async () => {
    const { size } = await priced();
    expect(await save(f.owner, sizeTarget(size.id), typed(70000), 1)).toMatchObject({ ok: false, reason: 'stale' });
    ok(await save(f.owner, sizeTarget(size.id), typed(70000)));
    expect(await save(f.owner, sizeTarget(size.id), typed(65000), 0)).toMatchObject({ ok: false, reason: 'stale' });
    expect(await save(f.owner, sizeTarget(size.id), typed(65000), 1.5)).toMatchObject({ ok: false, reason: 'invalid_details' });
    expect(await save(f.owner, sizeTarget(size.id), typed(65000), -1)).toMatchObject({ ok: false, reason: 'invalid_details' });
  });

  it('takes only the values from the sender', async () => {
    const { size } = await priced();
    const sneaky = { target: sizeTarget(size.id), expectedVersion: 0, offer: { ...typed(70000), finalPaise: 1, version: 9, id: 'x' } };
    ok(await saveOffer(f.owner, sneaky as unknown as SaveOfferInput, deps));
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: 70000, version: 1 });
  });
});

describe('what an offer must be', () => {
  it('is lower than the normal price, compared as final prices', async () => {
    const { size } = await priced();
    for (const price of [80000, 90000]) {
      expect(await save(f.owner, sizeTarget(size.id), typed(price))).toMatchObject({ ok: false, reason: 'offer_not_lower' });
    }
    // 799.99 plus GST is 823.99, which is 824 to the rupee: the same as the normal price.
    expect(await save(f.owner, sizeTarget(size.id), typed(79999))).toMatchObject({ ok: false, reason: 'offer_not_lower' });
    expect(ok(await save(f.owner, sizeTarget(size.id), typed(79900)))).toMatchObject({ status: 'applied' });
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: 79900 });
  });

  it('is refused with the price it must be under', async () => {
    const { size } = await priced();
    const refused = await save(f.owner, sizeTarget(size.id), typed(90000));
    expect(refused).toMatchObject({ ok: false, message: expect.stringContaining('₹824') as string });
  });

  it('needs a saved price on the size or piece', async () => {
    const { size } = await f.withSize(f.draft({ tracking: 'count' }));
    expect(await save(f.owner, sizeTarget(size.id), typed(100))).toMatchObject({ ok: false, reason: 'offer_no_price' });
  });

  it('needs, for a product percentage, some size or piece with a price, and no more', async () => {
    const { product, size } = await f.withSize(f.draft({ tracking: 'count' }));
    expect(await save(f.owner, productTarget(product.id), percent(1000))).toMatchObject({ ok: false, reason: 'offer_no_price' });
    const second = await f.addSize(product.id, { sizeValueId: f.size12 });
    await db.update(catalogProductSizes).set({ ...priceColumns }).where(eq(catalogProductSizes.id, second.id));
    expect(ok(await save(f.owner, productTarget(product.id), percent(1000)))).toMatchObject({ status: 'applied' });
    expect(size.id).not.toBe(second.id);
  });

  it('takes a percentage from 0.01% to 99.99%, and a typed price only for a size or piece', async () => {
    const { product, size } = await priced();
    for (const bad of [0, 10000, -5, 1.5, '10' as unknown as number]) {
      expect(await save(f.owner, productTarget(product.id), percent(bad))).toMatchObject({ ok: false, reason: 'invalid_offer_value' });
    }
    expect(await save(f.owner, productTarget(product.id), typed(100))).toMatchObject({ ok: false, reason: 'invalid_offer_value' });
    expect(await save(f.owner, sizeTarget(size.id), percent(1000))).toMatchObject({ ok: false, reason: 'invalid_offer_value' });
    for (const bad of [0, -1, 1.5, 2 ** 40, '700' as unknown as number]) {
      expect(await save(f.owner, sizeTarget(size.id), typed(bad))).toMatchObject({ ok: false, reason: 'invalid_offer_value' });
    }
    expect(await save(f.owner, sizeTarget(size.id), {} as never)).toMatchObject({ ok: false, reason: 'invalid_offer_value' });
    expect(await save(f.owner, sizeTarget(size.id), 'cheap' as never)).toMatchObject({ ok: false });
  });

  it('wants real dates, and an end that is not before the start', async () => {
    const { size } = await priced();
    for (const bad of ['2026-02-30', '2026-13-01', '31/12/2026', '', 'soon', 20261231]) {
      expect(await save(f.owner, sizeTarget(size.id), typed(70000, bad as string))).toMatchObject({ ok: false, reason: 'invalid_offer_dates' });
      expect(await save(f.owner, sizeTarget(size.id), typed(70000, null, bad as string))).toMatchObject({ ok: false, reason: 'invalid_offer_dates' });
    }
    expect(await save(f.owner, sizeTarget(size.id), typed(70000, '2026-12-20', '2026-12-19'))).toMatchObject({ ok: false, reason: 'offer_dates_order' });
    expect(ok(await save(f.owner, sizeTarget(size.id), typed(70000, '2026-12-20', '2026-12-20')))).toMatchObject({ status: 'applied' });
  });

  it('refuses an end date that is already past in India, and takes today', async () => {
    const { size } = await priced();
    expect(await save(f.owner, sizeTarget(size.id), typed(70000, null, '2026-12-14'))).toMatchObject({ ok: false, reason: 'offer_ended' });
    expect(ok(await save(f.owner, sizeTarget(size.id), typed(70000, null, '2026-12-15')))).toMatchObject({ status: 'applied' });
    // 18:30 UTC on 15 December is already 16 December in India.
    expect(await save(f.owner, sizeTarget(size.id), typed(65000, null, '2026-12-15'), 1, at('2026-12-15T18:30:00Z'))).toMatchObject({
      ok: false,
      reason: 'offer_ended',
    });
    expect(ok(await save(f.owner, sizeTarget(size.id), typed(65000, null, '2026-12-15'), 1, at('2026-12-15T18:29:59Z')))).toMatchObject({ status: 'applied' });
  });

  it('is refused on an archived product, a sold or withdrawn piece, and a size priced piece by piece', async () => {
    const { product, size } = await priced();
    const piece = await f.addPiece(product.id, size.id, { ...priceColumns });
    ok(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, to: 'sold' }));
    expect(await save(f.owner, pieceTarget(piece.id), typed(60000))).toMatchObject({ ok: false, reason: 'offer_closed' });
    const other = await f.addPiece(product.id, size.id, { ...priceColumns, state: 'withdrawn' });
    expect(await save(f.owner, pieceTarget(other.id), typed(60000))).toMatchObject({ ok: false, reason: 'offer_closed' });
    await f.setState(product.id, 'archived');
    expect(await save(f.owner, sizeTarget(size.id), typed(70000))).toMatchObject({ ok: false, reason: 'archived' });
    expect(await save(f.owner, productTarget(product.id), percent(1000))).toMatchObject({ ok: false, reason: 'archived' });

    const { size: bySize } = await f.withSize(f.calculator(), { weightCentigrams: 1000, ...priceColumns });
    expect(await save(f.owner, sizeTarget(bySize.id), typed(70000))).toMatchObject({ ok: false, reason: 'wrong_target' });
  });

  it('works on the pieces of a piece-rate product, which have their own prices, and on a calculator piece', async () => {
    const { product, size } = await f.withSize(f.draft(), priceColumns);
    const piece = await f.addPiece(product.id, size.id, { ...priceColumns });
    expect(ok(await save(f.owner, pieceTarget(piece.id), typed(70000)))).toMatchObject({ status: 'applied' });
    expect(ok(await save(f.owner, sizeTarget(size.id), typed(70000)))).toMatchObject({ status: 'applied' });
    const { product: calculator, size: calculatorSize } = await f.withSize(f.calculator());
    const weighed = await f.addPiece(calculator.id, calculatorSize.id, { ...priceColumns, weightCentigrams: 1000 });
    expect(ok(await save(f.owner, pieceTarget(weighed.id), typed(70000)))).toMatchObject({ status: 'applied' });
  });

  it('refuses things that do not exist or are not ids', async () => {
    expect(await save(f.owner, sizeTarget(crypto.randomUUID()), typed(100))).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await save(f.owner, productTarget('nope'), percent(100))).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await save(f.owner, { type: 'other', id: crypto.randomUUID() } as never, percent(100))).toMatchObject({ ok: false });
    expect(await saveOffer(f.owner, null as never, deps)).toMatchObject({ ok: false });
  });
});

describe('who may save an offer', () => {
  it('refuses a Catalog Editor and support, who change nothing', async () => {
    const { size } = await priced();
    for (const viewer of [f.editor, f.support]) {
      expect(await save(viewer, sizeTarget(size.id), typed(70000))).toMatchObject({ ok: false, reason: 'forbidden' });
    }
    expect(await row('sizeId', size.id)).toBeUndefined();
  });

  it('asks the database for the current role, not the viewer’s own word', async () => {
    const { size } = await priced();
    const editor = await f.addPerson('catalog_editor');
    expect(await save({ ...editor, role: 'owner' }, sizeTarget(size.id), typed(70000))).toMatchObject({ ok: false, reason: 'forbidden' });
    const manager = await f.addPerson('manager');
    expect(ok(await save({ ...manager, role: 'owner' }, sizeTarget(size.id), typed(70000)))).toMatchObject({ status: 'requested' });
    expect(await row('sizeId', size.id)).toBeUndefined();
  });
});

describe('asking for an offer as a Manager', () => {
  const request = async (target: OfferTarget, offer: SaveOfferInput['offer'], expectedVersion = 0) => {
    const result = ok(await save(f.manager, target, offer, expectedVersion));
    expect(result.status).toBe('requested');
    return (result as { requestId: string }).requestId;
  };

  it('records a request and changes no offer', async () => {
    const { product, size } = await priced();
    const requestId = await request(sizeTarget(size.id), typed(70000, null, '2026-12-31'));
    expect(await row('sizeId', size.id)).toBeUndefined();
    const stored = await f.request(requestId);
    expect(stored).toMatchObject({ targetType: 'size_offer', targetId: size.id, baseVersion: 0, status: 'pending', requestedBy: f.manager.id, before: null });
    expect(stored.after).toMatchObject({ name: 'Toe ring', productId: product.id, offer: { priceBeforeGstPaise: 70000, endsOn: '2026-12-31' } });
    expect((await f.audit(requestId)).map((entry) => entry.action)).toEqual(['change_request.created']);
  });

  it('refuses the same request again as nothing changed and keeps the first', async () => {
    const { size } = await priced();
    const first = await request(sizeTarget(size.id), typed(70000));
    const again = await save(f.manager, sizeTarget(size.id), typed(70000));
    expect(again).toMatchObject({ ok: false, reason: 'nothing_changed' });
    expect((again as { message?: string }).message).toContain('already waiting');
    expect(await f.request(first)).toMatchObject({ status: 'pending' });
    const other = await request(sizeTarget(size.id), typed(65000));
    expect(await f.request(first)).toMatchObject({ status: 'superseded' });
    expect(await f.request(other)).toMatchObject({ status: 'pending' });
  });

  it('uses the offer version as the base, and keeps the old offer in use until approval', async () => {
    const { size } = await priced();
    ok(await save(f.owner, sizeTarget(size.id), typed(70000)));
    const requestId = await request(sizeTarget(size.id), typed(65000), 1);
    expect(await f.request(requestId)).toMatchObject({ baseVersion: 1, before: { priceBeforeGstPaise: 70000 } });
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: 70000, version: 1 });
  });

  it('can ask to remove an offer', async () => {
    const { size } = await priced();
    ok(await save(f.owner, sizeTarget(size.id), typed(70000)));
    const requestId = await request(sizeTarget(size.id), null, 1);
    expect((await f.request(requestId)).after).toMatchObject({ offer: null });
    ok(await decideRequest(f.owner, requestId, 'approve'));
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: null, version: 2 });
    expect((await f.audit(size.id)).at(-1)).toMatchObject({ action: 'offer.removed', details: { requestId, requestedBy: f.manager.id } });
  });

  it('replaces an older request, and is replaced when the Owner saves an offer', async () => {
    const { size } = await priced();
    const first = await request(sizeTarget(size.id), typed(70000));
    const second = await request(sizeTarget(size.id), typed(65000));
    expect(await f.request(first)).toMatchObject({ status: 'superseded' });
    expect((await f.audit(first)).at(-1)).toMatchObject({ action: 'change_request.superseded', details: { replacedBy: second } });
    ok(await save(f.owner, sizeTarget(size.id), typed(60000)));
    expect(await f.request(second)).toMatchObject({ status: 'superseded' });
    expect(await decideRequest(f.owner, second, 'approve')).toMatchObject({ ok: false, reason: 'superseded' });
  });

  it('takes back their own waiting request when they send the offer in use, and not a colleague’s', async () => {
    const { size } = await priced();
    ok(await save(f.owner, sizeTarget(size.id), typed(70000)));
    const requestId = await request(sizeTarget(size.id), typed(65000), 1);
    expect(ok(await save(f.manager, sizeTarget(size.id), typed(70000), 1))).toMatchObject({ status: 'withdrawn', requestId });
    expect(await f.request(requestId)).toMatchObject({ status: 'superseded' });
    expect(await save(f.manager, sizeTarget(size.id), typed(70000), 1)).toMatchObject({ ok: false, reason: 'nothing_changed' });

    const other = await f.addPerson('manager');
    ok(await saveOffer(other, { target: sizeTarget(size.id), expectedVersion: 1, offer: typed(64000) }, deps));
    const refused = await save(f.manager, sizeTarget(size.id), typed(70000), 1);
    expect(refused).toMatchObject({ ok: false, reason: 'nothing_changed', message: expect.stringContaining('still waiting') as string });
  });

  it('takes back a waiting first offer by saving no offer', async () => {
    const { size } = await priced();
    const requestId = await request(sizeTarget(size.id), typed(70000));
    expect(ok(await save(f.manager, sizeTarget(size.id), null, 0))).toMatchObject({ status: 'withdrawn', requestId });
  });
});

describe('deciding an offer request', () => {
  const ask = async (target: OfferTarget, offer: SaveOfferInput['offer'], expectedVersion = 0) =>
    (ok(await save(f.manager, target, offer, expectedVersion)) as { requestId: string }).requestId;

  it('approves: applies the offer, and records both', async () => {
    const { product, size } = await priced();
    const requestId = await ask(sizeTarget(size.id), typed(70000));
    expect(ok(await decideRequest(f.owner, requestId, 'approve', 'Good', deps))).toMatchObject({ status: 'approved', targetType: 'size_offer', targetId: size.id, version: 1 });
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: 70000, version: 1, updatedBy: f.owner.id });
    expect(await f.request(requestId)).toMatchObject({ status: 'approved', decidedBy: f.owner.id, note: 'Good' });
    expect((await f.audit(size.id)).at(-1)).toMatchObject({ action: 'offer.saved', details: { productId: product.id, requestId, requestedBy: f.manager.id } });
    expect((await f.audit(requestId)).at(-1)).toMatchObject({ action: 'change_request.approved' });
  });

  it('rejects and changes nothing', async () => {
    const { size } = await priced();
    const requestId = await ask(sizeTarget(size.id), typed(70000));
    expect(ok(await decideRequest(f.owner, requestId, 'reject', undefined, deps))).toMatchObject({ status: 'rejected' });
    expect(await row('sizeId', size.id)).toBeUndefined();
  });

  it('is for the Owner only', async () => {
    const { size } = await priced();
    const requestId = await ask(sizeTarget(size.id), typed(70000));
    expect(await decideRequest(f.manager, requestId, 'approve', undefined, deps)).toMatchObject({ ok: false, reason: 'forbidden' });
  });

  it('is listed with the offer, the price in use and whether it is out of date', async () => {
    const { product, size } = await priced();
    const requestId = await ask(sizeTarget(size.id), typed(70000, null, '2026-12-31'));
    const listed = ok(await listPendingRequests(f.owner, deps)).requests.find((one) => one.id === requestId);
    expect(listed).toMatchObject({
      targetType: 'size_offer',
      targetId: size.id,
      name: 'Toe ring',
      target: 'One size',
      product: { id: product.id, code: product.code },
      before: null,
      after: { priceBeforeGstPaise: 70000, endsOn: '2026-12-31' },
      removes: false,
      normal: { finalPaise: 82400 },
      stale: false,
      nameTaken: false,
      requestedBy: { id: f.manager.id },
    });
  });

  it('is still approved after the normal price changes, as long as the offer stays lower', async () => {
    const { size } = await priced();
    const requestId = await ask(sizeTarget(size.id), typed(70000));
    ok(await savePrice(f.owner, { target: { type: 'size', id: size.id }, expectedVersion: 1, typedPricePaise: 90000 }));
    expect(ok(await listPendingRequests(f.owner, deps)).requests.find((one) => one.id === requestId)?.stale).toBe(false);
    ok(await decideRequest(f.owner, requestId, 'approve', undefined, deps));
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: 70000 });
  });

  it('is refused when the normal price falls to or below the offer', async () => {
    const { size } = await priced();
    const requestId = await ask(sizeTarget(size.id), typed(70000));
    ok(await savePrice(f.owner, { target: { type: 'size', id: size.id }, expectedVersion: 1, typedPricePaise: 70000 }));
    expect(ok(await listPendingRequests(f.owner, deps)).requests.find((one) => one.id === requestId)?.stale).toBe(true);
    expect(await decideRequest(f.owner, requestId, 'approve', undefined, deps)).toMatchObject({ ok: false, reason: 'offer_not_lower' });
    expect(await f.request(requestId)).toMatchObject({ status: 'pending' });
    expect(await row('sizeId', size.id)).toBeUndefined();
    ok(await decideRequest(f.owner, requestId, 'reject', undefined, deps));
  });

  it('is refused when the end date has passed by the time it is approved', async () => {
    const { size } = await priced();
    const requestId = await ask(sizeTarget(size.id), typed(70000, null, '2026-12-15'));
    const later = at('2026-12-15T18:30:00Z');
    expect(ok(await listPendingRequests(f.owner, later)).requests.find((one) => one.id === requestId)?.stale).toBe(true);
    expect(await decideRequest(f.owner, requestId, 'approve', undefined, later)).toMatchObject({ ok: false, reason: 'offer_ended' });
    ok(await decideRequest(f.owner, requestId, 'approve', undefined, at('2026-12-15T18:29:59Z')));
  });

  it('is refused as out of date when the offer was changed behind it', async () => {
    const { size } = await priced();
    ok(await save(f.owner, sizeTarget(size.id), typed(70000)));
    const requestId = await ask(sizeTarget(size.id), typed(65000), 1);
    await db.update(catalogOffers).set({ version: 2 }).where(eq(catalogOffers.sizeId, size.id));
    expect(ok(await listPendingRequests(f.owner, deps)).requests.find((one) => one.id === requestId)?.stale).toBe(true);
    expect(await decideRequest(f.owner, requestId, 'approve', undefined, deps)).toMatchObject({ ok: false, reason: 'stale' });
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: 70000 });
  });

  it('is refused on an archived product, for a piece that was sold, and a product with no prices left', async () => {
    const { product, size } = await priced();
    const piece = await f.addPiece(product.id, size.id, { ...priceColumns });
    const forSize = await ask(sizeTarget(size.id), typed(70000));
    const forPiece = await ask(pieceTarget(piece.id), typed(70000));
    const forProduct = await ask(productTarget(product.id), percent(1000));
    ok(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, to: 'sold' }));
    expect(await decideRequest(f.owner, forPiece, 'approve', undefined, deps)).toMatchObject({ ok: false, reason: 'offer_closed' });
    await db.update(catalogProductSizes).set({ priceBeforeGstPaise: null, priceFinalPaise: null, priceHandSet: null, priceInput: null }).where(eq(catalogProductSizes.id, size.id));
    expect(await decideRequest(f.owner, forProduct, 'approve', undefined, deps)).toMatchObject({ ok: false });
    await f.setState(product.id, 'archived');
    expect(await decideRequest(f.owner, forSize, 'approve', undefined, deps)).toMatchObject({ ok: false, reason: 'archived' });
  });

  it('skips the ones that are refused when several are decided together, and applies the rest', async () => {
    const { size } = await priced();
    const { size: second } = await priced();
    const good = await ask(sizeTarget(size.id), typed(70000));
    const bad = await ask(sizeTarget(second.id), typed(70000));
    ok(await savePrice(f.owner, { target: { type: 'size', id: second.id }, expectedVersion: 1, typedPricePaise: 60000 }));
    const done = ok(await decideRequests(f.owner, [good, bad], 'approve', undefined, deps));
    expect(done).toMatchObject({ done: 1, skipped: [{ id: bad, name: 'Toe ring, One size (offer)' }] });
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: 70000 });
  });
});

describe('reading offers', () => {
  it('gives the product, size and piece offers with their versions, today, and who is waiting', async () => {
    const { product, size } = await priced();
    const piece = await f.addPiece(product.id, size.id, { ...priceColumns });
    ok(await save(f.owner, productTarget(product.id), percent(1000)));
    ok(await save(f.owner, sizeTarget(size.id), typed(70000, '2026-12-20')));
    ok(await save(f.owner, sizeTarget(size.id), null, 1));
    const waiting = (ok(await save(f.manager, pieceTarget(piece.id), typed(60000))) as { requestId: string }).requestId;
    const read = ok(await listOffers(f.editor, product.id, deps));
    expect(read.today).toBe('2026-12-15');
    expect(read.product).toEqual({ version: 1, offer: { percentBasisPoints: 1000, startsOn: null, endsOn: null } });
    // A removed offer is no offer, with the version that keeps counting.
    expect(read.sizes[size.id]).toEqual({ version: 2, offer: null });
    expect(read.pieces[piece.id]).toEqual({ version: 0, offer: null });
    // An editor sees the offers, not the ones waiting.
    expect(read.waiting).toEqual({});
    expect(ok(await listOffers(f.manager, product.id, deps)).waiting[piece.id]).toMatchObject({
      id: waiting,
      offer: { priceBeforeGstPaise: 60000 },
      requestedBy: { id: f.manager.id },
    });
  });

  it('is open to those who may see products, and refuses support', async () => {
    const { product } = await priced();
    expect(await listOffers(f.support, product.id, deps)).toMatchObject({ ok: false, reason: 'forbidden' });
    expect(await listOffers(f.owner, 'nope', deps)).toMatchObject({ ok: false, reason: 'not_found' });
    expect(await listOffers(f.owner, crypto.randomUUID(), deps)).toMatchObject({ ok: false, reason: 'not_found' });
  });
});

describe('the product list', () => {
  const onOffer = async (productId: string, using: PricingDeps = deps) =>
    ok(await listProducts(f.owner, {}, using)).products.find((one) => one.id === productId)?.onOffer;

  it('marks a product with an offer in effect today, and not before it starts or after it ends', async () => {
    const { product, size } = await priced();
    expect(await onOffer(product.id)).toBe(false);
    ok(await save(f.owner, sizeTarget(size.id), typed(70000, '2026-12-20', '2026-12-31')));
    expect(await onOffer(product.id)).toBe(false);
    expect(await onOffer(product.id, at('2026-12-20T06:00:00Z'))).toBe(true);
    expect(await onOffer(product.id, at('2026-12-31T18:29:59Z'))).toBe(true);
    expect(await onOffer(product.id, at('2026-12-31T18:30:00Z'))).toBe(false);
  });

  it('counts a product percentage, and not an offer that is ignored because the price fell', async () => {
    const { product, size } = await priced();
    ok(await save(f.owner, productTarget(product.id), percent(1000)));
    expect(await onOffer(product.id)).toBe(true);
    ok(await savePrice(f.owner, { target: { type: 'size', id: size.id }, expectedVersion: 1, typedPricePaise: 1000 }));
    ok(await save(f.owner, sizeTarget(size.id), typed(500)));
    ok(await savePrice(f.owner, { target: { type: 'size', id: size.id }, expectedVersion: 2, typedPricePaise: 400 }));
    // The size's own offer (500) is no longer below the price (400), and the product one is not used instead.
    expect(await onOffer(product.id)).toBe(false);
  });

  it('counts a piece offer on a product tracked by piece, and not one on a sold piece', async () => {
    const { product, size } = await f.withSize(f.draft(), priceColumns);
    const piece = await f.addPiece(product.id, size.id, { ...priceColumns });
    ok(await save(f.owner, pieceTarget(piece.id), typed(60000)));
    expect(await onOffer(product.id)).toBe(true);
    ok(await movePiece(f.owner, { pieceId: piece.id, expectedVersion: 1, to: 'sold' }));
    expect(await onOffer(product.id)).toBe(false);
  });
});

describe('offers and other changes', () => {
  it('are not copied when a product is copied', async () => {
    const { product, size } = await priced();
    ok(await save(f.owner, productTarget(product.id), percent(1000)));
    ok(await save(f.owner, sizeTarget(size.id), typed(70000)));
    const copy = ok(await copyProduct(f.owner, product.id, crypto.randomUUID()));
    expect(ok(await listOffers(f.owner, copy.id, deps)).product).toEqual({ version: 0, offer: null });
    expect(await row('productId', copy.id)).toBeUndefined();
  });

  it('go when their size or piece is removed', async () => {
    const { product, size } = await priced();
    const piece = await f.addPiece(product.id, size.id, { ...priceColumns });
    ok(await save(f.owner, pieceTarget(piece.id), typed(70000)));
    expect(await row('pieceId', piece.id)).toBeDefined();
    await f.emptyCatalog();
    expect(await row('pieceId', piece.id)).toBeUndefined();
  });

  const waitingRequest = async (targetType: 'product_offer' | 'size_offer' | 'piece_offer', targetId: string) =>
    (
      await db
        .insert(changeRequests)
        .values({ targetType, targetId, baseVersion: 0, after: {}, requestedBy: f.manager.id })
        .returning({ id: changeRequests.id })
    )[0]!.id;

  it('archiving sets aside the waiting offer requests of the product, its sizes and its pieces', async () => {
    const { product, size } = await priced();
    const piece = await f.addPiece(product.id, size.id, { ...priceColumns });
    const waiting = [
      await waitingRequest('product_offer', product.id),
      await waitingRequest('size_offer', size.id),
      await waitingRequest('piece_offer', piece.id),
    ];
    ok(await archiveProduct(f.owner, { id: product.id, expectedVersion: (await f.product(product.id)).version }));
    for (const id of waiting) {
      expect(await f.request(id)).toMatchObject({ status: 'superseded' });
      expect((await f.audit(id)).at(-1)).toMatchObject({ action: 'change_request.superseded', details: { replacedBy: null } });
    }
  });

  it('switching a calculator product to be tracked by piece removes its size offers and sets aside their requests', async () => {
    const { product, size } = await f.withSize(f.calculator({ tracking: 'count' }));
    // The price was cleared after the offer was made, so the size can be restructured.
    await db.insert(catalogOffers).values({ sizeId: size.id, priceBeforeGstPaise: 70000, updatedBy: f.owner.id });
    const waiting = await waitingRequest('size_offer', size.id);
    ok(await updateProduct(f.owner, { ...product, tracking: 'piece' }));
    expect(await row('sizeId', size.id)).toMatchObject({ priceBeforeGstPaise: null, percentBasisPoints: null, version: 2 });
    expect(await f.request(waiting)).toMatchObject({ status: 'superseded' });
    expect((await f.audit(size.id)).at(-1)).toMatchObject({ action: 'offer.removed', userId: f.owner.id });
  });
});
