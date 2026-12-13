/**
 * What a shopper can choose on a product, as rules: one option per size (by count) or per available
 * piece (by piece), each with the price now, the normal price while a lower offer runs, and how many
 * can be added. Pure; a caller feeds it from the database.
 */
import { activeOffer, type Offer } from './offers';
import type { PieceState, SavedPrice, Tracking } from './products';

export interface ShopRow {
  tracking: Tracking;
  showWeight: boolean;
  offer: Offer | null;
  sizes: {
    id: string;
    label: string | null;
    quantity: number;
    weightCentigrams: number | null;
    price: SavedPrice | null;
    offer: Offer | null;
  }[];
  pieces: {
    id: string;
    sizeId: string;
    code: string;
    state: PieceState;
    weightCentigrams: number | null;
    price: SavedPrice | null;
    offer: Offer | null;
  }[];
}

export interface ShopOption {
  /** 'size:<uuid>' or 'piece:<uuid>'. */
  id: string;
  label: string;
  pricePaise: number | null;
  /** The normal price, only while a lower offer runs. */
  wasPaise: number | null;
  /** Only when the product shows weight. */
  weightCentigrams: number | null;
  /** 0 is sold out; a piece is at most 1. */
  maxQuantity: number;
}

export interface ShopPrice {
  paise: number;
  wasPaise: number | null;
  from: boolean;
}

const ONE_SIZE = 'One size';

/** Centigrams as grams without a trailing zero: 1250 is "12.5 g", 1200 is "12 g". */
function grams(centigrams: number): string {
  const whole = Math.floor(centigrams / 100);
  const fraction = String(centigrams % 100).padStart(2, '0').replace(/0+$/, '');
  return `${whole}${fraction ? `.${fraction}` : ''} g`;
}

/** The price now and, while a lower offer runs, the normal one. */
function priced(
  price: SavedPrice | null,
  offers: { product: Offer | null; size: Offer | null; piece?: Offer | null },
  today: string,
): { pricePaise: number | null; wasPaise: number | null } {
  if (!price) return { pricePaise: null, wasPaise: null };
  const active = activeOffer(price, offers, today);
  if (active && 'finalPaise' in active) return { pricePaise: active.finalPaise, wasPaise: price.finalPaise };
  return { pricePaise: price.finalPaise, wasPaise: null };
}

export function shopOptions(row: ShopRow, today: string): ShopOption[] {
  const options: ShopOption[] = [];
  for (const size of row.sizes) {
    const sizeLabel = size.label ?? ONE_SIZE;
    const sizeWeight = row.showWeight ? size.weightCentigrams : null;
    const sizeOption = (maxQuantity: number): ShopOption => ({
      id: `size:${size.id}`,
      label: sizeLabel,
      ...priced(size.price, { product: row.offer, size: size.offer }, today),
      weightCentigrams: sizeWeight,
      maxQuantity,
    });
    if (row.tracking === 'count') {
      options.push(sizeOption(size.quantity));
      continue;
    }
    const available = row.pieces.filter((piece) => piece.sizeId === size.id && piece.state === 'available');
    if (available.length === 0) options.push(sizeOption(0));
    for (const piece of available) {
      const weight = row.showWeight ? piece.weightCentigrams : null;
      options.push({
        id: `piece:${piece.id}`,
        label: `${sizeLabel}, ${weight === null ? piece.code : grams(weight)}`,
        ...priced(piece.price, { product: row.offer, size: size.offer, piece: piece.offer }, today),
        weightCentigrams: weight,
        maxQuantity: 1,
      });
    }
  }
  return options;
}

/** Priced and in stock. */
export const canAdd = (option: ShopOption): boolean => option.pricePaise !== null && option.maxQuantity > 0;

export type QuickAdd =
  | { kind: 'none' }
  | { kind: 'one'; option: ShopOption }
  | { kind: 'choose'; options: ShopOption[] };

/** What a "+" on a product card does: nothing to add, add the one choice, or ask which size. */
export function quickAdd(options: readonly ShopOption[]): QuickAdd {
  const addable = options.filter(canAdd);
  if (addable.length === 0) return { kind: 'none' };
  if (addable.length === 1) return { kind: 'one', option: addable[0] as ShopOption };
  return { kind: 'choose', options: [...options] };
}

/**
 * The price to show for a product: the lowest among options that can be added, "from" when those
 * prices differ. When none can be added, the lowest known price; null when nothing is priced.
 */
export function shopPrice(options: readonly ShopOption[]): ShopPrice | null {
  const addable = options.filter(canAdd);
  const pool = addable.length > 0 ? addable : options.filter((option) => option.pricePaise !== null);
  let lowest: ShopOption | null = null;
  for (const option of pool) {
    if (lowest === null || (option.pricePaise as number) < (lowest.pricePaise as number)) lowest = option;
  }
  if (lowest === null) return null;
  const from = addable.some((option) => option.pricePaise !== lowest.pricePaise);
  return { paise: lowest.pricePaise as number, wasPaise: lowest.wasPaise, from };
}

/** True only when exactly one option canAdd and it is a piece ('piece:'); non-addable options, such as a sold-out size placeholder, are ignored. */
export function onlyOneLikeThis(options: readonly ShopOption[]): boolean {
  const addable = options.filter(canAdd);
  return addable.length === 1 && isPieceOption(addable[0] as ShopOption);
}

/** True for one individual piece (as opposed to a size). */
export const isPieceOption = (option: ShopOption): boolean => option.id.startsWith('piece:');

/** The question to ask the shopper: "Choose a piece" when every option is one individual piece, else "Choose a size". */
export const chooseLabel = (options: readonly ShopOption[]): 'Choose a piece' | 'Choose a size' =>
  options.length > 0 && options.every(isPieceOption) ? 'Choose a piece' : 'Choose a size';

/** What the page starts with: the option already chosen, or none when the shopper must pick. */
export function startingChoice(options: readonly ShopOption[]): ShopOption | null {
  const result = quickAdd(options);
  return result.kind === 'one' ? result.option : null;
}

/** The bar's label and whether it works. A chosen option that cannot be added is ignored. */
export function buyBarState(
  options: readonly ShopOption[],
  chosen: ShopOption | null,
): { label: string; action: 'add' | 'choose' | 'none' } {
  if (chosen !== null && canAdd(chosen)) return { label: 'Add to bag', action: 'add' };
  const result = quickAdd(options);
  if (result.kind === 'one') return { label: 'Add to bag', action: 'add' };
  if (result.kind === 'choose') return { label: chooseLabel(options), action: 'choose' };
  if (options.some((option) => option.maxQuantity > 0 && option.pricePaise === null)) {
    return { label: 'Price unavailable', action: 'none' };
  }
  return { label: 'Sold out', action: 'none' };
}

/** The price line: a chosen option's price, else "from" across the addable ones, else null. */
export function priceToShow(options: readonly ShopOption[], chosen: ShopOption | null): ShopPrice | null {
  if (chosen !== null && chosen.pricePaise !== null) {
    return { paise: chosen.pricePaise, wasPaise: chosen.wasPaise, from: false };
  }
  return options.some(canAdd) ? shopPrice(options) : null;
}

/**
 * The price line for a page: as priceToShow, but when nothing can be added it still tells the
 * lowest known price (never "from"). Null only when no option has a price.
 */
export function priceForDisplay(options: readonly ShopOption[], chosen: ShopOption | null): ShopPrice | null {
  return priceToShow(options, chosen) ?? shopPrice(options);
}
