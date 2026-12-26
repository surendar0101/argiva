/**
 * What the admin says when it refuses a change. The services and the practice area both use these,
 * so practice refuses in the same words.
 */
import type { PublishItem } from '@argiva/domain';
import type { z } from 'zod';
import { MAX_PHOTO_BYTES, MAX_PHOTO_PIXELS, MAX_PHOTOS, UPLOAD_MINUTES } from './photo-files';

const MB = 1024 * 1024;

export const MESSAGES = {
  forbidden: 'You do not have permission to do this.',
  charges_locked: 'Only the Owner or a Manager can change charges.',
  price_protected: 'This has a saved price, so only the Owner can change it. Ask the Owner to make this change.',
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
  whatsapp_number_required: 'Enter the WhatsApp number first.',
  invalid_whatsapp_number: "That doesn't look like a phone number. Include all 10 digits.",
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
  archived: 'This product is archived. Bring it back before changing it.',
  not_ready: 'This product is not ready to publish.',
  undo_expired: 'It is too late to undo. Bring it back as a draft instead.',
  needed_while_published: 'A published product must keep what publishing needs. Unpublish it first, then make this change.',
  invalid_sizes: "Choose sizes from this product's size list, each once. A product without a size list has one size.",
  size_in_use: 'A size with pieces or stock cannot be removed.',
  invalid_item_weight: 'Enter a weight above 0 and at most 100000 g, with up to 2 decimals.',
  invalid_quantity: 'Enter a quantity that is a whole number from 0 to 100000.',
  invalid_pieces: 'Enter either the weights of the new pieces or how many there are, from 1 to 100.',
  wrong_tracking: 'Pieces are for products where each one is different, and quantities for products where all are the same.',
  invalid_move: 'A piece cannot be changed that way. Reload the page to see how it is now.',
  duplicate_piece_code: 'A piece code was taken at the same moment. Nothing was saved. Please try again.',
  invalid_price: 'Enter a price of more than zero rupees that is not too large.',
  no_price: 'A price cannot be worked out for this yet.',
  wrong_target: 'With a worked out price where each one is different, set the price on each piece, not on the size.',
  invalid_offer_value:
    'For a whole product, enter a percentage off from 0.01 to 99.99. For a size or a piece, enter an offer price of more than zero rupees that is not too large.',
  invalid_offer_dates: 'Enter real dates for when the offer starts and ends, or leave them empty.',
  offer_dates_order: 'The offer cannot end before it starts. Choose an end date on or after the start date.',
  offer_ended: 'The end date has already passed, so this offer would never run. Choose today or a later date, or leave it empty.',
  offer_not_lower: 'An offer must be lower than the normal price. Enter a lower price.',
  offer_no_price: 'There is no saved price to compare an offer with yet. Set a price first.',
  offer_closed: 'A sold or withdrawn piece cannot have an offer.',
  already_decided: 'This request has already been approved or rejected.',
  superseded: 'This request was replaced or withdrawn by a newer change. Reload the page to see what is waiting now.',
  other_person: 'Someone else is signed in on this device now, so nothing was saved.',
  signed_out: 'Your sign-in is no longer complete, so nothing was saved. Reload the page, sign in as it asks, and try again.',
  photos_off:
    'Photo uploads are switched off because photo storage is not set up on this site. Ask the Owner to finish the photo storage setup.',
  photo_type: 'Choose a JPEG, PNG or WebP photo. Other kinds of file, such as HEIC or PDF, cannot be used.',
  photo_too_large: `Choose a photo of up to ${MAX_PHOTO_BYTES / MB} MB.`,
  photo_too_many_pixels: `This photo is too large in pixels. Choose one of at most ${MAX_PHOTO_PIXELS / 1_000_000} megapixels.`,
  photo_unreadable: 'This photo could not be read and may be damaged. Choose another.',
  too_many_photos: `A product, and each piece, can have up to ${MAX_PHOTOS} photos. Remove one before adding another. A photo whose upload did not finish also holds a place, for up to ${UPLOAD_MINUTES} minutes.`,
  upload_failed: 'The photo did not upload completely. Please choose it again.',
  upload_expired: 'This upload took too long and has run out. Please choose the photo again.',
  too_many_requests: 'Too many photos were sent in a short time. Wait a few minutes and try again.',
  sample_photo: 'Replace the sample photos before publishing.',
  invalid_alt: 'Enter a description of 1 to 200 characters of ordinary text.',
  busy: 'Someone else changed this at the same moment. Please try again.',
  unavailable: 'Something went wrong and nothing was saved. Please try again.',
} as const;

/** Said with `nothing_changed` when the request still waiting for the item is someone else's. */
export const OTHERS_REQUEST_WAITING = `${MESSAGES.nothing_changed} Another request for this is still waiting for the Owner.`;

/** Said with `nothing_changed` when the Manager's own request, with these very amounts, is still waiting. */
export const OWN_REQUEST_WAITING = `${MESSAGES.nothing_changed} Your request with this price is already waiting for the Owner.`;

/** Said with `busy` when other photos are being processed. */
export const PHOTOS_BUSY = 'Other photos are being processed right now. Please try again in a moment.';

/** When approving a price request that no longer matches. */
export const STALE_PRICE_MESSAGE =
  'The price, or what it was worked out from (weight, silver rate, charges, rounding or GST), has changed since the request, so nothing was approved. Reject the request and ask for the price again.';

/** When approving an offer request that was made against an offer that has since changed. */
export const STALE_OFFER_MESSAGE =
  'The offer was changed after the request was made, so nothing was approved. Reject the request and ask for the offer again.';

/** The offer is not lower than the price it must stay under. `normal` is that price, already written out. */
export const notLowerMessage = (normal: string) => `An offer must be lower than the normal price of ${normal}. Enter a lower price.`;

/** When a ticked piece was sold or withdrawn while a list of prices was open. */
export const NO_LONGER_FOR_SALE = 'This piece is no longer for sale, so its price was not changed.';

/** When a price in a list no longer matches what the person saw. */
export const PRICE_CHANGED_MESSAGE = 'This price changed while you were looking. Review it again.';

/** When a price is not the one the person publishing was looking at. */
export const PRICES_CHANGED = 'The price changed, so nothing was published. Check it, then publish again.';

/** When someone who may not clear prices changes the weight of a size that a price is waiting for. */
export const SIZE_PRICE_WAITING =
  'A price for this size is waiting for the Owner, and it was worked out from this weight. Ask the Owner to decide it, then change the weight.';

export const CHARGES_LOCKED_BY_CHANGES =
  'This product has charge changes, so only the Owner or a Manager can change its silver category or the way it is priced.';

const MAX_NAMED_PIECES = 3;
/** When a change would take away a charge that these pieces have changes of their own to. */
export const orphanedPieceChargesMessage = (codes: readonly string[]) => {
  const named = codes.slice(0, MAX_NAMED_PIECES).join(', ');
  const more = codes.length > MAX_NAMED_PIECES ? ` and ${codes.length - MAX_NAMED_PIECES} more` : '';
  return `Some pieces change a charge that this would take away: ${named}${more}. First open Offers and charges, set that charge back to “Keep as usual” for each of these pieces and save, then make this change. If a piece has a saved price, ask the Owner to do this.`;
};

/** Why no price can be worked out, and the way out, when a charge change names a charge that is gone. */
export const MISSING_PRODUCT_CHARGE =
  'This product changes a charge that is no longer in its silver category. Open Offers and charges, and under “Charges for this product” choose “Save charges”. Then work out the price again.';
export const missingPieceChargeMessage = (code: string) =>
  `Piece ${code} changes a charge that is no longer there. Open Offers and charges, open “Charges for ${code} only” and choose “Save charges for ${code}”. Then work out the price again. If the piece has a saved price, ask the Owner to do this.`;

export const COPY_SILVER_DEACTIVATED =
  'This product’s silver category is deactivated, so it cannot be copied. Activate it on Categories, or add a new product with an active one.';
export const COPY_CATEGORY_DEACTIVATED =
  'This product’s shop category is deactivated, so it cannot be copied. Add a new product in an active category.';

export const PUBLISH_SILVER_DEACTIVATED =
  'This product’s silver category is deactivated, so it cannot be published. Activate it on Categories, or choose an active one under Basics.';
export const PUBLISH_CATEGORY_DEACTIVATED =
  'This product’s shop category is deactivated, so it cannot be published. Choose an active category under Basics.';

/** What publishing requires, as said in a sentence. */
const PUBLISH_ITEM_NAMES: Record<PublishItem, string> = {
  name: 'a name',
  code: 'a product code',
  category: 'a shop category',
  photo: 'at least one product photo',
  silver: 'the silver details',
  description: 'a description',
  care: 'care instructions',
  priced_stock: 'at least one size with an approved price (if all are the same) or at least one available piece (if each one is different)',
};

export const notReadyMessage = (missing: readonly PublishItem[]) =>
  `This product cannot be published yet. It still needs: ${missing.map((item) => PUBLISH_ITEM_NAMES[item]).join('; ')}.`;

/** When a change would take these from a published product. */
export const neededWhilePublishedMessage = (lost: readonly PublishItem[]) => {
  const named = lost.map((item) => PUBLISH_ITEM_NAMES[item].replace(/^a /, 'its ')).join(' and ');
  return `A published product must keep ${named}. Unpublish it first, then make this change.`;
};

/** The same rule as a field save says it: the screen keeps what was typed beside these words. */
export const liveProductNeedsMessage = (lost: readonly PublishItem[]) =>
  `A live product needs ${lost.map((item) => PUBLISH_ITEM_NAMES[item]).join(' and ')}.`;

/** `label` is the size's, or null or missing for the one size. */
const named = (label: string | null | undefined) => (label ? `Size ${label}` : 'The one size');
export const sizeInUseMessage = (label: string | null | undefined) =>
  `${named(label)} has pieces or stock, so it cannot be removed.`;

/** A Manager's batch that can take no more. */
export const BATCH_DECIDED = 'These prices were already decided or replaced. Start again.';
/** A later send into a batch named another rate, say because the answer to an earlier send was lost. */
export const OTHER_RATE_WAITING = 'A different rate is already waiting from an earlier send. Check the prices and send again.';
export const SIZE_WEIGHTS_NOT_TAKEN = 'A weight per size is only for a worked out price where all are the same.';
export const WEIGHT_EACH_PIECE = 'Enter the weight of each piece: its worked out price comes from it.';
/** A piece-rate piece keeps its price when reweighed, so this one is open to a Manager. */
export const PRICED_PIECE_WEIGHT = 'This piece has a saved price, so only the Owner or a Manager can change its weight.';
export const NO_PIECE_CHARGES = 'A piece with a price typed by hand has no charges to change.';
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
