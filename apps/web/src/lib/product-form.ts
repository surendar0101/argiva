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
  MAX_SIZE_LABEL_LENGTH,
  MAX_WEIGHT_CENTIGRAMS,
} from './pricing-limits';
import { readLines, reading, readName, readTarget, readVersion, stop, text, ticked, type Read } from './pricing-form';
import { formatPercent, formatRupees, parsePercent, parseRupees, parseWeight } from './rupees';
import { weightsProblem } from './weights';
import type { SizeListInput, TagInput, TagKind } from '../server/admin/lists';
import type { SaveOfferInput } from '../server/admin/offers';
import type { AddPiecesInput, UpdatePieceInput } from '../server/admin/pieces';
import type { SavePriceInput } from '../server/admin/prices';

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
