/**
 * What select mode asks for. The real page fills it with the server (`real-list.tsx`); a list that
 * is given none has no Select. An offer takes at most 200 products in a call, so more are sent in
 * batches, each with its own token.
 */
import type { ThemeId } from '@argiva/design-tokens';
import type { OfferSheetProps, OfferSaved } from '../../../components/admin/price-sheets/offer-sheet';
import type { PricingResult } from '../../../lib/refusal-messages';
import type { OfferPreviewRow } from '../../../server/admin/bulk-offers';
import type { ListQuery } from '../../../server/admin/product-list';
import type { TileFacts } from '../../../server/admin/why-price';

export const PER_CALL = 200;

export interface BulkDesk {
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
  save: (input: {
    token: string;
    items: Parameters<OfferSheetProps['save']>[0]['items'];
    offer: Parameters<OfferSheetProps['save']>[0]['offer'] | null;
  }) => ReturnType<OfferSheetProps['save']>;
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

/**
 * Sends in batches. `tokens` lives as long as the sheet, so that a retry sends each batch with the
 * token it had, and the server does not save it twice.
 */
export async function saveAll(
  desk: BulkDesk,
  { token, items, offer }: Parameters<BulkDesk['save']>[0],
  tokens: Map<string, string>,
  progress: (sent: number, of: number) => void,
): ReturnType<BulkDesk['save']> {
  const total: OfferSaved = { mode: 'applied', done: 0, withdrawn: 0, skipped: [] };
  let sent = 0;
  for (const [at, part] of batches(items).entries()) {
    const key = `${token} ${at}`;
    const once = tokens.get(key) ?? (at === 0 ? token : crypto.randomUUID());
    tokens.set(key, once);
    if (items.length > PER_CALL) progress(sent + part.length, items.length);
    let answer: Awaited<ReturnType<BulkDesk['save']>>;
    try {
      answer = await desk.save({ token: once, items: part, offer });
    } catch (error) {
      if (!sent) throw error;
      return { ok: false, reason: 'invalid_details', message: `${sent} of ${items.length} were saved. The rest were not. Try again.` };
    }
    if (!answer.ok) {
      return sent ? { ...answer, message: `${sent} of ${items.length} were saved. The rest were not. ${answer.message}` } : answer;
    }
    sent += part.length;
    total.mode = answer.mode;
    total.done += answer.done;
    total.withdrawn += answer.withdrawn;
    total.skipped.push(...answer.skipped);
  }
  return { ok: true, ...total };
}
