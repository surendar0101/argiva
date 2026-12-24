import { catalogPieces, catalogProductSizes, changeRequests, pieceStateEnum, silverCategories } from '@argiva/db';
import {
  can,
  canonical,
  isPutBack,
  mayClearPrice,
  mayEditDetails,
  mayMovePiece,
  movedTo,
  newPiece,
  nextPieceCode,
  stateAfterPieceChange,
  type PieceState,
  type PricingMethod,
} from '@argiva/domain';
import type { ChargeOverride } from '@argiva/pricing';
import { and, eq, like, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { pieceChargesSchema, weightSchema } from '../../lib/product-schema';
import { NO_PIECE_CHARGES, PRICED_PIECE_WEIGHT, WEIGHT_EACH_PIECE } from '../../lib/refusal-messages';
import { readNewPieces } from '../../lib/weights';
import type { Viewer } from '../auth/guard';
import { recordAudit, type AuditTransaction } from './audit';
import {
  defaultDeps,
  inTransaction,
  isId,
  mayAttempt,
  refusalFor,
  refuse,
  requireActor,
  stop,
  takePricingLock,
  type PricingDeps,
  type PricingRefusal,
  type PricingResult,
} from './pricing-shared';
import { checkOverrides } from './product-draft';
import { findRow, type Row } from './product-reads';
import { bumpProduct, NO_PRICE, supersedePriceRequests, touchProduct } from './product-writes';

/**
 * The pieces of a product tracked by piece: adding them, moving them between states and changing one.
 * Adding and moving are stock changes, which every staff role may make on a live product (undoing
 * sold or withdrawn is for owner and manager). Changing a piece's weight or charges is a details
 * change; charges, and the weight of a piece with a saved price, are for those who may set prices, and
 * a change that would clear a calculator piece's saved price is the Owner's alone. Nothing here changes
 * on an archived product. Pieces are never deleted, so their codes are never used again.
 */

export interface AddPiecesInput {
  productId: string;
  /** The product's version, so the same form sent twice adds once. */
  expectedVersion: number;
  sizeId: string;
  /** Weights in grams, as typed. Give either this or `count`. */
  weights?: string | undefined;
  /** Piece rate only. */
  count?: number | undefined;
}

export interface PieceTarget {
  pieceId: string;
  /** The piece's `version`. */
  expectedVersion: number;
}

export type MovePieceInput = PieceTarget & { to: PieceState };

export type UpdatePieceInput = PieceTarget & {
  /** Left out to keep it; null clears it (piece rate only). */
  weightCentigrams?: number | null | undefined;
  /** Left out to keep them. */
  lineOverrides?: ChargeOverride[] | undefined;
};

/**
 * What a new piece copies from its size: the whole saved price, with who set it and when, or nothing.
 * `newPiece` decides which.
 */
function startOf(method: PricingMethod, size: typeof catalogProductSizes.$inferSelect) {
  const sizePrice =
    size.priceInput === null
      ? null
      : {
          beforeGstPaise: size.priceBeforeGstPaise!,
          finalPaise: size.priceFinalPaise!,
          handSet: size.priceHandSet!,
          input: size.priceInput,
        };
  const { state, price } = newPiece(method, sizePrice);
  if (!price) return { state };
  const { priceBeforeGstPaise, priceFinalPaise, priceHandSet, priceInput, pricedBy, pricedAt } = size;
  return { state, priceBeforeGstPaise, priceFinalPaise, priceHandSet, priceInput, pricedBy, pricedAt };
}

/** The price columns a piece takes from its size, or null if its size has none for it. */
async function sizePriceFor(tx: AuditTransaction, product: Row, sizeId: string) {
  const [size] = await tx.select().from(catalogProductSizes).where(eq(catalogProductSizes.id, sizeId));
  const start = startOf(product.method, size!);
  return 'priceInput' in start ? start : null;
}

/** The next free codes. All products' codes count: a product code can be used again after a rename. */
async function freePieceCodes(tx: AuditTransaction, product: Row, count: number) {
  const rows = await tx
    .select({ code: catalogPieces.code })
    .from(catalogPieces)
    // Product codes hold only letters, numbers and hyphens, so nothing here is a pattern character.
    .where(like(catalogPieces.code, `${product.code}-%`));
  const taken = new Set(rows.map((row) => row.code));
  const codes: string[] = [];
  let next = product.nextPieceNumber;
  for (let index = 0; index < count; index += 1) {
    const free = nextPieceCode(product.code, next, taken);
    codes.push(free.code);
    next = free.next;
  }
  return { codes, next };
}

type Added = PricingResult<{ version: number; codes: string[] }>;

export async function addPieces(viewer: Viewer, input: AddPiecesInput, deps: PricingDeps = defaultDeps()): Promise<Added> {
  if (!mayAttempt(viewer, 'stock.edit')) return refuse('forbidden');
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  const { productId, expectedVersion, sizeId } = input;
  if (!isId(productId) || !isId(sizeId)) return refuse('not_found');
  if (!Number.isSafeInteger(expectedVersion)) return refuse('invalid_details');
  const wanted = readNewPieces(input);
  if (!wanted.ok) return refuse(wanted.reason, wanted.message);

  return inTransaction<Added>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'stock.edit');
    await takePricingLock(tx);
    const product = await findRow(tx, productId);
    if (product.state === 'archived') stop('archived');
    if (product.tracking !== 'piece') stop('wrong_tracking');
    if (product.version !== expectedVersion) stop('stale');
    if (product.method === 'calculator' && input.count !== undefined) {
      stop('invalid_pieces', WEIGHT_EACH_PIECE);
    }
    const [size] = await tx
      .select()
      .from(catalogProductSizes)
      .where(and(eq(catalogProductSizes.id, sizeId), eq(catalogProductSizes.productId, productId)));
    if (!size) stop('not_found');
    const { codes, next } = await freePieceCodes(tx, product, wanted.weights.length);
    const start = startOf(product.method, size);
    await tx.insert(catalogPieces).values(
      wanted.weights.map((weightCentigrams, index) => ({
        ...start,
        productId,
        sizeId: size.id,
        code: codes[index]!,
        weightCentigrams,
      })),
    );
    const version = await bumpProduct(tx, product, { nextPieceNumber: next }, actor.id);
    await recordAudit(tx, {
      userId: actor.id,
      action: 'stock.pieces_added',
      entityType: 'product',
      entityId: productId,
      details: {
        version,
        sizeId: size.id,
        added: codes.length,
        pieces: codes.join(', '),
        weights: wanted.weights.map((weight) => weight ?? '-').join(', '),
        state: start.state,
      },
    });
    return { ok: true, version, codes };
  });
}

/** The piece and its product, which must not be archived. */
async function findPiece(tx: AuditTransaction, pieceId: string) {
  const [piece] = await tx.select().from(catalogPieces).where(eq(catalogPieces.id, pieceId));
  if (!piece) stop('not_found');
  const product = await findRow(tx, piece.productId);
  if (product.state === 'archived') stop('archived');
  return { piece, product };
}

type PieceRow = typeof catalogPieces.$inferSelect;

/** Writes a piece, only at the version that was read. */
async function writePiece(
  tx: AuditTransaction,
  piece: PieceRow,
  changes: PgUpdateSetSource<typeof catalogPieces>,
): Promise<number> {
  const [updated] = await tx
    .update(catalogPieces)
    .set({ ...changes, version: sql`${catalogPieces.version} + 1` })
    .where(and(eq(catalogPieces.id, piece.id), eq(catalogPieces.version, piece.version)))
    .returning({ version: catalogPieces.version });
  if (!updated) stop('stale');
  return updated.version;
}

type Changed = PricingResult<{ version: number; state: PieceState }>;

const checkTarget = (input: PieceTarget): PricingRefusal | null => {
  if (!input || typeof input !== 'object') return refuse('invalid_details');
  if (!isId(input.pieceId)) return refuse('not_found');
  return Number.isSafeInteger(input.expectedVersion) ? null : refuse('invalid_details');
};

/** Whether the piece has a price of its own waiting for the Owner. */
const priceAsked = async (tx: AuditTransaction, pieceId: string): Promise<boolean> =>
  (await tx.$count(
    changeRequests,
    and(eq(changeRequests.targetType, 'piece_price'), eq(changeRequests.targetId, pieceId), eq(changeRequests.status, 'pending')),
  )) > 0;

export async function movePiece(viewer: Viewer, input: MovePieceInput, deps: PricingDeps = defaultDeps()): Promise<Changed> {
  if (!mayAttempt(viewer, 'stock.edit')) return refuse('forbidden');
  const bad = checkTarget(input);
  if (bad) return bad;
  if (!pieceStateEnum.includes(input.to)) return refuse('invalid_move');

  return inTransaction<Changed>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'stock.edit');
    await takePricingLock(tx);
    const { piece, product } = await findPiece(tx, input.pieceId);
    if (piece.version !== input.expectedVersion) stop('stale');
    // A piece put back is available only if it has a price, whichever of the two was asked for. One
    // without its own takes what a new piece of its size would, unless a price for it is waiting.
    const taken =
      isPutBack(piece.state, input.to) && piece.priceInput === null && !(await priceAsked(tx, piece.id))
        ? await sizePriceFor(tx, product, piece.sizeId)
        : null;
    const to = movedTo(piece.state, input.to, piece.priceInput !== null || taken !== null);
    if (!mayMovePiece(actor.role, piece.state, to)) {
      // No move an owner cannot make is open to anyone.
      stop(mayMovePiece('owner', piece.state, to) ? 'forbidden' : 'invalid_move');
    }
    const version = await writePiece(tx, piece, {
      state: to,
      ...(taken ? { ...taken, priceVersion: sql`${catalogPieces.priceVersion} + 1` } : {}),
    });
    await touchProduct(tx, piece.productId, actor.id);
    await recordAudit(tx, {
      userId: actor.id,
      action: 'stock.piece_changed',
      entityType: 'piece',
      entityId: piece.id,
      details: { productId: piece.productId, version, from: piece.state, to, takenFinalPaise: taken?.priceFinalPaise ?? null },
    });
    return { ok: true, version, state: to };
  });
}

/** The piece's charge changes are applied after the product's, so they are checked together. */
async function checkPieceCharges(tx: AuditTransaction, product: Row, overrides: ChargeOverride[]): Promise<void> {
  if (!overrides.length) return;
  const [silver] = await tx.select().from(silverCategories).where(eq(silverCategories.id, product.silverCategoryId!));
  checkOverrides(silver!.lines, [...product.lineOverrides, ...overrides]);
}

/**
 * Changes a piece's weight or charges. For a calculator piece that unmakes its price: the saved price
 * and any price waiting for approval are set aside, and an available piece waits again. So only the
 * Owner changes one that has a saved price.
 */
export async function updatePiece(viewer: Viewer, input: UpdatePieceInput, deps: PricingDeps = defaultDeps()): Promise<Changed> {
  if (!mayAttempt(viewer, 'products.edit')) return refuse('forbidden');
  const bad = checkTarget(input);
  if (bad) return bad;
  const weight = weightSchema.nullable().optional().safeParse(input.weightCentigrams);
  if (!weight.success) return refuse('invalid_item_weight');
  const charges = pieceChargesSchema.safeParse({ lineOverrides: input.lineOverrides });
  if (!charges.success) return refusalFor(charges.error, { lineOverrides: 'invalid_lines' });
  const overrides = charges.data.lineOverrides;

  return inTransaction<Changed>(deps, async (tx) => {
    const actor = await requireActor(tx, viewer, 'products.edit');
    await takePricingLock(tx);
    const { piece, product } = await findPiece(tx, input.pieceId);
    if (!mayEditDetails(actor.role, product.state)) stop('forbidden');
    if (piece.version !== input.expectedVersion) stop('stale');
    const calculator = product.method === 'calculator';
    const nextWeight = weight.data === undefined ? piece.weightCentigrams : weight.data;
    if (calculator && weight.data === null) stop('invalid_item_weight');
    const nextOverrides = overrides ?? piece.lineOverrides;
    const chargesChanged = canonical(nextOverrides) !== canonical(piece.lineOverrides);
    if (nextWeight === piece.weightCentigrams && !chargesChanged) stop('nothing_changed');
    const priceCleared = calculator && piece.priceInput !== null;
    if (priceCleared && !mayClearPrice(actor.role)) stop('price_protected');
    if (!can(actor.role, 'products.price')) {
      if (chargesChanged) stop('charges_locked');
      if (piece.priceInput !== null) stop('price_protected', PRICED_PIECE_WEIGHT);
    }
    if (chargesChanged) {
      if (!calculator && nextOverrides.length) stop('invalid_lines', NO_PIECE_CHARGES);
      await checkPieceCharges(tx, product, nextOverrides);
    }
    const state = stateAfterPieceChange(product.method, piece.state);
    if (calculator) await supersedePriceRequests(tx, 'piece_price', [piece.id], actor.id);
    const version = await writePiece(tx, piece, {
      weightCentigrams: nextWeight,
      lineOverrides: nextOverrides,
      state,
      ...(priceCleared ? { ...NO_PRICE, priceVersion: sql`${catalogPieces.priceVersion} + 1` } : {}),
    });
    await touchProduct(tx, piece.productId, actor.id);
    await recordAudit(tx, {
      userId: actor.id,
      action: 'stock.piece_changed',
      entityType: 'piece',
      entityId: piece.id,
      details: {
        productId: piece.productId,
        version,
        from: piece.state,
        to: state,
        previousWeightCentigrams: piece.weightCentigrams,
        weightCentigrams: nextWeight,
        previousCharges: canonical(piece.lineOverrides),
        charges: canonical(nextOverrides),
        priceCleared,
        previousFinalPaise: priceCleared ? piece.priceFinalPaise : null,
      },
    });
    return { ok: true, version, state };
  });
}
