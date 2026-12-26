/**
 * What select mode asks for. The real page fills it with the server (`real-list.tsx`); a list that
 * is given none has no Select. An offer takes at most 200 products in a call, so more are sent in
 * batches, each with its own token.
 */
import type { ThemeId } from '@argiva/design-tokens';
import type { OfferSheetProps, OfferSaved } from '../../../components/admin/price-sheets/offer-sheet';
import type { PricingResult } from '../../../lib/refusal-messages';
import type { OfferPreviewRow, SaveOffersInput } from '../../../server/admin/bulk-offers';
import type { ListQuery } from '../../../server/admin/product-list';
import type { TileFacts } from '../../../server/admin/why-price';

export const PER_CALL = 200;

export interface BulkDesk {
  /** Practice keeps its ticks apart from the real ones. */
  space: 'real' | 'practice';
  /** Whose ticks these are. */
  person: string;
  /** The shop's look, for the offer's tile. */
  lookId: ThemeId;
  /** The ids the list shows for this query, the first 200 of them, and how many there are. */
  matching: (query: ListQuery) => Promise<PricingResult<{ ids: string[]; total: number }>>;
  preview: (input: {
    productIds: string[];
    percentBasisPoints: number;
    startsOn: string | null;
    endsOn: string | null;
  }) => Promise<PricingResult<{ rows: OfferPreviewRow[]; tile: TileFacts | null }>>;
  /** As the sheet's, and with no offer to end what is there. */
  save: (input: SaveOffersInput) => ReturnType<OfferSheetProps['save']>;
  /** Opens Change many with these ticked; false when they could not be handed over. */
  changePrices: (productIds: string[]) => boolean;
}

const batches = <T>(all: T[]): T[][] =>
  Array.from({ length: Math.ceil(all.length / PER_CALL) }, (_, at) => all.slice(at * PER_CALL, (at + 1) * PER_CALL));

export async function previewAll(
  desk: BulkDesk,
  productIds: string[],
  offer: { percentBasisPoints: number; startsOn: string | null; endsOn: string | null },
): ReturnType<BulkDesk['preview']> {
  const rows: OfferPreviewRow[] = [];
  let tile: TileFacts | null = null;
  for (const [at, part] of batches(productIds).entries()) {
    const answer = await desk.preview({ productIds: part, ...offer });
    if (!answer.ok) return answer;
    rows.push(...answer.rows);
    if (at === 0) tile = answer.tile;
  }
  return { ok: true, rows, tile };
}

type Answer = Awaited<ReturnType<OfferSheetProps['save']>>;
/** `partial` is what went through before a batch failed. */
export type Sent = Answer & { partial?: { saved: OfferSaved; ids: string[] } };

/**
 * Sends in batches. `tokens` lives as long as the sheet, so that a retry sends each batch with the
 * token it had, and the server does not save it twice.
 */
export async function saveAll(
  desk: BulkDesk,
  { token, items, offer }: Parameters<OfferSheetProps['save']>[0],
  tokens: Map<string, string>,
  progress: (sent: number, of: number) => void,
): Promise<Sent> {
  const total: OfferSaved = { mode: 'applied', done: 0, withdrawn: 0, skipped: [] };
  const ids: string[] = [];
  let sent = 0;
  const partial = () => ({ saved: total, ids });
  for (const [at, part] of batches(items).entries()) {
    const key = `${token} ${at}`;
    const once = tokens.get(key) ?? (at === 0 ? token : crypto.randomUUID());
    tokens.set(key, once);
    if (items.length > PER_CALL) progress(sent + part.length, items.length);
    let answer: Answer;
    try {
      answer = await desk.save({ token: once, items: part, offer });
    } catch (error) {
      if (!sent) throw error;
      const message = 'No answer came for the rest, so some may have gone through. Try again; nothing is sent twice.';
      return { ok: false, reason: 'invalid_details', message, partial: partial() };
    }
    if (!answer.ok) return sent ? { ...answer, message: `The rest were not sent. ${answer.message}`, partial: partial() } : answer;
    sent += part.length;
    total.mode = answer.mode;
    total.done += answer.done;
    total.withdrawn += answer.withdrawn;
    total.skipped.push(...answer.skipped);
    const out = new Set(answer.skipped.map(({ target }) => target.id));
    ids.push(...part.map(({ productId }) => productId).filter((id) => !out.has(id)));
  }
  return { ok: true, ...total, partial: partial() };
}
