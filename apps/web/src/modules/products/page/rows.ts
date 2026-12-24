/**
 * The size table's rows: what is saved, what is typed over it, and what one Save sends. No React.
 */
import type { ProductChoices } from '../../../components/admin/products/choices';
import { MAX_AMOUNT_PAISE, MAX_QUANTITY, MAX_WEIGHT_CENTIGRAMS } from '../../../lib/pricing-limits';
import { sizeName } from '../../../lib/product-labels';
import { formatRupees, parseRupees, parseWeight, rupeesText, weightText } from '../../../lib/rupees';
import type { StockTableRow } from '../../../server/admin/stock-table';
import type { PagePrice, PageProduct, PageSize } from './page-product';

export interface RowValues {
  ticked: boolean;
  quantity: string;
  weight: string;
  price: string;
}

/** What the person started typing over. */
export interface RowBase extends RowValues {
  version: number | null;
  priceVersion: number;
}

export interface RowDraft extends RowValues {
  base: RowBase;
  /** The stock of this row was saved and its price refused: what that save wrote, until it is read. */
  partly?: Written | undefined;
  /** "Keep mine" kept a size someone else had removed. */
  again?: boolean | undefined;
}

export interface Written {
  quantity: string;
  weight: string;
}

export interface TableRow {
  key: string;
  sizeValueId: string | null;
  name: string;
  saved: PageSize | null;
}

export const priceTyped = (price: PagePrice | null): string => (price ? rupeesText(price.beforeGstPaise) : '');

/** Every size the product has or could have, in the list's order. */
export function tableRows(product: PageProduct, choices: ProductChoices | null): TableRow[] {
  const saved = new Map(product.sizes.map((size) => [size.sizeValueId, size]));
  const list = choices?.sizeLists.find((one) => one.id === product.sizeListId);
  const offered = list
    ? list.values.filter((value) => !value.retired || saved.has(value.id)).map((value) => ({ id: value.id, label: value.label }))
    : product.sizeListId
      ? product.sizes.map((size) => ({ id: size.sizeValueId, label: size.label }))
      : [{ id: null, label: null }];
  return offered.map(({ id, label }) => ({ key: id ?? 'one', sizeValueId: id, name: sizeName(label), saved: saved.get(id) ?? null }));
}

export function savedBase(row: TableRow): RowBase {
  const size = row.saved;
  return {
    ticked: size !== null,
    quantity: String(size?.quantity ?? 0),
    weight: size?.weightCentigrams == null ? '' : weightText(size.weightCentigrams),
    price: priceTyped(size?.price ?? null),
    version: size?.version ?? null,
    priceVersion: size?.priceVersion ?? 1,
  };
}

/**
 * The draft as it stands against what is saved now. After a save that took a row's stock and not its
 * price, the first read of it is built on, once: as what was saved, or, where that read already shows
 * something else, as changed by someone else.
 */
export function settled(draft: RowDraft, row: TableRow): RowDraft {
  const { partly, ...rest } = draft;
  if (!partly || draft.base.version === (row.saved?.version ?? null)) return draft;
  const now = savedBase(row);
  const added = draft.base.version === null;
  // A size that save made had no price then.
  const ours = now.ticked && now.quantity === partly.quantity && now.weight === partly.weight && !(added && now.price);
  if (!ours) return { ...rest, base: { ...draft.base, ticked: true, ...partly } };
  const price = added ? { price: now.price, priceVersion: now.priceVersion } : { price: draft.base.price, priceVersion: draft.base.priceVersion };
  return { ...rest, base: { ...now, ...price } };
}

/** "Keep mine": what the person typed over what is saved now. What they left alone is as saved. */
export function keptMine(draft: RowDraft, row: TableRow): RowDraft {
  const now = savedBase(row);
  const mine = (key: 'quantity' | 'weight' | 'price') => (draft[key].trim() === draft.base[key] ? now[key] : draft[key]);
  const again = draft.ticked && draft.base.version !== null && row.saved === null;
  return { ticked: draft.ticked, quantity: mine('quantity'), weight: mine('weight'), price: mine('price'), base: now, again };
}

/** The same price, however it is written: "1,200" is 1200. */
export function samePrice(typed: string, other: string): boolean {
  if (typed.trim() === other.trim()) return true;
  const a = parseRupees(typed);
  const b = parseRupees(other);
  return a.ok && b.ok && a.paise === b.paise;
}

/** The weight box no longer says the saved weight. */
export function weightDiffers(draft: RowDraft, row: TableRow): boolean {
  const typed = draft.weight.trim();
  if (!draft.ticked || typed === savedBase(row).weight) return false;
  const parsed = parseWeight(typed);
  return !parsed.ok || parsed.centigrams !== (row.saved?.weightCentigrams ?? null);
}

const same = (a: RowValues, b: RowValues) =>
  a.ticked === b.ticked && (!a.ticked || (a.quantity.trim() === b.quantity && a.weight.trim() === b.weight && a.price.trim() === b.price));

export const untouched = (draft: RowDraft): boolean => same(draft, draft.base);
/** What is typed is what is saved now: there is nothing left to send. */
export const alreadySaved = (draft: RowDraft, row: TableRow): boolean => same(draft, savedBase(row));

/** Someone else changed this row, or its price, since the typing began. */
export function movedOn(draft: RowDraft, row: TableRow): boolean {
  if (draft.base.version !== (row.saved?.version ?? null)) return true;
  // A new weight, or an untick, takes the price with it, so that price is checked too.
  const priceGoes = !draft.ticked || !samePrice(draft.price, draft.base.price) || weightDiffers(draft, row);
  return priceGoes && draft.base.version !== null && draft.base.priceVersion !== row.saved?.priceVersion;
}

export const priceChanged = (draft: RowDraft): boolean => draft.ticked && !samePrice(draft.price, draft.base.price);

/** Stock, a weight or a price typed for counted stock, on a product that is now one-off pieces. */
export const typedForCounted = (draft: RowDraft, product: PageProduct): boolean =>
  product.tracking === 'piece' &&
  (draft.quantity.trim() !== draft.base.quantity || draft.weight.trim() !== draft.base.weight || !samePrice(draft.price, draft.base.price));

/**
 * Typing no Save of this person can send any more: it is listed under "Not saved" (leftovers.tsx).
 * That is the case above, and a new size ticked before the product was closed to them, as to a
 * Catalog Editor once it is live.
 */
export const cannotBeSent = (draft: RowDraft, row: TableRow | undefined, product: PageProduct, editable: boolean): boolean =>
  typedForCounted(draft, product) || (!editable && row?.saved === null && draft.ticked);

export interface Takes {
  weights: boolean;
  quantities: boolean;
  prices: boolean;
}

/** The row to send, or why it cannot be sent. */
export function sentRow(row: TableRow, draft: RowDraft, takes: Takes): { row: StockTableRow } | { problem: string } {
  const sizeValueId = row.sizeValueId;
  const expectedVersion = draft.base.version;
  if (!draft.ticked) {
    const seen = expectedVersion === null ? {} : { seenPriceVersion: draft.base.priceVersion };
    return { row: { sizeValueId, ticked: false, quantity: 0, weightCentigrams: null, expectedVersion, ...seen } };
  }

  let quantity = row.saved?.quantity ?? 0;
  if (takes.quantities) {
    const typed = draft.quantity.trim();
    quantity = /^\d+$/.test(typed) ? Number(typed) : -1;
    if (quantity < 0 || quantity > MAX_QUANTITY) return { problem: `Enter a whole number from 0 to ${MAX_QUANTITY}.` };
  }

  let weightCentigrams = row.saved?.weightCentigrams ?? null;
  if (takes.weights && draft.weight.trim() !== draft.base.weight) {
    const typed = draft.weight.trim();
    const parsed = typed ? parseWeight(typed) : null;
    if (parsed && !parsed.ok) return { problem: parsed.message };
    if (parsed && (parsed.centigrams < 1 || parsed.centigrams > MAX_WEIGHT_CENTIGRAMS)) {
      return { problem: `Enter a weight of more than zero and at most ${weightText(MAX_WEIGHT_CENTIGRAMS)} g.` };
    }
    weightCentigrams = parsed ? parsed.centigrams : null;
  }

  const stock: StockTableRow = { sizeValueId, ticked: true, quantity, weightCentigrams, expectedVersion };
  if (expectedVersion !== null && weightCentigrams !== (row.saved?.weightCentigrams ?? null)) stock.seenPriceVersion = draft.base.priceVersion;
  // A new weight clears the saved price on the server, so the one in the box goes with it.
  const reweighed = takes.weights && weightCentigrams !== (row.saved?.weightCentigrams ?? null) && Boolean(row.saved?.price);
  if (!takes.prices || (!reweighed && !priceChanged(draft))) return { row: stock };
  const price = readPrice(draft.price);
  if ('problem' in price) return price;
  // The same amount written another way is no change.
  if (!reweighed && price.paise === row.saved?.price?.beforeGstPaise) return { row: stock };
  return { row: { ...stock, price: { paise: price.paise, expectedVersion: draft.base.priceVersion } } };
}

export function readPrice(typed: string): { paise: number } | { problem: string } {
  if (!typed.trim()) return { problem: 'Type a price. A price cannot be removed here.' };
  const parsed = parseRupees(typed);
  if (!parsed.ok) return { problem: parsed.message };
  if (parsed.paise === 0) return { problem: 'Enter a price of more than zero.' };
  if (parsed.paise > MAX_AMOUNT_PAISE) return { problem: `Enter a price of at most ${formatRupees(MAX_AMOUNT_PAISE)}.` };
  return { paise: parsed.paise };
}
