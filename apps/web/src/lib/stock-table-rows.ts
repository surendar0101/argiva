/** The rows of the size table's one Save, read the same way by the server and by Practice. */
import type { StockTableRow } from '../server/admin/stock-table';
import { isId } from './is-id';
import { MAX_SIZE_VALUES } from './pricing-limits';

/** The rows with only their known fields, or null if they cannot be read. */
export function readRows(input: unknown): StockTableRow[] | null {
  if (!Array.isArray(input) || !input.length || input.length > MAX_SIZE_VALUES) return null;
  const rows: StockTableRow[] = [];
  for (const sent of input) {
    if (!sent || typeof sent !== 'object') return null;
    const { sizeValueId, ticked, quantity, weightCentigrams, expectedVersion, seenPriceVersion, price } = sent as StockTableRow;
    if (sizeValueId !== null && !isId(sizeValueId)) return null;
    if (typeof ticked !== 'boolean') return null;
    if (expectedVersion !== null && !Number.isSafeInteger(expectedVersion)) return null;
    if (seenPriceVersion !== undefined && !Number.isSafeInteger(seenPriceVersion)) return null;
    if (price !== undefined && (!price || typeof price !== 'object' || !Number.isSafeInteger(price.expectedVersion))) return null;
    rows.push({
      sizeValueId: sizeValueId?.toLowerCase() ?? null,
      ticked,
      quantity,
      weightCentigrams: weightCentigrams ?? null,
      expectedVersion,
      ...(seenPriceVersion === undefined ? {} : { seenPriceVersion }),
      ...(price ? { price: { paise: price.paise, expectedVersion: price.expectedVersion } } : {}),
    });
  }
  return new Set(rows.map((row) => row.sizeValueId)).size === rows.length ? rows : null;
}
