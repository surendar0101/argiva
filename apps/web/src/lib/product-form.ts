/**
 * Turns what was typed in the product and list screens into the values the services take, or says
 * which box is wrong. Money becomes whole paise and grams become hundredths of a gram. The services
 * check everything again.
 */
import { isRealDate, parseWeights } from '@argiva/domain';
import type { ChargeOverride } from '@argiva/pricing';
import {
  MAX_AMOUNT_PAISE,
  MAX_LOW_STOCK_LIMIT,
  MAX_NAME_LENGTH,
  MAX_PERCENT_BASIS_POINTS,
  MAX_PIECES_AT_ONCE,
  MAX_PRODUCT_CODE_LENGTH,
  MAX_QUANTITY,
  MAX_SIZE_LABEL_LENGTH,
  MAX_WEIGHT_CENTIGRAMS,
} from './pricing-limits';
import { choice, readLines, reading, readName, readTarget, readVersion, stop, text, ticked, type Read, type Target } from './pricing-form';
import { FINISH_LABELS, PURITY_LABELS } from './pricing-labels';
import { METHOD_LABELS, TRACKING_LABELS } from './product-labels';
import { formatPercent, formatRupees, parsePercent, parseRupees, parseWeight } from './rupees';
import { weightsProblem } from './weights';
import type { SizeListInput, TagInput, TagKind } from '../server/admin/lists';
import type { SaveOfferInput } from '../server/admin/offers';
import type { AddPiecesInput, UpdatePieceInput } from '../server/admin/pieces';
import type { SavePriceInput } from '../server/admin/prices';
import type { ProductDraft } from '../server/admin/product-draft';
import type { SaveSizesInput, SetQuantityInput } from '../server/admin/stock';

/** The ids of ticked boxes named `prefix-<id>`. */
const tickedIds = (data: FormData, prefix: string): string[] =>
  [...data.keys()].filter((key) => key.startsWith(prefix) && ticked(data, key)).map((key) => key.slice(prefix.length));

function wholeNumber(typed: string, field: string, max: number, message: string): number {
  if (!/^\d{1,7}$/.test(typed.trim()) || Number(typed) > max) stop(message, field);
  return Number(typed);
}

/** A weight of one size or piece: above 0, and not more than the heaviest allowed. */
function itemWeight(typed: string, field: string, prefix = ''): number {
  const parsed = parseWeight(typed);
  if (!parsed.ok) stop(`${prefix}${parsed.message}`, field);
  if (parsed.centigrams < 1 || parsed.centigrams > MAX_WEIGHT_CENTIGRAMS) {
    stop(`${prefix}enter a weight above 0 and at most ${MAX_WEIGHT_CENTIGRAMS / 100} g.`, field);
  }
  return parsed.centigrams;
}

export function readDetailsForm(data: FormData): Read<ProductDraft & Target> {
  return reading(() => {
    const target = readTarget(data);
    const name = readName(data, 'name', MAX_NAME_LENGTH);
    const code = text(data, 'code').trim();
    if (!code) stop('Enter a product code, or press "Suggest a code".', 'code');
    if (code.length > MAX_PRODUCT_CODE_LENGTH) stop(`Keep the product code to ${MAX_PRODUCT_CODE_LENGTH} characters.`, 'code');
    const categoryId = text(data, 'categoryId');
    if (!categoryId) stop('Choose a shop category.', 'categoryId');
    const tracking = choice(data, 'tracking', TRACKING_LABELS, 'Choose how you keep count.');
    const method = choice(data, 'method', METHOD_LABELS, 'Choose how the price is set.');
    const calculator = method === 'calculator';
    const silverCategoryId = calculator ? text(data, 'silverCategoryId') : '';
    if (calculator && !silverCategoryId) stop('Choose a silver category.', 'silverCategoryId');
    const purity = calculator ? null : choice(data, 'purity', PURITY_LABELS, 'Choose a purity.');
    const finish = calculator ? null : choice(data, 'finish', FINISH_LABELS, 'Choose a finish.');
    const shipping = text(data, 'shippingWeight').trim();
    let shippingWeightCentigrams: number | null = null;
    if (shipping) {
      const parsed = parseWeight(shipping);
      if (!parsed.ok) stop(parsed.message, 'shippingWeight');
      shippingWeightCentigrams = parsed.centigrams;
    }
    const limit = text(data, 'lowStockLimit').trim();
    const lowStockLimit = limit
      ? wholeNumber(limit, 'lowStockLimit', MAX_LOW_STOCK_LIMIT, 'Enter a whole number, zero or more, or leave it empty.')
      : null;
    return {
      ...target,
      name,
      code,
      categoryId,
      tracking,
      method,
      silverCategoryId: silverCategoryId || null,
      purity,
      purityVerified: calculator ? null : ticked(data, 'purityVerified'),
      finish,
      sizeListId: text(data, 'sizeListId') || null,
      description: text(data, 'description'),
      careInstructions: text(data, 'careInstructions'),
      returnEligibility: text(data, 'returnEligibility'),
      dimensions: text(data, 'dimensions'),
      shippingWeightCentigrams,
      packageNote: text(data, 'packageNote'),
      searchTitle: text(data, 'searchTitle'),
      searchDescription: text(data, 'searchDescription'),
      soldAsPair: ticked(data, 'soldAsPair'),
      lowStockLimit,
      occasionIds: tickedIds(data, 'occasion-'),
      styleIds: tickedIds(data, 'style-'),
      shownFields: {
        weight: ticked(data, 'showWeight'),
        perPair: ticked(data, 'perPair'),
        breakdownLineIds: tickedIds(data, 'shown-'),
      },
    };
  });
}

export function readSizesForm(data: FormData): Read<SaveSizesInput> {
  return reading(() => {
    const expectedVersion = readVersion(data);
    const takesWeights = ticked(data, 'takesWeights');
    const sizes = tickedIds(data, 'size-').map((value) => {
      const size: SaveSizesInput['sizes'][number] = { sizeValueId: value === 'one' ? null : value };
      const typed = takesWeights ? text(data, `weight-${value}`).trim() : '';
      if (typed) size.weightCentigrams = itemWeight(typed, `weight-${value}`, `${text(data, `label-${value}`) || 'One size'}: `);
      return size;
    });
    return { productId: text(data, 'productId'), expectedVersion, sizes };
  });
}

export function readQuantityForm(data: FormData): Read<SetQuantityInput> {
  return reading(() => {
    const expectedVersion = readVersion(data);
    const quantity = wholeNumber(text(data, 'quantity'), 'quantity', MAX_QUANTITY, `Enter a whole number from 0 to ${MAX_QUANTITY}.`);
    return { sizeId: text(data, 'sizeId'), expectedVersion, quantity };
  });
}

export function readPiecesForm(data: FormData): Read<AddPiecesInput> {
  return reading(() => {
    const expectedVersion = readVersion(data);
    const sizeId = text(data, 'sizeId');
    if (!sizeId) stop('Choose a size.', 'sizeId');
    const base = { productId: text(data, 'productId'), expectedVersion, sizeId };
    const weights = text(data, 'weights');
    const count = text(data, 'count').trim();
    if (count) {
      if (weights.trim()) stop('Give either the weights or how many pieces, not both.', 'count');
      const message = `Enter a whole number from 1 to ${MAX_PIECES_AT_ONCE}.`;
      const number = wholeNumber(count, 'count', MAX_PIECES_AT_ONCE, message);
      if (number < 1) stop(message, 'count');
      return { ...base, count: number };
    }
    const parsed = parseWeights(weights);
    if (!parsed.ok) stop(weightsProblem(parsed), 'weights');
    if (!parsed.centigrams.length) stop('Enter at least one weight.', 'weights');
    return { ...base, weights };
  });
}

export function readPieceWeightForm(data: FormData): Read<UpdatePieceInput> {
  return reading(() => {
    const expectedVersion = readVersion(data);
    const typed = text(data, 'weight').trim();
    return { pieceId: text(data, 'pieceId'), expectedVersion, weightCentigrams: typed ? itemWeight(typed, 'weight') : null };
  });
}

export function readPriceForm(data: FormData): Read<SavePriceInput> {
  return reading(() => {
    const expectedVersion = readVersion(data);
    const type = text(data, 'targetType') === 'piece' ? 'piece' : 'size';
    const base = { target: { type, id: text(data, 'targetId') }, expectedVersion } as const;
    const typed = text(data, 'price').trim();
    if (!typed && !ticked(data, 'priceRequired')) return base;
    const parsed = parseRupees(typed);
    if (!parsed.ok) stop(parsed.message, 'price');
    if (parsed.paise === 0) stop('Enter a price of more than zero.', 'price');
    if (parsed.paise > MAX_AMOUNT_PAISE) stop(`Enter a price of at most ${formatRupees(MAX_AMOUNT_PAISE)}.`, 'price');
    return { ...base, typedPricePaise: parsed.paise };
  });
}

/** A date from a date box: empty is none, anything else must be a real day written YYYY-MM-DD. */
function offerDate(data: FormData, field: 'startsOn' | 'endsOn'): string | null {
  const typed = text(data, field).trim();
  if (!typed) return null;
  if (!isRealDate(typed)) stop('Enter the date as a day, month and year, for example 31 December 2026.', field);
  return typed;
}

/** An offer on a product (a percentage), size or piece (a price), or its removal (`remove`). */
export function readOfferForm(data: FormData): Read<SaveOfferInput> {
  return reading(() => {
    const type = text(data, 'targetType');
    const target = { type: type === 'product' || type === 'piece' ? type : 'size', id: text(data, 'targetId') } as const;
    const expectedVersion = readVersion(data);
    if (ticked(data, 'remove')) return { target, expectedVersion, offer: null };
    const typed = text(data, 'value');
    let value: { percentBasisPoints: number } | { priceBeforeGstPaise: number };
    if (target.type === 'product') {
      const parsed = parsePercent(typed);
      if (!parsed.ok) stop(parsed.message, 'value');
      if (parsed.basisPoints < 1 || parsed.basisPoints > 9999) stop('Enter a percentage off from 0.01 to 99.99.', 'value');
      value = { percentBasisPoints: parsed.basisPoints };
    } else {
      const parsed = parseRupees(typed);
      if (!parsed.ok) stop(parsed.message, 'value');
      if (parsed.paise === 0) stop('Enter an offer price of more than zero.', 'value');
      if (parsed.paise > MAX_AMOUNT_PAISE) stop(`Enter an offer price of at most ${formatRupees(MAX_AMOUNT_PAISE)}.`, 'value');
      value = { priceBeforeGstPaise: parsed.paise };
    }
    const startsOn = offerDate(data, 'startsOn');
    const endsOn = offerDate(data, 'endsOn');
    if (startsOn && endsOn && endsOn < startsOn) stop('The offer cannot end before it starts. Choose an end date on or after the start date.', 'endsOn');
    return { target, expectedVersion, offer: { ...value, startsOn, endsOn } };
  });
}

/** The changes to the usual charges (`baseId`), then the charges added to them. */
export function readOverridesForm(data: FormData): Read<ChargeOverride[]> {
  return reading(() => {
    const changes: ChargeOverride[] = [];
    for (const id of data.getAll('baseId').map(String)) {
      const mode = text(data, `mode-${id}`);
      if (mode === 'remove') changes.push({ kind: 'remove', id });
      if (mode !== 'change') continue;
      const percent = text(data, `basis-${id}`) === 'percent';
      const typed = text(data, `value-${id}`);
      const parsed = percent ? parsePercent(typed) : parseRupees(typed);
      const prefix = `${text(data, `name-${id}`)}: `;
      if (!parsed.ok) stop(`${prefix}${parsed.message}`, `value-${id}`);
      const value = 'paise' in parsed ? parsed.paise : parsed.basisPoints;
      if (percent && value > MAX_PERCENT_BASIS_POINTS) {
        stop(`${prefix}enter a percentage of ${formatPercent(MAX_PERCENT_BASIS_POINTS)} or less.`, `value-${id}`);
      }
      if (!percent && value > MAX_AMOUNT_PAISE) stop(`${prefix}enter an amount of at most ${formatRupees(MAX_AMOUNT_PAISE)}.`, `value-${id}`);
      changes.push({ kind: 'change', id, value });
    }
    return [...changes, ...readLines(data).map((line): ChargeOverride => ({ kind: 'add', line }))];
  });
}

export function readSizeListForm(data: FormData): Read<SizeListInput> {
  return reading(() => {
    const target = readTarget(data);
    const name = readName(data, 'name', MAX_NAME_LENGTH);
    const values = data
      .getAll('valueKey')
      .map(String)
      .map((key, index) => {
        const label = text(data, `label-${key}`).trim();
        if (!label) stop(`Size ${index + 1}: enter it, or remove the empty box.`, `label-${key}`);
        if (label.length > MAX_SIZE_LABEL_LENGTH) stop(`Size ${index + 1}: use at most ${MAX_SIZE_LABEL_LENGTH} characters.`, `label-${key}`);
        const id = text(data, `valueId-${key}`);
        return { ...(id ? { id } : {}), label, retired: ticked(data, `retired-${key}`) };
      });
    return { ...target, name, values };
  });
}

export function readTagForm(data: FormData): Read<{ kind: TagKind; tag: TagInput }> {
  return reading(() => {
    const kind: TagKind = text(data, 'kind') === 'style' ? 'style' : 'occasion';
    const id = text(data, 'id');
    const name = readName(data, 'name', MAX_NAME_LENGTH);
    return { kind, tag: { ...(id ? { id } : {}), name, retired: ticked(data, 'retired') } };
  });
}

export function readLimitForm(data: FormData): Read<{ limit: number }> {
  return reading(() => ({
    limit: wholeNumber(text(data, 'limit'), 'limit', MAX_LOW_STOCK_LIMIT, 'Enter a whole number, zero or more.'),
  }));
}
