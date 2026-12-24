import { describe, expect, it } from 'vitest';
import {
  readLimitForm,
  readOverridesForm,
  readOfferForm,
  readPieceWeightForm,
  readPiecesForm,
  readPriceForm,
  readSizeListForm,
  readTagForm,
} from './product-form';

const form = (fields: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) for (const one of [value].flat()) data.append(key, one);
  return data;
};
const input = <T>(read: { ok: true; input: T } | { ok: false; message: string }): T => {
  if (!read.ok) throw new Error(read.message);
  return read.input;
};

describe('prices', () => {
  const price = { targetType: 'size', targetId: 's1', expectedVersion: '4' };

  it('turns rupees into exact paise, and leaves an empty box out to take the suggestion', () => {
    expect(input(readPriceForm(form({ ...price, price: '1,200.50' })))).toEqual({
      target: { type: 'size', id: 's1' },
      expectedVersion: 4,
      typedPricePaise: 120050,
    });
    expect(input(readPriceForm(form({ ...price, price: ' ' })))).toEqual({ target: { type: 'size', id: 's1' }, expectedVersion: 4 });
  });

  it.each(['', '0', '1.005', '99999999999'])('refuses %j when a price is needed', (typed) => {
    expect(readPriceForm(form({ ...price, price: typed, priceRequired: 'yes' }))).toMatchObject({ ok: false, field: 'price' });
  });
});

describe('pieces and piece weights', () => {
  const pieces = { productId: 'p1', expectedVersion: '2', sizeId: 's1' };

  it('sends the weights as typed, or the count, never both', () => {
    expect(input(readPiecesForm(form({ ...pieces, weights: '24, 6' })))).toEqual({ ...pieces, expectedVersion: 2, weights: '24, 6' });
    expect(input(readPiecesForm(form({ ...pieces, count: '3', weights: '  ' })))).toEqual({ ...pieces, expectedVersion: 2, count: 3 });
    expect(readPiecesForm(form({ ...pieces, count: '3', weights: '2' }))).toMatchObject({ ok: false, field: 'count' });
    expect(readPiecesForm(form({ ...pieces, weights: '' }))).toMatchObject({ ok: false, field: 'weights' });
    expect(readPiecesForm(form({ ...pieces, count: '101' }))).toMatchObject({ ok: false, field: 'count' });
    expect(readPiecesForm(form({ ...pieces, sizeId: '', weights: '2' }))).toMatchObject({ ok: false, field: 'sizeId' });
  });

  it('names the bad weight and says to use a dot for grams', () => {
    expect(readPiecesForm(form({ ...pieces, weights: '24.1\n24,6' }))).toEqual({
      ok: false,
      field: 'weights',
      message: expect.stringMatching(/^"24,6" is not a weight\..*with a dot.*one per line/) as string,
    });
  });

  it('clears a piece weight when the box is empty', () => {
    expect(input(readPieceWeightForm(form({ pieceId: 'x', expectedVersion: '1', weight: '' })))).toMatchObject({ weightCentigrams: null });
    expect(input(readPieceWeightForm(form({ pieceId: 'x', expectedVersion: '1', weight: '3.05' })))).toMatchObject({ weightCentigrams: 305 });
    expect(readPieceWeightForm(form({ pieceId: 'x', expectedVersion: '1', weight: '0' }))).toMatchObject({ ok: false, field: 'weight' });
  });
});

describe('offers', () => {
  const offer = { targetType: 'size', targetId: 's1', expectedVersion: '0', value: '700', startsOn: '', endsOn: '' };

  it('reads a size or piece offer price in rupees, and empty dates as none', () => {
    expect(input(readOfferForm(form(offer)))).toEqual({
      target: { type: 'size', id: 's1' },
      expectedVersion: 0,
      offer: { priceBeforeGstPaise: 70000, startsOn: null, endsOn: null },
    });
    expect(input(readOfferForm(form({ ...offer, targetType: 'piece', value: '1,200.50', startsOn: '2026-12-20', endsOn: '2026-12-31' })))).toEqual({
      target: { type: 'piece', id: 's1' },
      expectedVersion: 0,
      offer: { priceBeforeGstPaise: 120050, startsOn: '2026-12-20', endsOn: '2026-12-31' },
    });
  });

  it('reads a product offer as a percentage in basis points', () => {
    expect(input(readOfferForm(form({ ...offer, targetType: 'product', value: '12.5' })))).toMatchObject({
      target: { type: 'product', id: 's1' },
      offer: { percentBasisPoints: 1250 },
    });
  });

  it('reads a removal', () => {
    expect(input(readOfferForm(form({ ...offer, remove: 'yes', expectedVersion: '3' })))).toEqual({ target: { type: 'size', id: 's1' }, expectedVersion: 3, offer: null });
  });

  it.each(['', '0', '1.005', '99999999999', 'abc'])('refuses an offer price of %j', (value) => {
    expect(readOfferForm(form({ ...offer, value }))).toMatchObject({ ok: false, field: 'value' });
  });

  it.each(['', '0', '0.001', '100', '150', '-5'])('refuses a percentage of %j', (value) => {
    expect(readOfferForm(form({ ...offer, targetType: 'product', value }))).toMatchObject({ ok: false, field: 'value' });
  });

  it('refuses dates that are not real, and an end before the start', () => {
    expect(readOfferForm(form({ ...offer, startsOn: '31/12/2026' }))).toMatchObject({ ok: false, field: 'startsOn' });
    expect(readOfferForm(form({ ...offer, endsOn: '2026-02-30' }))).toMatchObject({ ok: false, field: 'endsOn' });
    expect(readOfferForm(form({ ...offer, startsOn: '2026-12-20', endsOn: '2026-12-19' }))).toMatchObject({ ok: false, field: 'endsOn' });
    expect(readOfferForm(form({ ...offer, startsOn: '2026-12-20', endsOn: '2026-12-20' }))).toMatchObject({ ok: true });
  });

  it('asks for a reload when the version is missing', () => {
    expect(readOfferForm(form({ ...offer, expectedVersion: '' }))).toMatchObject({ ok: false, reload: true });
  });
});

describe('charge changes', () => {
  it('reads changed, removed and added charges, each in its own unit', () => {
    const read = readOverridesForm(
      form({
        baseId: ['a', 'b', 'c'],
        'mode-a': 'change',
        'basis-a': 'percent',
        'value-a': '2.5',
        'mode-b': 'remove',
        'basis-b': 'fixed',
        'mode-c': 'keep',
        'basis-c': 'fixed',
        'value-c': 'ignored',
        lineId: 'n1',
        'line-n1-name': 'Stone',
        'line-n1-basis': 'fixed',
        'line-n1-value': '40',
      }),
    );
    expect(input(read)).toEqual([
      { kind: 'change', id: 'a', value: 250 },
      { kind: 'remove', id: 'b' },
      { kind: 'add', line: { id: 'n1', name: 'Stone', basis: 'fixed', value: 4000, customerVisible: false } },
    ]);
  });

  it('says which amount is wrong', () => {
    expect(
      readOverridesForm(form({ baseId: 'a', 'mode-a': 'change', 'basis-a': 'fixed', 'value-a': '', 'name-a': 'Design' })),
    ).toMatchObject({ ok: false, field: 'value-a', message: expect.stringMatching(/^Design: /) as string });
  });
});

describe('lists', () => {
  it('reads a size list in the order shown, with ids of existing sizes', () => {
    expect(
      input(
        readSizeListForm(
          form({ id: 'l1', expectedVersion: '2', name: 'Ring', valueKey: ['k2', 'k1'], 'valueId-k1': 'v1', 'label-k1': ' 12 ', 'label-k2': '14', 'retired-k1': 'yes' }),
        ),
      ),
    ).toEqual({
      id: 'l1',
      expectedVersion: 2,
      name: 'Ring',
      values: [
        { label: '14', retired: false },
        { id: 'v1', label: '12', retired: true },
      ],
    });
  });

  it('says which size has no label', () => {
    expect(readSizeListForm(form({ name: 'Ring', valueKey: 'k1', 'label-k1': '' }))).toMatchObject({ ok: false, field: 'label-k1' });
  });

  it('reads an occasion or style, and the low-stock limit', () => {
    expect(input(readTagForm(form({ kind: 'style', name: 'Temple' })))).toEqual({ kind: 'style', tag: { name: 'Temple', retired: false } });
    expect(input(readTagForm(form({ kind: 'occasion', id: 't', name: 'Wedding', retired: 'yes' })))).toEqual({
      kind: 'occasion',
      tag: { id: 't', name: 'Wedding', retired: true },
    });
    expect(input(readLimitForm(form({ limit: '2' })))).toEqual({ limit: 2 });
    expect(readLimitForm(form({ limit: '' }))).toMatchObject({ ok: false, field: 'limit' });
  });
});
