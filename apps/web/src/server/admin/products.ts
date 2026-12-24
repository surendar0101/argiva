import {
  catalogPieces,
  catalogProductOccasions,
  catalogProducts,
  catalogProductSizes,
  catalogProductStyles,
  categories,
  silverCategories,
} from '@argiva/db';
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
  priceProblem,
  structureLocked,
  type PricingMethod,
  type ProductState,
  type PublishItem,
  type PublishView,
  type Tracking,
} from '@argiva/domain';
import { and, eq, ilike, isNotNull, ne, sql } from 'drizzle-orm';
import { MAX_NAME_LENGTH } from '../../lib/pricing-limits';
import { orphanedPieces } from '../../lib/product-charges';
import {
  CHARGES_LOCKED_BY_CHANGES,
  COPY_CATEGORY_DEACTIVATED,
  COPY_SILVER_DEACTIVATED,
  neededWhilePublishedMessage,
  orphanedPieceChargesMessage,
} from '../../lib/refusal-messages';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditTransaction } from './audit';
import {
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingResult,
} from './pricing-shared';
import { removeSizeOffers } from './offers';
import { checkReferences, parseDraft, type ProductDetails, type ProductDraft } from './product-draft';
import { detailsOf, findRow, type Row } from './product-reads';
import { once } from './once';
import { goLiveProblem } from './publishing';
import { bumpProduct, removeSizes, supersedePriceRequests } from './product-writes';

/**
 * Creating, changing, copying and archiving products. Reading them is in product-reads.ts. Sizes,
 * and stock are changed in stock.ts, pieces in pieces.ts and prices in prices.ts.
 *
 * A calculator product takes purity and finish from its silver category and stores none of its own;
 * a piece-rate product stores them and has no silver category or charge changes. References retired
 * after they were chosen are kept; only a newly chosen one must be in use. Products are archived,
 * never deleted, and an archived one is restored (as a draft) before it is edited. Publishing is in
 * publishing.ts; a published product cannot be saved without what publishing needs.
 *
 * Charges are the Owner's and Managers' (those who may set prices): what anyone else sends is ignored
 * and the stored ones are kept, and a change of method or silver category that would drop or orphan
 * charge changes is refused to them. Nobody may take away a charge that a piece still for sale or
 * waiting for a price has changes of its own to: it could then not be priced.
 */

export type UpdateProductInput = ProductDraft & { id: string; expectedVersion: number };
export interface ProductTarget {
  id: string;
  expectedVersion: number;
}

async function checkCodeFree(tx: AuditTransaction, code: string, exceptId: string | null): Promise<void> {
  const same = eq(sql`upper(${catalogProducts.code})`, code);
  const [clash] = await tx
    .select({ id: catalogProducts.id })
    .from(catalogProducts)
    .where(exceptId ? and(same, ne(catalogProducts.id, exceptId)) : same)
    .limit(1);
  if (clash) stop('duplicate_code');
}

async function writeTags(tx: AuditTransaction, productId: string, details: ProductDetails): Promise<void> {
  await tx.delete(catalogProductOccasions).where(eq(catalogProductOccasions.productId, productId));
  await tx.delete(catalogProductStyles).where(eq(catalogProductStyles.productId, productId));
  if (details.occasionIds.length) {
    await tx.insert(catalogProductOccasions).values(details.occasionIds.map((occasionId) => ({ productId, occasionId })));
  }
  if (details.styleIds.length) {
    await tx.insert(catalogProductStyles).values(details.styleIds.map((styleId) => ({ productId, styleId })));
  }
}

/** The product's own columns; occasions and styles live in their own tables. */
function columns(details: ProductDetails) {
  const own: Omit<ProductDetails, 'occasionIds' | 'styleIds'> & Partial<Pick<ProductDetails, 'occasionIds' | 'styleIds'>> = {
    ...details,
  };
  delete own.occasionIds;
  delete own.styleIds;
  return own;
}

async function insertProduct(
  tx: AuditTransaction,
  details: ProductDetails,
  actorId: string,
): Promise<{ id: string; version: number }> {
  const [row] = await tx
    .insert(catalogProducts)
    .values({ ...columns(details), updatedBy: actorId })
    .returning({ id: catalogProducts.id, version: catalogProducts.version });
  await writeTags(tx, row!.id, details);
  return row!;
}

/** Stops a new silver category, or new charge changes, that would orphan a piece's own changes. */
async function checkPieceChargesKept(tx: AuditTransaction, productId: string, current: ProductDetails, next: ProductDetails) {
  if (current.method !== 'calculator') return;
  const pieces = await tx.select().from(catalogPieces).where(eq(catalogPieces.productId, productId));
  const chargesOf = async (details: ProductDetails) => {
    const [silver] = details.silverCategoryId
      ? await tx.select({ lines: silverCategories.lines }).from(silverCategories).where(eq(silverCategories.id, details.silverCategoryId))
      : [];
    return { lines: silver?.lines ?? [], overrides: details.lineOverrides };
  };
  const codes = orphanedPieces(await chargesOf(current), await chargesOf(next), pieces);
  if (codes.length) stop('invalid_lines', orphanedPieceChargesMessage(codes));
}

type Saved = PricingResult<{ id: string; version: number }>;

/** The details alone: a save of them cannot take away photos, prices or stock publishing counts. */
const detailsView = (details: ProductDetails): PublishView => ({ ...details, photos: [], sizes: [], pieces: [] });

/** Creates a draft product. */
export async function createProduct(viewer: Viewer, input: ProductDraft, deps: PricingDeps = defaultDeps()): Promise<Saved> {
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  const parsed = parseDraft(input);
  if (!parsed.ok) return parsed;
  return inTransaction<Saved>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.edit');
    await takePricingLock(tx);
    return { ok: true, ...(await insertDraft(tx, actor, parsed.details)) };
  });
}

/**
 * A new draft product, checked and recorded, inside the caller's transaction, which holds the pricing
 * lock: for `createProduct` and Quick add (quick-add.ts). `parsed` is as `parseDraft` gives it.
 */
export async function insertDraft(
  tx: AuditTransaction,
  actor: { id: string; role: string },
  parsed: ProductDetails,
): Promise<{ id: string; version: number }> {
  const wanted = can(actor.role, 'products.price') ? parsed : { ...parsed, lineOverrides: [] };
  const details = await checkReferences(tx, wanted, null);
  await checkCodeFree(tx, details.code, null);
  const created = await insertProduct(tx, details, actor.id);
  await recordAudit(tx, {
    userId: actor.id,
    action: 'product.saved',
    entityType: 'product',
    entityId: created.id,
    details: { created: true, version: created.version, from: null, to: canonical(details) },
  });
  return created;
}

/** Replaces a product's details. Anything left out of the draft is cleared. */
export async function updateProduct(
  viewer: Viewer,
  input: UpdateProductInput,
  deps: PricingDeps = defaultDeps(),
): Promise<Saved> {
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  const parsed = parseDraft(input);
  if (!parsed.ok) return parsed;
  const { id, expectedVersion } = input;
  if (!isId(id)) return refuse('not_found');
  if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');

  return inTransaction<Saved>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.edit');
    await takePricingLock(tx);
    const row = await findRow(tx, id);
    if (row.state === 'archived') stop('archived');
    if (!mayEditDetails(actor.role, row.state)) stop('forbidden');
    if (row.version !== expectedVersion) stop('stale');
    const current = await detailsOf(tx, row);
    const version = await applyDetails(tx, actor, row, current, parsed.details, neededWhilePublishedMessage);
    if (version === null) stop('nothing_changed');
    return { ok: true, id, version };
  });
}

/**
 * Everything a change of details is checked for, and the write of it: for a full save here and a
 * field save (product-fields.ts), so the two cannot differ. The caller holds the pricing lock and
 * has checked that this person may edit the product as it is. `next` is as `parseDraft` gives it.
 * Returns the new version, or null when nothing would change and nothing was written.
 */
export async function applyDetails(
  tx: AuditTransaction,
  actor: { id: string; role: string },
  row: Row,
  current: ProductDetails,
  next: ProductDetails,
  neededMessage: (lost: PublishItem[]) => string,
): Promise<number | null> {
  const id = row.id;
  const pieceCount = await tx.$count(catalogPieces, eq(catalogPieces.productId, id));
  const sizes = await tx.select().from(catalogProductSizes).where(eq(catalogProductSizes.productId, id));
  const sizesInUse = sizes.some((size) => isSizeInUse({ quantity: size.quantity, priced: size.priceInput !== null }));
  const restructured = current.tracking !== next.tracking || current.method !== next.method;
  if (restructured && structureLocked(row.state, pieceCount, sizesInUse)) stop('structure_locked');
  let wanted = next;
  if (!can(actor.role, 'products.price')) {
    const rows = await tx.select({ changes: catalogPieces.lineOverrides }).from(catalogPieces).where(eq(catalogPieces.productId, id));
    if (losesCharges(current, wanted, rows.map((item) => item.changes))) stop('charges_locked', CHARGES_LOCKED_BY_CHANGES);
    wanted = { ...wanted, lineOverrides: current.lineOverrides };
  }
  const details = await checkReferences(tx, wanted, current);
  if (canonical(current) === canonical(details)) return null;
  if (row.state === 'published') {
    const lost = lostForPublishing(detailsView(current), detailsView(details));
    if (lost.length) stop('needed_while_published', neededMessage(lost));
  }
  await checkPieceChargesKept(tx, id, current, details);
  await checkCodeFree(tx, details.code, id);
  let removedSizes = 0;
  // Size rows belong to one size list (or to "one size"), so changing the list removes them.
  if (current.sizeListId !== details.sizeListId) {
    if (pieceCount > 0 || sizesInUse) stop('sizes_in_use');
    removedSizes = sizes.length;
    await removeSizes(tx, sizes.map((size) => size.id), actor.id);
  }
  if (restructured) await restructure(tx, id, { state: row.state, method: details.method, tracking: details.tracking }, actor.id);
  const version = await bumpProduct(tx, row, columns(details), actor.id);
  await writeTags(tx, id, details);
  await recordAudit(tx, {
    userId: actor.id,
    action: 'product.saved',
    entityType: 'product',
    entityId: id,
    details: { created: false, version, removedSizes, from: canonical(current), to: canonical(details) },
  });
  return version;
}

/** The ids of a product's sizes and pieces. */
async function partsOf(tx: AuditTransaction, productId: string) {
  const sizes = await tx.select({ id: catalogProductSizes.id }).from(catalogProductSizes).where(eq(catalogProductSizes.productId, productId));
  const pieces = await tx.select({ id: catalogPieces.id }).from(catalogPieces).where(eq(catalogPieces.productId, productId));
  return { sizeIds: sizes.map((size) => size.id), pieceIds: pieces.map((piece) => piece.id) };
}

/** Sets aside (and records) every price still waiting for the product's sizes and pieces; returns how many. */
async function supersedeProductPrices(tx: AuditTransaction, productId: string, actorId: string): Promise<number> {
  const { sizeIds, pieceIds } = await partsOf(tx, productId);
  const sizes = await supersedePriceRequests(tx, 'size_price', sizeIds, actorId);
  return sizes + (await supersedePriceRequests(tx, 'piece_price', pieceIds, actorId));
}

/** Sets aside (and records) every offer still waiting for the product, its sizes and its pieces; returns how many. */
async function supersedeProductOffers(tx: AuditTransaction, productId: string, actorId: string): Promise<number> {
  const { sizeIds, pieceIds } = await partsOf(tx, productId);
  const own = await supersedePriceRequests(tx, 'product_offer', [productId], actorId);
  const sizes = await supersedePriceRequests(tx, 'size_offer', sizeIds, actorId);
  return own + sizes + (await supersedePriceRequests(tx, 'piece_offer', pieceIds, actorId));
}

/**
 * A new way of tracking or pricing: a waiting price was worked out the old way, and a size weight
 * belongs only to a calculator product counted by size, so both go. A size that can no longer be
 * priced (a calculator product tracked by piece) can no longer have an offer either: they go too.
 */
async function restructure(
  tx: AuditTransaction,
  productId: string,
  product: { state: ProductState; method: PricingMethod; tracking: Tracking },
  actorId: string,
): Promise<void> {
  await supersedeProductPrices(tx, productId, actorId);
  if (priceProblem('size', product)) {
    const { sizeIds } = await partsOf(tx, productId);
    await removeSizeOffers(tx, productId, sizeIds, actorId);
  }
  await tx
    .update(catalogProductSizes)
    .set({ weightCentigrams: null, version: sql`${catalogProductSizes.version} + 1` })
    .where(and(eq(catalogProductSizes.productId, productId), isNotNull(catalogProductSizes.weightCentigrams)));
}

/** The category's initials and the first number not yet used with them. */
export async function freeCode(tx: AuditTransaction, categoryName: string): Promise<string> {
  const initials = codeInitials(categoryName);
  const rows = await tx
    .select({ code: catalogProducts.code })
    .from(catalogProducts)
    .where(ilike(catalogProducts.code, `${initials}-%`));
  return freeProductCode(
    initials,
    rows.map((row) => row.code),
  );
}

export async function suggestProductCode(
  viewer: Viewer,
  categoryId: string,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ code: string }>> {
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!isId(categoryId)) return refuse('invalid_category');
  return inTransaction<PricingResult<{ code: string }>>(deps, async (tx) => {
    await requireActor(tx, viewer, 'products.edit');
    const [category] = await tx.select({ name: categories.name }).from(categories).where(eq(categories.id, categoryId));
    if (!category) stop('invalid_category');
    return { ok: true, code: await freeCode(tx, category.name) };
  });
}

/**
 * A new draft with the same details, silver, sizes (with their weights) and charge changes, under a
 * new code. `token` is new for each copy the person asks for: a double tap, or a retry, sends it
 * again and gets the first copy (once.ts). Prices, quantities and pieces are not copied. Refused while its shop or silver category
 * is deactivated.
 */
export async function copyProduct(
  viewer: Viewer,
  id: string,
  token: string,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<{ id: string; version: number; code: string }>> {
  type Copied = PricingResult<{ id: string; version: number; code: string }>;
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  if (!isId(id)) return refuse('not_found');
  return inTransaction<Copied>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.edit');
    await takePricingLock(tx);
    const made = await once(tx, { token, userId: actor.id, action: `product.copy:${id}` }, async () => {
      const row = await findRow(tx, id);
      const source = await detailsOf(tx, row);
      const [category] = await tx
        .select({ name: categories.name, active: categories.isActive })
        .from(categories)
        .where(eq(categories.id, source.categoryId));
      // A copy is a new product, which may not take up anything deactivated.
      if (!category!.active) stop('invalid_category', COPY_CATEGORY_DEACTIVATED);
      if (source.silverCategoryId) {
        const [silver] = await tx
          .select({ active: silverCategories.active })
          .from(silverCategories)
          .where(eq(silverCategories.id, source.silverCategoryId));
        if (!silver!.active) stop('invalid_silver_category', COPY_SILVER_DEACTIVATED);
      }
      const code = await freeCode(tx, category!.name);
      const created = await insertProduct(tx, { ...source, code, name: copyName(source.name, MAX_NAME_LENGTH) }, actor.id);
      const sizes = await tx
        .select({ sizeValueId: catalogProductSizes.sizeValueId, weightCentigrams: catalogProductSizes.weightCentigrams })
        .from(catalogProductSizes)
        .where(eq(catalogProductSizes.productId, id));
      if (sizes.length) {
        await tx.insert(catalogProductSizes).values(sizes.map((size) => ({ ...size, productId: created.id })));
      }
      await recordAudit(tx, {
        userId: actor.id,
        action: 'product.copied',
        entityType: 'product',
        entityId: created.id,
        details: { copiedFrom: id, version: created.version },
      });
      return { ...created, code };
    });
    return { ok: true, ...made };
  });
}

/** Waiting changes that archiving set aside. They do not come back with an Undo, and are sent again. */
export interface SetAside {
  prices: number;
  offers: number;
}
type Archived = PricingResult<{ id: string; version: number; setAside: SetAside }>;

/**
 * Archives, or restores (always as a draft, so nothing goes back on sale by itself). An archived
 * product keeps who published it and when, for an Undo; only its state says whether it is published.
 */
async function setArchived(viewer: Viewer, target: ProductTarget, archive: boolean, deps: PricingDeps): Promise<Archived> {
  if (!mayAttempt(viewer, 'products.manage')) return refuse('forbidden');
  if (!target || typeof target !== 'object') return refuse('invalid_details');
  const { id, expectedVersion } = target;
  if (!isId(id)) return refuse('not_found');
  if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');
  return inTransaction<Archived>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.manage');
    await takePricingLock(tx);
    const row = await findRow(tx, id);
    if (row.version !== expectedVersion) stop('stale');
    if ((row.state === 'archived') === archive) stop('nothing_changed');
    const setAside: SetAside = { prices: 0, offers: 0 };
    // No price can be set on an archived product, so none is left waiting.
    if (archive) {
      setAside.prices = await supersedeProductPrices(tx, id, actor.id);
      setAside.offers = await supersedeProductOffers(tx, id, actor.id);
    }
    const version = await bumpProduct(
      tx,
      row,
      {
        state: archive ? 'archived' : 'draft',
        ...(archive ? {} : { publishedAt: null, publishedBy: null }),
        // What an Undo needs. The clock is read now, not when a long wait for the lock began.
        archivedFrom: row.state === 'archived' ? null : row.state,
        archivedAt: archive ? sql`clock_timestamp()` : null,
      },
      actor.id,
    );
    await recordAudit(tx, {
      userId: actor.id,
      action: archive ? 'product.archived' : 'product.restored',
      entityType: 'product',
      entityId: id,
      details: { version, previousState: row.state },
    });
    return { ok: true, id, version, setAside };
  });
}

export function archiveProduct(viewer: Viewer, target: ProductTarget, deps: PricingDeps = defaultDeps()): Promise<Archived> {
  return setArchived(viewer, target, true, deps);
}

export function restoreProduct(viewer: Viewer, target: ProductTarget, deps: PricingDeps = defaultDeps()): Promise<Saved> {
  return setArchived(viewer, target, false, deps);
}

/** How long after archiving an Undo is taken. The screen offers it for less, to allow for slow phones. */
const UNDO_ARCHIVE_SECONDS = 60;

type Restored = { id: string; version: number; state: 'draft' | 'published'; whyNotLive?: string };

/**
 * Puts a product just archived back as it was: live, with the date it was first published, only if
 * Publish would take it now, otherwise a draft, with why in `whyNotLive`. Prices and offers set aside by archiving stay set aside. After the time, `restoreProduct`
 * brings it back as a draft.
 */
export async function undoArchive(
  viewer: Viewer,
  target: ProductTarget,
  deps: PricingDeps = defaultDeps(),
): Promise<PricingResult<Restored>> {
  type Undone = PricingResult<Restored>;
  // Those who may archive may publish: both are `products.manage`.
  if (!mayAttempt(viewer, 'products.manage')) return refuse('forbidden');
  if (!target || typeof target !== 'object') return refuse('invalid_details');
  const { id, expectedVersion } = target;
  if (!isId(id)) return refuse('not_found');
  if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');
  return inTransaction<Undone>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.manage');
    await takePricingLock(tx);
    const row = await findRow(tx, id);
    if (row.version !== expectedVersion) stop('stale');
    if (row.state !== 'archived') stop('nothing_changed');
    // By the database's clock, the one that wrote `archived_at`.
    const [time] = await tx
      .select({ inTime: sql<boolean | null>`${catalogProducts.archivedAt} >= clock_timestamp() - make_interval(secs => ${UNDO_ARCHIVE_SECONDS})` })
      .from(catalogProducts)
      .where(eq(catalogProducts.id, id));
    if (!time!.inTime || !row.archivedFrom) stop('undo_expired');
    const problem = row.archivedFrom === 'published' ? await goLiveProblem(tx, row, deps) : null;
    const live = row.archivedFrom === 'published' && !problem;
    const state = live ? ('published' as const) : ('draft' as const);
    const version = await bumpProduct(
      tx,
      row,
      // A live one keeps the date and person already there; a product archived before they were kept gets now.
      {
        state,
        publishedAt: live ? (row.publishedAt ?? new Date()) : null,
        publishedBy: live ? (row.publishedBy ?? actor.id) : null,
        archivedFrom: null,
        archivedAt: null,
      },
      actor.id,
    );
    await recordAudit(tx, {
      userId: actor.id,
      action: 'product.restored',
      entityType: 'product',
      entityId: id,
      details: { version, previousState: row.state, state },
    });
    return { ok: true, id, version, state, ...(problem ? { whyNotLive: problem.message } : {}) };
  });
}
