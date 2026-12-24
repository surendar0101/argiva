'use server';

import { can, type AdminAction, type PieceState } from '@argiva/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { CodeState, PricingFormState } from '../../../../components/admin/form-state';
import { savedAnswer, unreadAnswer } from '../../../../lib/pricing-answer';
import { DETAILS_FIELDS, refusedAt, type RefusalFields } from '../../../../lib/product-answer';
import { keptOverrides } from '../../../../lib/product-charges';
import {
  readDetailsForm,
  readOfferForm,
  readOverridesForm,
  readPieceWeightForm,
  readPiecesForm,
  readPriceForm,
  readQuantityForm,
  readSizesForm,
} from '../../../../lib/product-form';
import { PIECE_STATE_LABELS } from '../../../../lib/product-labels';
import type { Viewer } from '../../../../server/auth/guard';
import { saveOffer } from '../../../../server/admin/offers';
import { openAdminAction, openAdminSave } from '../../../../server/admin/open-admin';
import { addPieces, movePiece, updatePiece } from '../../../../server/admin/pieces';
import { savePrice } from '../../../../server/admin/prices';
import { saveProductField, type FieldAnswer, type FieldSave } from '../../../../server/admin/product-fields';
import { getProduct } from '../../../../server/admin/product-reads';
import { archiveProduct, copyProduct, createProduct, restoreProduct, suggestProductCode, undoArchive, updateProduct } from '../../../../server/admin/products';
import { saveSizes, setQuantity } from '../../../../server/admin/stock';

/*
 * Every action asks the guard first, and each service checks the role again. A refusal never redraws
 * the screen, so nothing typed is lost.
 */

async function gated<T>(action: AdminAction, work: (viewer: Viewer) => Promise<T>): Promise<T | { status: 'error'; message: string }> {
  const gate = await openAdminAction(action);
  if (!gate.allowed) return { status: 'error', message: gate.message };
  return work(gate.viewer);
}

const redraw = () => revalidatePath('/admin', 'layout');

function saved(message: string, target?: { id: string; version: number }): PricingFormState {
  redraw();
  return { status: 'saved', message, ...(target ? { target } : {}) };
}

const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value : '';
};
const version = (data: FormData): number => Number(text(data, 'expectedVersion') || Number.NaN);

export async function saveDetailsAction(data: FormData): Promise<PricingFormState> {
  return gated('products.edit', async (viewer): Promise<PricingFormState> => {
    const read = readDetailsForm(data);
    if (!read.ok) return unreadAnswer(read);
    const { id, expectedVersion, ...draft } = read.input;
    if (id === undefined) {
      const created = await createProduct(viewer, draft);
      if (!created.ok) return refusedAt(created, DETAILS_FIELDS);
      redraw();
      redirect(`/admin/products/${created.id}/photos`);
      return { status: 'saved', message: 'Saved as a draft.' };
    }
    const current = await getProduct(viewer, id);
    if (!current.ok) return refusedAt(current);
    const result = await updateProduct(viewer, {
      ...draft,
      lineOverrides: keptOverrides(can(viewer.role, 'products.price'), current.product, draft),
      id,
      expectedVersion: expectedVersion!,
    });
    if (!result.ok) return refusedAt(result, DETAILS_FIELDS);
    return saved('Details saved.', { id: result.id, version: result.version });
  });
}

export async function suggestCodeAction(categoryId: string): Promise<CodeState> {
  return gated('products.edit', async (viewer): Promise<CodeState> => {
    if (!categoryId) return { status: 'error', message: 'Choose a shop category first.' };
    const result = await suggestProductCode(viewer, categoryId);
    return result.ok ? { status: 'code', code: result.code } : { status: 'error', message: result.message };
  });
}

export async function saveChargesAction(data: FormData): Promise<PricingFormState> {
  // Charges are for those who may set prices.
  return gated('products.price', async (viewer): Promise<PricingFormState> => {
    const read = readOverridesForm(data);
    if (!read.ok) return unreadAnswer(read);
    const current = await getProduct(viewer, text(data, 'productId'));
    if (!current.ok) return refusedAt(current);
    // Everything else is sent as it is now; the version on screen refuses the save if it has changed.
    const result = await updateProduct(viewer, { ...current.product, lineOverrides: read.input, expectedVersion: version(data) });
    if (!result.ok) return refusedAt(result);
    return saved('Charges saved. Saved prices do not change by themselves.');
  });
}

export async function saveSizesAction(data: FormData): Promise<PricingFormState> {
  return gated('products.edit', async (viewer): Promise<PricingFormState> => {
    const read = readSizesForm(data);
    if (!read.ok) return unreadAnswer(read);
    const result = await saveSizes(viewer, read.input);
    return result.ok ? saved('Sizes saved.') : refusedAt(result);
  });
}

export async function setQuantityAction(data: FormData): Promise<PricingFormState> {
  return gated('stock.edit', async (viewer): Promise<PricingFormState> => {
    const read = readQuantityForm(data);
    if (!read.ok) return unreadAnswer(read);
    const result = await setQuantity(viewer, read.input);
    return result.ok ? saved('Quantity saved.') : refusedAt(result, { invalid_quantity: 'quantity' });
  });
}

const PIECE_FIELDS: RefusalFields = { invalid_item_weight: 'weights' };

export async function addPiecesAction(data: FormData): Promise<PricingFormState> {
  return gated('stock.edit', async (viewer): Promise<PricingFormState> => {
    const read = readPiecesForm(data);
    if (!read.ok) return unreadAnswer(read);
    const result = await addPieces(viewer, read.input);
    if (!result.ok) return refusedAt(result, read.input.weights === undefined ? {} : PIECE_FIELDS);
    const { codes } = result;
    return saved(`Added ${codes.length} ${codes.length === 1 ? 'piece' : 'pieces'}: ${codes.join(', ')}.`);
  });
}

export async function movePieceAction(data: FormData): Promise<PricingFormState> {
  return gated('stock.edit', async (viewer): Promise<PricingFormState> => {
    const result = await movePiece(viewer, {
      pieceId: text(data, 'pieceId'),
      expectedVersion: version(data),
      to: text(data, 'to') as PieceState,
    });
    return result.ok ? saved(`Saved. The piece is now: ${PIECE_STATE_LABELS[result.state].toLowerCase()}.`) : refusedAt(result);
  });
}

export async function savePieceWeightAction(data: FormData): Promise<PricingFormState> {
  return gated('products.edit', async (viewer): Promise<PricingFormState> => {
    const read = readPieceWeightForm(data);
    if (!read.ok) return unreadAnswer(read);
    const result = await updatePiece(viewer, read.input);
    return result.ok ? saved('Piece saved.') : refusedAt(result, { invalid_item_weight: 'weight' });
  });
}

export async function savePieceChargesAction(data: FormData): Promise<PricingFormState> {
  return gated('products.price', async (viewer): Promise<PricingFormState> => {
    const read = readOverridesForm(data);
    if (!read.ok) return unreadAnswer(read);
    const result = await updatePiece(viewer, { pieceId: text(data, 'pieceId'), expectedVersion: version(data), lineOverrides: read.input });
    return result.ok ? saved('Charges saved for this piece.') : refusedAt(result);
  });
}

export async function savePriceAction(data: FormData): Promise<PricingFormState> {
  return gated('products.price', async (viewer): Promise<PricingFormState> => {
    const read = readPriceForm(data);
    if (!read.ok) return unreadAnswer(read);
    const result = await savePrice(viewer, read.input);
    if (!result.ok) return refusedAt(result, { invalid_price: 'price', no_price: 'price' });
    redraw();
    return savedAnswer(result);
  });
}

export async function saveOfferAction(data: FormData): Promise<PricingFormState> {
  return gated('products.price', async (viewer): Promise<PricingFormState> => {
    const read = readOfferForm(data);
    if (!read.ok) return unreadAnswer(read);
    const result = await saveOffer(viewer, read.input);
    if (!result.ok) {
      return refusedAt(result, {
        invalid_offer_value: 'value',
        offer_not_lower: 'value',
        offer_no_price: 'value',
        invalid_offer_dates: 'startsOn',
        offer_dates_order: 'endsOn',
        offer_ended: 'endsOn',
      });
    }
    redraw();
    return savedAnswer(result);
  });
}

export async function copyProductAction(data: FormData): Promise<PricingFormState> {
  return gated('products.edit', async (viewer): Promise<PricingFormState> => {
    const result = await copyProduct(viewer, text(data, 'id'), text(data, 'token'));
    if (!result.ok) return refusedAt(result);
    redraw();
    redirect(`/admin/products/${result.id}`);
    return { status: 'saved', message: 'Copied.' };
  });
}

export async function archiveProductAction(data: FormData): Promise<PricingFormState> {
  return gated('products.manage', async (viewer): Promise<PricingFormState> => {
    const result = await archiveProduct(viewer, { id: text(data, 'id'), expectedVersion: version(data) });
    return result.ok ? saved('Archived. It can be restored at any time.') : refusedAt(result);
  });
}

export async function restoreProductAction(data: FormData): Promise<PricingFormState> {
  return gated('products.manage', async (viewer): Promise<PricingFormState> => {
    const result = await restoreProduct(viewer, { id: text(data, 'id'), expectedVersion: version(data) });
    return result.ok ? saved('Restored as a draft.') : refusedAt(result);
  });
}

/**
 * One field, saved as the person types. It answers instead of redirecting (see `openAdminSave`).
 *
 * It refreshes nothing: redrawing the whole admin after every autosave would read every screen again
 * while the person types. The page refreshes on leaving, and the list when the person comes back.
 */
export async function saveFieldAction(input: FieldSave): Promise<FieldAnswer> {
  const gate = await openAdminSave('products.edit');
  if (!gate.allowed) return gate.answer;
  return saveProductField(gate.viewer, input);
}

export async function undoArchiveAction(data: FormData): Promise<PricingFormState> {
  return gated('products.manage', async (viewer): Promise<PricingFormState> => {
    const result = await undoArchive(viewer, { id: text(data, 'id'), expectedVersion: version(data) });
    if (!result.ok) return refusedAt(result);
    const draft = result.whyNotLive ? `Put back as a draft. ${result.whyNotLive}` : 'Put back as a draft.';
    return saved(result.state === 'published' ? 'Put back. It is live again.' : draft, {
      id: result.id,
      version: result.version,
    });
  });
}
