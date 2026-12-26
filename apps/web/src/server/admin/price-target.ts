import { catalogPieces, catalogProductSizes, silverCategories, sizeValues } from '@argiva/db';
import { priceInputFrom, priceProblem, workOutPrice, type SavedPrice } from '@argiva/domain';
import { calculatePrice, type PriceInput, type PriceResult } from '@argiva/pricing';
import { eq } from 'drizzle-orm';
import { explainPrice, missingCharge } from '../../lib/product-charges';
import type { AuditTransaction } from './audit';
import { stop } from './pricing-shared';
import { findRow, savedPriceOf, type Row } from './product-reads';
import type { Reader } from './read';
import { settingsIn } from './settings';

/**
 * What a size or piece price is worked out from, read from the database as it is now. Nothing the
 * person sends is used except the typed price: the rate, charges, weight, rounding and GST all come
 * from here, so a price request can be worked out again and compared when it is approved.
 */

export type PriceTargetType = 'size' | 'piece';
export interface PriceTarget {
  type: PriceTargetType;
  id: string;
}

export type SizeRow = typeof catalogProductSizes.$inferSelect;
export type PieceRow = typeof catalogPieces.$inferSelect;

export interface LoadedTarget {
  type: PriceTargetType;
  id: string;
  product: Row;
  /** The size itself, or the piece's size. */
  size: SizeRow;
  piece: PieceRow | null;
  priceVersion: number;
  price: SavedPrice | null;
  /** How the approvals screen names it: "Size 12", "One size" or "Piece KADA-3". */
  label: string;
}

export const REQUEST_TYPE = { size: 'size_price', piece: 'piece_price' } as const;

/** The target with its product, or null if it no longer exists. */
export async function findTarget(tx: AuditTransaction, target: PriceTarget): Promise<LoadedTarget | null> {
  let piece: PieceRow | null = null;
  let sizeId = target.id;
  if (target.type === 'piece') {
    [piece = null] = await tx.select().from(catalogPieces).where(eq(catalogPieces.id, target.id));
    if (!piece) return null;
    sizeId = piece.sizeId;
  }
  const [size] = await tx.select().from(catalogProductSizes).where(eq(catalogProductSizes.id, sizeId));
  if (!size) return null;
  const product = await findRow(tx, size.productId);
  const own = piece ?? size;
  let label = piece ? `Piece ${piece.code}` : 'One size';
  if (!piece && size.sizeValueId) {
    const [value] = await tx.select({ label: sizeValues.label }).from(sizeValues).where(eq(sizeValues.id, size.sizeValueId));
    label = `Size ${value?.label ?? '?'}`;
  }
  return { type: target.type, id: target.id, product, size, piece, priceVersion: own.priceVersion, price: savedPriceOf(own), label };
}

export async function loadTarget(tx: AuditTransaction, target: PriceTarget): Promise<LoadedTarget> {
  const loaded = await findTarget(tx, target);
  if (!loaded) stop('not_found');
  return loaded;
}

/** Why no price can be set on this target, if so (see `priceProblem`). */
export const unpriceable = (loaded: Pick<LoadedTarget, 'type' | 'product'>) => priceProblem(loaded.type, loaded.product);

/** Rates not saved yet, by silver category id, to work prices out with in place of the saved ones. */
export type ProposedRates = ReadonlyMap<string, number>;

/** What every price of one product shares: the saved rounding and GST, and its silver category. */
export async function priceContext(tx: Reader, product: Row, rates?: ProposedRates) {
  const { rounding, gst } = await settingsIn(tx);
  if (product.method === 'piece_rate') return { rounding, gst, silver: null };
  // The database requires a silver category for a calculator product.
  const [silver] = await tx.select().from(silverCategories).where(eq(silverCategories.id, product.silverCategoryId!));
  return { rounding, gst, silver: { ...silver!, ratePaisePerGram: rates?.get(silver!.id) ?? silver!.ratePaisePerGram } };
}

/**
 * The inputs for a size or piece as things are now (see `priceInputFrom`): saved rounding and GST;
 * for the calculator, the silver category's rate and charges (even if it has since been deactivated,
 * as it is still the product's).
 */
export function inputFrom(
  context: Awaited<ReturnType<typeof priceContext>>,
  { product, size, piece }: { product: Row; size: SizeRow; piece: PieceRow | null },
  typedPricePaise?: number,
): PriceInput {
  return priceInputFrom(context, { lineOverrides: product.lineOverrides, size, piece }, typedPricePaise);
}

export async function inputFor(tx: AuditTransaction, loaded: LoadedTarget, typedPricePaise?: number): Promise<PriceInput> {
  return inputFrom(await priceContext(tx, loaded.product), loaded, typedPricePaise);
}

type Parts = Parameters<typeof inputFrom>[1];

/** The way out when a charge change names a charge that is gone (see `missingCharge`). */
const missingFor = (context: Awaited<ReturnType<typeof priceContext>>, { product, piece }: Parts) =>
  context.silver ? missingCharge(context.silver.lines, product.lineOverrides, piece) : null;

/**
 * What the calculator gives for a size or piece now, refused in plain words. With a typed price, the
 * same working out ends at that price.
 */
export function suggestionFrom(context: Awaited<ReturnType<typeof priceContext>>, parts: Parts, typedPricePaise?: number): PriceResult {
  return explainPrice(calculatePrice(inputFrom(context, parts, typedPricePaise)), missingFor(context, parts));
}

/** The price and its basis key worked out now, or why there is none. */
export async function workOut(tx: AuditTransaction, loaded: LoadedTarget, typedPricePaise?: number, rates?: ProposedRates) {
  const context = await priceContext(tx, loaded.product, rates);
  const worked = workOutPrice(inputFrom(context, loaded, typedPricePaise));
  return worked.ok ? worked : { ...worked, reason: missingFor(context, loaded) ?? worked.reason };
}
