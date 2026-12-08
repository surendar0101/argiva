/**
 * What the admin says when it refuses a change. The services and the practice area both use these,
 * so practice refuses in the same words.
 */
import type { z } from 'zod';

export const MESSAGES = {
  forbidden: 'You do not have permission to do this.',
  charges_locked: 'Only the Owner or a Manager can change charges.',
  price_protected: 'This has a saved price, so only the Owner or a Manager can change it.',
  invalid_details: 'Some details are missing. Reload the page and try again.',
  invalid_name: 'Enter a name of up to 80 characters, with at least one letter or number.',
  duplicate_name: 'This name is already used. Choose a different name.',
  invalid_rate: 'Enter a silver rate per gram that is more than zero and not too large.',
  invalid_purity: 'Choose a purity from the list.',
  invalid_finish: 'Choose a finish from the list.',
  invalid_lines: 'Check the charges.',
  invalid_status: 'Choose whether this is active or deactivated.',
  invalid_rounding: 'Choose a rounding step and direction from the list.',
  invalid_gst: 'Choose whether GST is on or off.',
  invalid_gst_rate: 'Enter a GST rate from 0% to 40%.',
  invalid_gst_number: 'Enter a GST number of up to 20 characters.',
  gst_number_required: 'Enter your GST number before switching GST on.',
  invalid_note: 'Keep the note to 500 characters of ordinary text.',
  invalid_decision: 'Choose to approve or reject.',
  not_found: 'This could not be found. Reload the page and try again.',
  stale: 'This was changed after you opened it. Nothing was saved. Reload the page and try again.',
  nothing_changed: 'Nothing has changed, so there is nothing to save.',
  invalid_size_label: 'Enter each size in up to 30 characters, and no more than 100 sizes.',
  duplicate_label: 'This size is already in the list, possibly as a retired one. Each size can appear once.',
  invalid_code: 'Enter a product code of up to 30 characters, using letters A to Z, numbers and hyphens.',
  duplicate_code: 'This product code is already used. Choose a different code.',
  invalid_category: 'Choose a shop category from the list.',
  invalid_silver_category: 'Choose an active silver category.',
  invalid_text: 'Keep each text box to 4000 characters of ordinary text.',
  invalid_weight: 'Enter a shipping weight that is zero or more and not too large.',
  invalid_limit: 'Enter a low-stock limit that is a whole number, zero or more.',
  invalid_size_list: 'Choose a size list from the list, or one size.',
  invalid_occasions: 'Choose occasions from the list.',
  invalid_styles: 'Choose styles from the list.',
  structure_locked:
    'The way of tracking and of pricing can change only while the product is a draft with no pieces, stock or prices.',
  sizes_in_use: 'The size list cannot change while a size has pieces, stock or a price.',
  archived: 'This product is archived. Restore it before changing it.',
  invalid_sizes: "Choose sizes from this product's size list, each once. A product without a size list has one size.",
  size_in_use: 'A size with pieces or stock cannot be removed.',
  invalid_item_weight: 'Enter a weight above 0 and at most 100000 g, with up to 2 decimals.',
  invalid_quantity: 'Enter a quantity that is a whole number from 0 to 100000.',
  invalid_pieces: 'Enter either the weights of the new pieces or how many there are, from 1 to 100.',
  wrong_tracking: 'Pieces are for products tracked by piece, and quantities for products tracked by count.',
  invalid_move: 'A piece cannot be changed that way. Reload the page to see how it is now.',
  duplicate_piece_code: 'A piece code was taken at the same moment. Nothing was saved. Please try again.',
  invalid_price: 'Enter a price of more than zero rupees that is not too large.',
  no_price: 'A price cannot be worked out for this yet.',
  wrong_target: 'A calculator product tracked by piece is priced piece by piece, not by size.',
  already_decided: 'This request has already been approved or rejected.',
  superseded: 'This request was replaced or withdrawn by a newer change. Reload the page to see what is waiting now.',
  busy: 'Someone else changed this at the same moment. Please try again.',
  unavailable: 'Something went wrong and nothing was saved. Please try again.',
} as const;

/** Said with `nothing_changed` when the request still waiting for the item is someone else's. */
export const OTHERS_REQUEST_WAITING = `${MESSAGES.nothing_changed} Another request for this is still waiting for the Owner.`;

/** When approving a price request that no longer matches. */
export const STALE_PRICE_MESSAGE =
  'The price, or what it was worked out from (weight, silver rate, charges, rounding or GST), has changed since the request, so nothing was approved. Reject the request and ask for the price again.';

export const CHARGES_LOCKED_BY_CHANGES =
  'This product has charge changes, so only the Owner or a Manager can change its silver category or the way it is priced.';

const MAX_NAMED_PIECES = 3;
/** When a change would take away a charge that these pieces have changes of their own to. */
export const orphanedPieceChargesMessage = (codes: readonly string[]) => {
  const named = codes.slice(0, MAX_NAMED_PIECES).join(', ');
  const more = codes.length > MAX_NAMED_PIECES ? ` and ${codes.length - MAX_NAMED_PIECES} more` : '';
  return `Some pieces change a charge that this would take away: ${named}${more}. First open step 3, Price, set that charge back to “Keep as usual” for each of these pieces and save, then make this change.`;
};

/** Why no price can be worked out, and the way out, when a charge change names a charge that is gone. */
export const MISSING_PRODUCT_CHARGE =
  'This product changes a charge that is no longer in its silver category. Open step 3, Price, and under “Charges for this product” choose “Save charges”. Then work out the price again.';
export const missingPieceChargeMessage = (code: string) =>
  `Piece ${code} changes a charge that is no longer there. Open step 3, Price, open “Charges for ${code} only” and choose “Save charges for ${code}”. Then work out the price again.`;

export const COPY_SILVER_DEACTIVATED =
  'This product’s silver category is deactivated, so it cannot be copied. Activate it on Categories, or add a new product with an active one.';
export const COPY_CATEGORY_DEACTIVATED =
  'This product’s shop category is deactivated, so it cannot be copied. Add a new product in an active category.';

/** `label` is the size's, or null or missing for the one size. */
const named = (label: string | null | undefined) => (label ? `Size ${label}` : 'The one size');
export const sizeInUseMessage = (label: string | null | undefined) =>
  `${named(label)} has pieces or stock, so it cannot be removed.`;
export const pricedSizeMessage = (label: string | null | undefined) =>
  `${named(label)} has a saved price, so only the Owner or a Manager can remove it or change its weight.`;

export const SIZE_WEIGHTS_NOT_TAKEN = 'Only a calculator product counted by size takes a weight per size.';
export const WEIGHT_EACH_PIECE = 'Enter the weight of each piece: the price of a calculator piece is worked out from it.';
export const PRICED_PIECE_WEIGHT = 'This piece has a saved price, so only the Owner or a Manager can change its weight.';
export const NO_PIECE_CHARGES = 'A piece-rate piece has no charges to change.';
export const invalidLimitMessage = (max: number) => `Enter a low-stock limit that is a whole number from 0 to ${max}.`;

export type PricingRefusalReason = keyof typeof MESSAGES;
export type PricingRefusal = { ok: false; reason: PricingRefusalReason; message: string };
export type PricingResult<T extends object = object> = ({ ok: true } & T) | PricingRefusal;
export const refuse = (reason: PricingRefusalReason, message: string = MESSAGES[reason]): PricingRefusal => ({
  ok: false,
  reason,
  message,
});

/** The first problem Zod found, as a refusal naming the field. */
export function refusalFor(error: z.ZodError, reasons: Record<string, PricingRefusalReason>): PricingRefusal {
  const issue = error.issues[0];
  const [field, index] = issue?.path ?? [];
  const reason = reasons[String(field)];
  if (!issue || !reason) return refuse('invalid_details');
  // Text boxes share one reason, so the schema's own sentence says which box it was.
  if (reason === 'invalid_text') return refuse(reason, issue.message);
  if (reason !== 'invalid_lines') return refuse(reason);
  return refuse(reason, typeof index === 'number' ? `Charge ${index + 1}: ${issue.message}` : issue.message);
}
