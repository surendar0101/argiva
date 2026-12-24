'use server';

/**
 * The one Save of the size table: the guard first, then the service, which checks the role again. It
 * never redirects, so that what was typed stays on the page.
 */
import { revalidatePath } from 'next/cache';
import { openAdminSaveAs } from '../../../../server/admin/open-admin';
import { saveStockTable, type SaveStockTableInput, type StockTableRow } from '../../../../server/admin/stock-table';

/** Only the fields a row has. What is not a row is left for the service to refuse. */
function rowOf(row: StockTableRow): StockTableRow {
  if (!row || typeof row !== 'object') return row;
  const { sizeValueId, ticked, quantity, weightCentigrams, expectedVersion, seenPriceVersion, price } = row;
  return {
    sizeValueId,
    ticked,
    quantity,
    weightCentigrams,
    expectedVersion,
    ...(seenPriceVersion === undefined ? {} : { seenPriceVersion }),
    ...(price === undefined ? {} : { price: price && { paise: price.paise, expectedVersion: price.expectedVersion } }),
  };
}

/** `person`: whose page sends this (see `openAdminSaveAs`). */
export async function saveStockTableAction(input: SaveStockTableInput & { person: string }) {
  const gate = await openAdminSaveAs('stock.edit', input?.person);
  if (!gate.allowed) return gate.refusal;
  const { productId, expectedVersion, token, rows } = input ?? {};
  const result = await saveStockTable(gate.viewer, {
    productId,
    expectedVersion,
    token,
    rows: Array.isArray(rows) ? rows.map(rowOf) : rows,
  });
  // What the size and price actions redraw (actions.ts).
  if (result.ok) revalidatePath('/admin', 'layout');
  return result;
}
