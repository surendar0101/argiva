/**
 * Everything the price screens may ask for. The real page fills it with the server (`realDesk`),
 * Practice with its own store, so that no screen is built twice. Each call takes and gives what its
 * service does, without the viewer.
 */
import {
  offersAction,
  pieceRateAction,
  previewOffersAction,
  publishAction,
  reviewAction,
  saveOffersAction,
  saveRatesAction,
  silverRatesAction,
  whyAction,
} from '../../app/admin/(signed-in)/prices/actions';
import type { Viewer } from '../../server/auth/guard';
import type { listAllOffers, previewOffers, saveOffers } from '../../server/admin/bulk-offers';
import type { listCategories } from '../../server/admin/categories';
import type { listPieceRatePrices, listPriceReview, publishPrices } from '../../server/admin/price-review';
import type { saveRates } from '../../server/admin/rate-change';
import type { whyPrice } from '../../server/admin/why-price';

/** A service's call as the screen makes it: what is sent, and the answer. */
type Served<F extends (...args: never[]) => unknown> = (input: Parameters<F>[1]) => ReturnType<F>;
/** A service's call with nothing to send. */
type Read<F extends (...args: never[]) => unknown> = () => ReturnType<F>;

type Categories = Extract<Awaited<ReturnType<typeof listCategories>>, { ok: true }>['categories'];
export type SilverRate = Pick<Categories[number], 'id' | 'name' | 'ratePaisePerGram' | 'version' | 'active' | 'updatedAt'> & {
  /** A new rate waiting for the Owner, or null when none is. */
  waitingPaise?: number | null;
};

export interface PriceDesk {
  space: 'real' | 'practice';
  role: Viewer['role'];
  /** Who is signed in; kept ticks and typing are theirs alone. */
  person: string;
  saveRates: Served<typeof saveRates>;
  review: (input?: Parameters<typeof listPriceReview>[1]) => ReturnType<typeof listPriceReview>;
  publish: Served<typeof publishPrices>;
  why: Served<typeof whyPrice>;
  pieceRate: Read<typeof listPieceRatePrices>;
  previewOffers: Served<typeof previewOffers>;
  saveOffers: Served<typeof saveOffers>;
  offers: Read<typeof listAllOffers>;
  /** The silver categories, for the first step of a rate change. */
  silverRates: () => Promise<{ ok: true; categories: SilverRate[] } | Extract<Awaited<ReturnType<typeof listCategories>>, { ok: false }>>;
}

export function realDesk({ id, role }: { id: string; role: Viewer['role'] }): PriceDesk {
  return {
    space: 'real',
    role,
    person: id,
    saveRates: (input) => saveRatesAction(input, id),
    review: (input) => reviewAction(input, id),
    publish: (input) => publishAction(input, id),
    why: (input) => whyAction(input, id),
    pieceRate: () => pieceRateAction(id),
    previewOffers: (input) => previewOffersAction(input, id),
    saveOffers: (input) => saveOffersAction(input, id),
    offers: () => offersAction(id),
    silverRates: () => silverRatesAction(id),
  };
}
