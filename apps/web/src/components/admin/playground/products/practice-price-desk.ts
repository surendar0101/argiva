/**
 * Practice's price desk (modules/prices/desk.ts), so that Practice shows the real Prices screen.
 * Each call answers as its server service does (server/admin/rate-change.ts, price-review.ts,
 * why-price.ts and bulk-offers.ts), from the practice kept in this browser: no server action and no
 * request. The prices and offers themselves come from the same rules the server uses.
 */
import {
  can,
  changeMode,
  checkOffer,
  hasOffer,
  indiaDate,
  isSameOffer,
  offerState,
  priceProblem,
  reviewPrice,
  workOutPrice,
  type Offer,
} from '@argiva/domain';
import { calculatePrice } from '@argiva/pricing';
import { checkCalculable, explainPrice } from '../../../../lib/product-charges';
import { typedPriceSchema } from '../../../../lib/product-schema';
import { MAX_AMOUNT_PAISE } from '../../../../lib/pricing-limits';
import { BATCH_DECIDED, MESSAGES, OTHER_RATE_WAITING, refuse, type PricingRefusal } from '../../../../lib/refusal-messages';
import { formatRupees } from '../../../../lib/rupees';
import { offerFor, sums } from '../../../../lib/why-price-sums';
import type { PriceDesk } from '../../../../modules/prices/desk';
import type { OfferListRow, OfferPreviewRow, SaveOffersInput, SkippedOffer } from '../../../../server/admin/bulk-offers';
import type { RateClash, ProposedRate, StaleRates } from '../../../../server/admin/rate-change';
import type { OfferTarget } from '../../../../server/admin/offers';
import { findOfferTarget, offerOf, offerRefusal, requestFor, saveOffer } from './offer-actions';
import type { PhotoUrls } from './photo-urls';
import { answered, ended, once, refusalOf, transact, type PracticeHost } from './practice-host';
import { practiceShop } from './practice-shop';
import { applyPrice, publishPrices, saveRates, withRates, waitingRates } from './price-actions';
import { findTarget, inputFor, missingFor, targetLabel, type Target } from './pricing';
import { pieceRateRows, reviewRows } from './review';
import type { PracticeProducts } from './types';

export { PRACTICE_ENDED } from './practice-host';

/** The limits of the real services. */
const MAX_PER_CALL = 200;
const MAX_RATES = 50;
const ENDED_DAYS_SHOWN = 30;
const GONE = 'An item that no longer exists';
const ENDS_BEFORE_IT_STARTS = 'Ends before it starts.';
const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** A refusal thrown from deep inside a call, to be answered as it is. */
class Refused extends Error {
  constructor(readonly refusal: PricingRefusal) {
    super(refusal.message);
  }
}
const stop = (...args: Parameters<typeof refuse>): never => {
  throw new Refused(refuse(...args));
};

function readProposed(input: unknown): ProposedRate[] {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > MAX_RATES) stop('invalid_details');
  const read = input as ProposedRate[];
  for (const rate of read) {
    if (!rate || typeof rate.silverCategoryId !== 'string') stop('not_found');
    if (!Number.isSafeInteger(rate.expectedVersion)) stop('invalid_details');
    if (!Number.isSafeInteger(rate.ratePaisePerGram) || rate.ratePaisePerGram < 1 || rate.ratePaisePerGram > MAX_AMOUNT_PAISE) stop('invalid_rate');
  }
  if (new Set(read.map((rate) => rate.silverCategoryId)).size !== read.length) stop('invalid_details');
  return read;
}

/** The proposed rates by category, or a refusal naming every category that changed since it was read. */
function checkRates(state: PracticeProducts, proposed: ProposedRate[]): Map<string, number> {
  const rates = new Map<string, number>();
  const clashes: RateClash[] = [];
  for (const { silverCategoryId, expectedVersion, ratePaisePerGram } of proposed) {
    const current = state.silver.find((one) => one.id === silverCategoryId) ?? stop('not_found');
    if ((current.version ?? 1) !== expectedVersion) {
      const rateChanged = current.rateAt !== undefined && current.rateAt === current.updatedAt;
      clashes.push({
        silverCategoryId,
        name: current.name,
        ratePaisePerGram: current.ratePaisePerGram,
        by: rateChanged ? 'Practice Owner' : 'someone',
        at: new Date(current.updatedAt!),
        rateChanged,
      });
      continue;
    }
    const uncalculable = checkCalculable(current.lines, ratePaisePerGram);
    if (uncalculable) throw new Refused(refuse(uncalculable.reason, uncalculable.message));
    rates.set(silverCategoryId, ratePaisePerGram);
  }
  const [first] = clashes;
  if (first) {
    const when = `${DAY.format(first.at) === DAY.format(new Date()) ? '' : `on ${DAY.format(first.at)} `}at ${TIME.format(first.at)}`;
    const message = first.rateChanged
      ? `The rate for ${first.name} changed to ${formatRupees(first.ratePaisePerGram)} ${when} (${first.by}). Look again.`
      : `${first.name} was changed. Look again.`;
    const refusal: StaleRates = { ...refuse('stale', message), reason: 'stale', clashes };
    throw new Refused(refusal);
  }
  return rates;
}

/** The product's offers that bear on this size or piece. */
const offersOn = (state: PracticeProducts, { product, size, piece }: Target) => ({
  product: offerOf(state, 'product', product.id)?.offer ?? null,
  size: offerOf(state, 'size', size.id)?.offer ?? null,
  piece: piece ? (offerOf(state, 'piece', piece.id)?.offer ?? null) : null,
});

/** Noon in India of a day, for the shop's reading of that day. */
const noon = (day: string) => new Date(`${day}T12:00:00+05:30`);

/** The state with this offer on the product, as the shop will read it once saved. */
const withOffer = (state: PracticeProducts, productId: string, offer: Offer): PracticeProducts => ({
  ...state,
  offers: [
    ...state.offers.filter((row) => !(row.type === 'product' && row.targetId === productId)),
    { type: 'product', targetId: productId, version: 1, offer },
  ],
});

export function practicePriceDesk(options: PracticeHost & { urls: PhotoUrls }): PriceDesk {
  const { userId, role, apply, read, urls } = options;
  const shown = (state: PracticeProducts, productId: string, day: string) =>
    practiceShop(state, productId, { waiting: false, role, urls, now: noon(day) });

  /** Answers a call: once practice has ended, or on a refusal, the same shape the server gives. */
  function call<T>(work: (state: PracticeProducts) => T): Promise<T> {
    return answered<T>(
      options,
      () => ended() as T,
      () => {
        try {
          return work(read()!);
        } catch (error) {
          if (error instanceof Refused) return error.refusal as T;
          throw error;
        }
      },
    );
  }
  const mayPrice = () => {
    if (!can(role, 'products.price')) stop('forbidden');
  };
  /** A token acts once; only an answer that did something is kept. */
  function acts<T extends { ok: boolean }>(token: string, action: string, work: () => T): T {
    if (!token) stop('invalid_details');
    return once(options, token, action, work, (answer) => answer.ok, () => refuse('invalid_details') as unknown as T);
  }

  return {
    space: 'practice',
    role,
    person: `${userId} ${role}`,

    silverRates: () =>
      call((state) => {
        if (!can(role, 'pricing.view')) stop('forbidden');
        const waiting = waitingRates(state);
        return {
          ok: true,
          categories: state.silver.map((one) => ({
            waitingPaise: waiting.get(one.id) ?? null,
            id: one.id,
            name: one.name,
            ratePaisePerGram: one.ratePaisePerGram,
            version: one.version ?? 1,
            active: one.active,
            updatedAt: new Date(one.updatedAt ?? 0),
          })),
        };
      }),

    saveRates: (input) =>
      call(() => {
        if (!can(role, 'pricing.edit') || changeMode(role) !== 'apply') stop('forbidden');
        const rates = readProposed(input.rates);
        if (!rates.length) stop('invalid_details');
        return acts(input.token, 'rates.save', () => {
          const wanted = checkRates(read()!, rates);
          let saved = 0;
          const outcome = apply((state) => {
            const done = saveRates(state, role, wanted);
            if (done.ok) saved = done.saved!;
            return done;
          });
          return outcome.ok ? { ok: true as const, saved } : refusalOf(outcome.message);
        });
      }),

    review: (input) =>
      call((state) => {
        mayPrice();
        const rates = checkRates(state, readProposed(input?.proposed));
        return { ok: true, rows: reviewRows(withRates(state, rates)), gst: state.gst };
      }),

    publish: (input) =>
      call(() => {
        mayPrice();
        const mode = changeMode(role);
        if (mode === 'none') stop('forbidden');
        const { rows, batchId } = input;
        if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_PER_CALL) stop('invalid_details');
        const proposed = readProposed(input.proposed);
        if (batchId === undefined ? proposed.length > 0 : !batchId) stop('invalid_details');
        // The Owner saves rates with `saveRates`, before publishing.
        if (mode === 'apply' && proposed.length) stop('forbidden');
        return acts(input.token, 'prices.publish', () => {
          const state = read()!;
          const rates = checkRates(state, proposed);
          const batch = mode === 'request' && batchId ? { batchId, rates } : undefined;
          // As on the server: more or fewer silver types may join, sharing one, each at the same rate.
          const askedFor = batch ? state.rateRequests.filter((one) => one.batchId === batchId) : [];
          for (const asked of askedFor) {
            const sent = rates.get(asked.silverCategoryId);
            if (sent !== undefined && sent !== asked.ratePaisePerGram) stop('stale', OTHER_RATE_WAITING);
            // Asked of an older version of the category, so nothing may join it.
            const version = state.silver.find((one) => one.id === asked.silverCategoryId)?.version ?? 1;
            if (version !== asked.baseVersion) stop('stale', BATCH_DECIDED);
          }
          if (askedFor.length && !askedFor.some((asked) => rates.has(asked.silverCategoryId))) stop('invalid_details');
          const outcome = apply((current) => publishPrices(current, role, rows, batch));
          return outcome.ok ? { ok: true as const, ...outcome.publish! } : refusalOf(outcome.message);
        });
      }),

    pieceRate: () =>
      call((state) => {
        mayPrice();
        return {
          ok: true,
          rows: pieceRateRows(state),
          rounding: state.rounding,
          gst: state.gst,
          workedOut: state.products.filter((one) => one.state !== 'archived' && one.method === 'calculator').map((one) => one.id),
        };
      }),

    why: (input) =>
      call((state) => {
        mayPrice();
        const typed = typedPriceSchema.safeParse(input.typedPricePaise);
        if (!typed.success) stop('invalid_price');
        const rates = checkRates(state, readProposed(input.proposed));
        const found = findTarget(state, input.target) ?? stop('not_found');
        const problem = priceProblem(found.type, found.product);
        if (problem) stop(problem);
        const at = withRates(state, rates);
        const saved = found.own.price;
        // As publishing: a piece-rate price left out is the saved one.
        const chosen = typed.data ?? (found.product.method === 'piece_rate' ? saved?.beforeGstPaise : undefined);
        const priceInput = inputFor(at, found, chosen);
        const worked = workOutPrice(priceInput);
        const today = indiaDate(new Date());

        let tile = null;
        if (worked.ok) {
          // The shop's reading of a copy with this price saved, and the others at a proposed rate.
          const copy = structuredClone(at);
          const target = findTarget(copy, input.target)!;
          if (rates.has(target.product.silverCategoryId ?? '')) {
            const { sizes, pieces, tracking } = target.product;
            const waiting = new Set(copy.requests.map((one) => one.targetId));
            const others = [...(tracking === 'piece' ? [] : sizes), ...pieces.filter((one) => one.state === 'available' || one.state === 'waiting_price')];
            for (const own of others) {
              if (own.id === target.own.id || !own.price || own.price.handSet || waiting.has(own.id)) continue;
              const other = findTarget(copy, { type: 'sizeId' in own ? 'piece' : 'size', id: own.id })!;
              const otherInput = inputFor(copy, other);
              if (!reviewPrice(own.price, otherInput).listed) continue;
              const again = workOutPrice(otherInput);
              if (again.ok) own.price = again.price;
            }
          }
          applyPrice(copy, target, worked.price);
          tile = shown(copy, found.product.id, today);
        }

        return {
          ok: true,
          why: {
            ...sums(priceInput, explainPrice(calculatePrice(priceInput), missingFor(at, found))),
            was: saved && {
              finalPaise: saved.finalPaise,
              ratePaisePerGram: saved.input.method === 'calculator' ? (saved.input.ratePaisePerGram ?? null) : null,
            },
            // Practice keeps no History, so who typed a price and when are not known.
            typed: saved && (saved.handSet || saved.input.method === 'piece_rate') ? { paise: saved.beforeGstPaise, at: null, by: null } : null,
            offer: worked.ok ? offerFor(worked.price, offersOn(state, found), today) : null,
            tile,
          },
        };
      }),

    previewOffers: (input) =>
      call((state) => {
        mayPrice();
        const ids = input.productIds;
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_PER_CALL || new Set(ids).size !== ids.length) stop('invalid_details');
        const offer: Offer = { percentBasisPoints: input.percentBasisPoints, startsOn: input.startsOn ?? null, endsOn: input.endsOn ?? null };
        const today = indiaDate(new Date());
        const problem = checkOffer('product', offer, today);
        if (problem) stop(problem, problem === 'offer_dates_order' ? ENDS_BEFORE_IT_STARTS : undefined);
        const day = offer.startsOn !== null && offer.startsOn > today ? offer.startsOn : today;
        const rows = ids.map((id): OfferPreviewRow => previewRow(state, id, offer, today, day));
        const first = rows[0]!;
        const tile = first.offerFromPaise !== null ? shown(withOffer(state, first.productId, offer), first.productId, day) : null;
        return { ok: true, rows, tile };
      }),

    saveOffers: (input) =>
      call(() => {
        mayPrice();
        const mode = changeMode(role);
        if (mode === 'none') stop('forbidden');
        const items = readItems(input);
        return acts(input.token, 'offers.save', () => {
          const today = indiaDate(new Date());
          const problem = input.offer && checkOffer('product', input.offer, today);
          if (problem) stop(problem, problem === 'offer_dates_order' ? ENDS_BEFORE_IT_STARTS : undefined);
          const answer = transact(options, (start) => {
            let state = start;
            const skipped: SkippedOffer[] = [];
            let done = 0;
            let withdrawn = 0;
            for (const { target, expectedVersion } of items) {
              const outcome = saveOffer(state, role, { target, expectedVersion, offer: input.offer });
              if (!outcome.ok) {
                skipped.push({ target, name: nameOf(state, target), message: outcome.message });
                continue;
              }
              state = outcome.state;
              if (outcome.status === 'withdrawn') withdrawn += 1;
              else done += 1;
            }
            const how = mode === 'apply' ? ('applied' as const) : ('requested' as const);
            return { state, answer: { ok: true as const, mode: how, done, withdrawn, skipped } };
          });
          return answer ?? ended();
        });
      }),

    offers: () =>
      call((state) => {
        mayPrice();
        return { ok: true, ...listOffers(state, indiaDate(new Date())) };
      }),
  };

  function previewRow(state: PracticeProducts, productId: string, offer: Offer, today: string, day: string): OfferPreviewRow {
    const target = findOfferTarget(state, 'product', productId);
    if (!target) {
      return {
        productId,
        name: GONE,
        code: '',
        expectedVersion: 0,
        fromPaise: null,
        offerFromPaise: null,
        replaces: false,
        current: null,
        ownOffers: 0,
        refusal: MESSAGES.not_found,
      };
    }
    const { product } = target;
    const row = offerOf(state, 'product', productId);
    const inUse = row?.offer && hasOffer(row.offer) ? row.offer : null;
    const judged = offerRefusal(target, offer, today);
    const refused = judged ?? (inUse && isSameOffer(inUse, offer) ? { reason: 'nothing_changed' as const, message: undefined } : null);
    const price = shown(withOffer(state, productId, offer), productId, day)?.price ?? null;
    const runs = (type: 'size' | 'piece', id: string) => {
      const own = offerOf(state, type, id)?.offer;
      return !!own && hasOffer(own) && offerState(own, day) === 'running';
    };
    const ownOffers = product.sizes.filter(
      (size) =>
        runs('size', size.id) ||
        product.pieces.some(
          (piece) => piece.sizeId === size.id && (piece.state === 'available' || piece.state === 'waiting_price') && runs('piece', piece.id),
        ),
    ).length;
    return {
      productId,
      name: product.name,
      code: product.code,
      expectedVersion: row?.version ?? 0,
      fromPaise: price ? (price.wasPaise ?? price.paise) : null,
      offerFromPaise: price && !refused ? price.paise : null,
      replaces: inUse !== null,
      current: inUse ? offerState(inUse, today) : null,
      ownOffers,
      refusal: refused ? refuse(refused.reason, refused.message).message : null,
    };
  }
}

/** 1 to 200 different items; a size or piece only to end its offer. */
function readItems(input: SaveOffersInput): { target: OfferTarget; expectedVersion: number }[] {
  if (!Array.isArray(input?.items) || input.items.length < 1 || input.items.length > MAX_PER_CALL) stop('invalid_details');
  if (input.offer !== null && typeof input.offer !== 'object') stop(input.offer === undefined ? 'invalid_details' : 'invalid_offer_value');
  const items = input.items.map((item) => {
    const target: OfferTarget = 'target' in item ? item.target : { type: 'product', id: item.productId };
    if (!target?.id || (target.type !== 'product' && input.offer !== null)) stop('invalid_details');
    if (!Number.isSafeInteger(item.expectedVersion) || item.expectedVersion < 0) stop('invalid_details');
    return { target, expectedVersion: item.expectedVersion };
  });
  if (new Set(items.map(({ target }) => `${target.type}:${target.id}`)).size !== items.length) stop('invalid_details');
  return items;
}

/** "Size 12" and so on, as a list names what an offer is on. */
function nameOf(state: PracticeProducts, { type, id }: OfferTarget): string {
  const found = findOfferTarget(state, type, id);
  if (!found) return GONE;
  if (type === 'product') return found.product.name;
  return `${found.product.name}, ${targetLabel(state, { product: found.product, size: found.size!, piece: found.piece })}`;
}

/** Every offer, in the server's order, and how many new ones wait (see `listAllOffers`). */
function listOffers(state: PracticeProducts, today: string): { rows: OfferListRow[]; newWaiting: number } {
  const oldest = new Date(Date.parse(today) - ENDED_DAYS_SHOWN * 86_400_000).toISOString().slice(0, 10);
  const rows: OfferListRow[] = [];
  const products = [...state.products]
    .filter((one) => one.state !== 'archived')
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.code.localeCompare(b.code));
  for (const product of products) {
    const list = state.sizeLists.find((one) => one.id === product.sizeListId)?.values ?? [];
    const position = (id: string | null) => list.findIndex((value) => value.id === id);
    const targets: { target: OfferTarget; label: string }[] = [
      { target: { type: 'product', id: product.id }, label: 'Whole product' },
      ...[...product.sizes]
        .sort((a, b) => position(a.sizeValueId) - position(b.sizeValueId))
        .map((size) => {
          const value = list.find((one) => one.id === size.sizeValueId);
          return { target: { type: 'size' as const, id: size.id }, label: value ? `Size ${value.label}` : 'One size' };
        }),
      ...[...product.pieces]
        .filter((piece) => piece.state === 'waiting_price' || piece.state === 'available')
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((piece) => ({ target: { type: 'piece' as const, id: piece.id }, label: `Piece ${piece.code}` })),
    ];
    for (const { target, label } of targets) {
      const row = offerOf(state, target.type, target.id);
      const offer = row?.offer;
      if (!offer || !hasOffer(offer) || (offer.endsOn && offer.endsOn < oldest)) continue;
      rows.push({
        target,
        productId: product.id,
        code: product.code,
        name: product.name,
        label,
        offer: structuredClone(offer),
        state: offerState(offer, today),
        version: row.version,
        waiting: !!requestFor(state, target.type, target.id),
      });
    }
  }
  const onList = new Set(rows.filter((row) => row.state !== 'ended').map(({ target }) => `${target.type}:${target.id}`));
  // A request to end an offer adds none.
  const newWaiting = state.offerRequests.filter((one) => one.offer && !onList.has(`${one.type}:${one.targetId}`)).length;
  return { rows, newWaiting };
}
