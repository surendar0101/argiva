/**
 * Practice size lists, occasions, styles and products: creating, changing, copying, archiving and
 * restoring. What may be saved is read with the real screens' own rules (lib/product-schema.ts).
 */
import {
  can,
  canonical,
  codeInitials,
  copyName,
  freeProductCode,
  isSizeInUse,
  losesCharges,
  lostForPublishing,
  mayEditDetails,
  planSizeValues,
  priceProblem,
  structureLocked,
} from '@argiva/domain';
import { MAX_NAME_LENGTH } from '../../../../lib/pricing-limits';
import {
  parseDraft,
  settleReferences,
  sizeListSchema,
  tagSchema,
  type ProductDetails,
  type ProductDraft,
  type SizeListInput,
  type TagInput,
} from '../../../../lib/product-schema';
import { orphanedPieces } from '../../../../lib/product-charges';
import {
  CHARGES_LOCKED_BY_CHANGES,
  COPY_CATEGORY_DEACTIVATED,
  COPY_SILVER_DEACTIVATED,
  neededWhilePublishedMessage,
  orphanedPieceChargesMessage,
  refusalFor,
} from '../../../../lib/refusal-messages';
import type { TagKind } from '../../../../server/admin/lists';
import { change, dropOfferRequests, dropRequests, findProduct, isNameTaken, newId, openProduct, refused, stop, targetIdsOf, touch } from './change';
import { removeSizeOffers } from './offer-actions';
import { sampleProducts } from './samples';
import type { Outcome, PracticeProduct, PracticeProducts, TryAs } from './types';

export type SaveListInput = { kind: 'size_list'; list: SizeListInput } | { kind: TagKind; tag: TagInput };

function saveSizeList(state: PracticeProducts, tryAs: TryAs, input: SizeListInput): Outcome {
  if (!can(tryAs, 'lists.manage')) return refused('forbidden');
  const parsed = sizeListSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: refusalFor(parsed.error, { name: 'invalid_name', values: 'invalid_size_label' }).message };
  }
  const { id, name, values } = parsed.data;
  return change(state, tryAs, 'lists.manage', (next) => {
    const current = id === undefined ? undefined : (next.sizeLists.find((list) => list.id === id) ?? stop('not_found'));
    const used = new Set(next.products.flatMap((one) => one.sizes.map((size) => size.sizeValueId ?? '')));
    const plan = planSizeValues(current?.values ?? [], values, used);
    if (!plan.ok) stop(plan.reason);
    const saved = {
      id: current?.id ?? newId(),
      name,
      values: plan.final.map((value) => ({ id: value.id ?? newId(), label: value.label, retired: value.retired })),
    };
    const describe = (list: { name: string; values: { label: string; retired: boolean }[] }) =>
      canonical({ name: list.name, values: list.values.map((one) => ({ label: one.label, retired: one.retired })) });
    if (current && describe(current) === describe(saved) && !plan.removed.length) stop('nothing_changed');
    if (isNameTaken(next.sizeLists, name, saved.id)) stop('duplicate_name');
    next.sizeLists = current ? next.sizeLists.map((list) => (list === current ? saved : list)) : [...next.sizeLists, saved];
    return { id: saved.id };
  });
}

function saveTag(state: PracticeProducts, tryAs: TryAs, kind: TagKind, input: TagInput): Outcome {
  if (!can(tryAs, 'lists.manage')) return refused('forbidden');
  const parsed = tagSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: refusalFor(parsed.error, { name: 'invalid_name', retired: 'invalid_status' }).message };
  }
  const { id, name, retired } = parsed.data;
  return change(state, tryAs, 'lists.manage', (next) => {
    const list = kind === 'occasion' ? next.occasions : next.styles;
    const current = id === undefined ? undefined : (list.find((tag) => tag.id === id) ?? stop('not_found'));
    if (current && current.name === name && current.retired === retired) stop('nothing_changed');
    if (isNameTaken(list, name, current?.id)) stop('duplicate_name');
    const saved = { id: current?.id ?? newId(), name, retired };
    if (current) Object.assign(current, saved);
    else list.push(saved);
    return { id: saved.id };
  });
}

/** Creates (no `id`) or changes a size list, an occasion or a style. */
export function saveList(state: PracticeProducts, tryAs: TryAs, input: SaveListInput): Outcome {
  return input.kind === 'size_list'
    ? saveSizeList(state, tryAs, input.list)
    : saveTag(state, tryAs, input.kind, input.tag);
}

/** The product's details alone, as the real service stores them. */
function detailsOf(product: PracticeProduct): ProductDetails {
  const parsed = parseDraft(product);
  return parsed.ok ? parsed.details : stop('invalid_details');
}

function checked(state: PracticeProducts, next: ProductDetails, current: ProductDetails | null): ProductDetails {
  const settled = settleReferences(next, current, {
    category: state.categories.find((one) => one.id === next.categoryId),
    silver: state.silver.find((one) => one.id === next.silverCategoryId),
    sizeList: state.sizeLists.some((one) => one.id === next.sizeListId),
    occasions: state.occasions.filter((one) => next.occasionIds.includes(one.id)),
    styles: state.styles.filter((one) => next.styleIds.includes(one.id)),
  });
  if (!settled.ok) stop(settled.reason, settled.message);
  return settled.details;
}

function checkCodeFree(state: PracticeProducts, code: string, exceptId?: string): void {
  if (state.products.some((one) => one.id !== exceptId && one.code === code)) stop('duplicate_code');
}

function freeCode(state: PracticeProducts, categoryId: string): string {
  const category = state.categories.find((one) => one.id === categoryId) ?? stop('invalid_category');
  return freeProductCode(
    codeInitials(category.name),
    state.products.map((one) => one.code),
  );
}

export function suggestCode(state: PracticeProducts, categoryId: string): string | null {
  return state.categories.some((one) => one.id === categoryId) ? freeCode(state, categoryId) : null;
}

function checkPieceChargesKept(state: PracticeProducts, product: PracticeProduct, current: ProductDetails, next: ProductDetails) {
  if (current.method !== 'calculator') return;
  const chargesOf = (details: ProductDetails) => ({
    lines: state.silver.find((one) => one.id === details.silverCategoryId)?.lines ?? [],
    overrides: details.lineOverrides,
  });
  const codes = orphanedPieces(chargesOf(current), chargesOf(next), product.pieces);
  if (codes.length) stop('invalid_lines', orphanedPieceChargesMessage(codes));
}

function update(state: PracticeProducts, tryAs: TryAs, id: string, parsed: ProductDetails, needs = neededWhilePublishedMessage): void {
  const product = openProduct(state, id);
  if (!mayEditDetails(tryAs, product.state)) stop('forbidden');
  const current = detailsOf(product);
  const sizesInUse = product.sizes.some((size) => isSizeInUse({ quantity: size.quantity, priced: size.price !== null }));
  const restructured = current.tracking !== parsed.tracking || current.method !== parsed.method;
  if (restructured && structureLocked(product.state, product.pieces.length, sizesInUse)) stop('structure_locked');
  let wanted = parsed;
  if (!can(tryAs, 'products.price')) {
    const pieceCharges = product.pieces.map((piece) => piece.lineOverrides);
    if (losesCharges(current, wanted, pieceCharges)) stop('charges_locked', CHARGES_LOCKED_BY_CHANGES);
    wanted = { ...wanted, lineOverrides: current.lineOverrides };
  }
  const details = checked(state, wanted, current);
  if (canonical(current) === canonical(details)) stop('nothing_changed');
  if (product.state === 'published') {
    // The details alone: saving them cannot take away photos, prices or stock.
    const lost = lostForPublishing(
      { ...current, photos: [], sizes: [], pieces: [] },
      { ...details, photos: [], sizes: [], pieces: [] },
    );
    if (lost.length) stop('needed_while_published', needs(lost));
  }
  checkPieceChargesKept(state, product, current, details);
  checkCodeFree(state, details.code, id);
  // Size rows belong to one size list (or to "one size"), so changing the list removes them.
  if (current.sizeListId !== details.sizeListId) {
    if (product.pieces.length > 0 || sizesInUse) stop('sizes_in_use');
    dropRequests(state, targetIdsOf(product));
    product.sizes = [];
  }
  // A waiting price was worked out the old way, and a size weight belongs to the old way too.
  if (restructured) {
    dropRequests(state, targetIdsOf(product));
    // A size that can no longer be priced can no longer have an offer.
    if (priceProblem('size', { state: product.state, method: details.method, tracking: details.tracking })) {
      removeSizeOffers(state, product);
    }
    product.sizes = product.sizes.map((size) => ({ ...size, weightCentigrams: null }));
  }
  Object.assign(product, details);
  touch(product);
}

const blank = (details: ProductDetails, id: string): PracticeProduct => {
  const now = new Date().toISOString();
  return { ...details, id, state: 'draft', nextPieceNumber: 1, createdAt: now, updatedAt: now, sizes: [], pieces: [], photos: [] };
};

/** Creates (no `id`) a draft, or replaces a product's details. Anything left out is cleared. */
export function saveProduct(
  state: PracticeProducts,
  tryAs: TryAs,
  input: ProductDraft & { id?: string | undefined },
  /** What is said when a published product would lose what it needs. */
  needs?: typeof neededWhilePublishedMessage,
): Outcome {
  if (!can(tryAs, 'products.edit')) return refused('forbidden');
  const parsed = parseDraft(input);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  return change(state, tryAs, 'products.edit', (next) => {
    if (input.id !== undefined) {
      update(next, tryAs, input.id, parsed.details, needs);
      return { id: input.id };
    }
    const wanted = can(tryAs, 'products.price') ? parsed.details : { ...parsed.details, lineOverrides: [] };
    const details = checked(next, wanted, null);
    checkCodeFree(next, details.code);
    const id = newId();
    next.products.push(blank(details, id));
    return { id };
  });
}

/** A new draft with the same details, sizes (with weights) and charges: no prices, stock or pieces. */
export function copyProduct(state: PracticeProducts, tryAs: TryAs, { productId }: { productId: string }): Outcome {
  return change(state, tryAs, 'products.edit', (next) => {
    const source = findProduct(next, productId);
    const details = detailsOf(source);
    if (!next.categories.find((one) => one.id === details.categoryId)?.active) stop('invalid_category', COPY_CATEGORY_DEACTIVATED);
    if (details.silverCategoryId && !next.silver.find((one) => one.id === details.silverCategoryId)?.active) {
      stop('invalid_silver_category', COPY_SILVER_DEACTIVATED);
    }
    const id = newId();
    const copy = blank(
      { ...details, code: freeCode(next, source.categoryId), name: copyName(source.name, MAX_NAME_LENGTH) },
      id,
    );
    copy.sizes = source.sizes.map(({ sizeValueId, weightCentigrams }) => ({
      id: newId(),
      sizeValueId,
      weightCentigrams,
      quantity: 0,
      price: null,
      priceVersion: 1,
    }));
    next.products.push(copy);
    return { id };
  });
}

/** Archives, or with `restore` brings back as a draft. */
export function archive(
  state: PracticeProducts,
  tryAs: TryAs,
  { productId, restore = false }: { productId: string; restore?: boolean },
): Outcome {
  return change(state, tryAs, 'products.manage', (next) => {
    const product = findProduct(next, productId);
    if ((product.state === 'archived') !== restore) stop('nothing_changed');
    // No price can be set on an archived product, so none is left waiting.
    if (!restore) {
      dropRequests(next, targetIdsOf(product));
      dropOfferRequests(next, [product.id, ...targetIdsOf(product)]);
    }
    product.state = restore ? 'draft' : 'archived';
    touch(product);
  });
}

/** The samples again. Any role may; `resetProducts` also clears what is stored. */
export const reset: (state: PracticeProducts, tryAs: TryAs) => Outcome = () => ({ ok: true, state: sampleProducts() });
