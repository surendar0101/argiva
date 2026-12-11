// What can be checked without a database. The queries are in catalog.integration.test.ts.
import { describe, expect, test } from 'vitest';
import { assembleProduct, codeOfSlug, makeSearchPattern } from './catalog';

const TODAY = '2026-12-15';
const PRICE = {
  priceBeforeGstPaise: 80000,
  priceFinalPaise: 82400,
  priceHandSet: false,
  priceInput: {
    method: 'piece_rate' as const,
    typedPricePaise: 80000,
    rounding: { stepPaise: 100 as const, mode: 'nearest' as const },
    gst: { enabled: true, rateBasisPoints: 300 },
  },
};
const NO_PRICE = { priceBeforeGstPaise: null, priceFinalPaise: null, priceHandSet: null, priceInput: null };

/** Rows only as far as `assembleProduct` reads them. */
const product = (over: object = {}) =>
  ({
    id: 'p1',
    code: 'SR-1',
    name: 'Slim ring',
    tracking: 'count',
    purity: '92.5',
    purityVerified: null,
    finish: 'plain',
    soldAsPair: false,
    shownFields: { weight: false, perPair: false, breakdownLineIds: [] },
    ...over,
  }) as never;
const size = (over: object = {}) =>
  ({ size: { id: 's1', productId: 'p1', quantity: 2, weightCentigrams: 1250, ...PRICE, ...over }, label: null }) as never;
const photoRow = (position: number) =>
  ({ id: `ph${position}`, productId: 'p1', keyPrefix: `photos/p1/k${position}`, width: 800, height: 400, alt: `Photo ${position}`, sample: false }) as never;
const listed = (over: object = {}) => ({ product: product(over), categoryName: 'Rings', categorySlug: 'rings', silver: null });
const parts = (over: object = {}) => ({ sizes: [size()], pieces: [], offers: [], photos: [], occasions: [], ...over });

describe('codeOfSlug', () => {
  test('upper-cases a code of letters, digits and hyphens', () => {
    expect(codeOfSlug('sr-1')).toBe('SR-1');
    expect(codeOfSlug('SR-1')).toBe('SR-1');
    expect(codeOfSlug('test-fixed-chain')).toBe('TEST-FIXED-CHAIN');
  });

  test('refuses anything else without asking the database', () => {
    for (const slug of ['', 'a b', 'a/b', "a'b", 'ring%', 'ring_1', 'ring.1', '../x']) expect(codeOfSlug(slug)).toBeNull();
  });
});

describe('makeSearchPattern', () => {
  test('matches anywhere, and reads %, _ and backslash as text', () => {
    expect(makeSearchPattern('ring')).toBe('%ring%');
    expect(makeSearchPattern('100%')).toBe('%100\\%%');
    expect(makeSearchPattern('a_b')).toBe('%a\\_b%');
    expect(makeSearchPattern('a\\b')).toBe('%a\\\\b%');
  });
});

describe('assembleProduct', () => {
  test('carries the collection, publishing date and occasions the lists need', () => {
    const publishedAt = new Date('2026-11-01T00:00:00Z');
    expect(assembleProduct(listed({ publishedAt }), parts({ occasions: ['Wedding', 'Birthday'] }), TODAY)).toMatchObject({
      categorySlug: 'rings',
      categoryName: 'Rings',
      publishedAt,
      occasions: ['Wedding', 'Birthday'],
    });
    expect(assembleProduct(listed({ publishedAt: null }), parts(), TODAY)).toMatchObject({ publishedAt: null, occasions: [] });
  });

  test('uses the code in lower case as the address and counts a missing verified flag as false', () => {
    expect(assembleProduct(listed(), parts(), TODAY)).toMatchObject({ slug: 'sr-1', purity: '92.5', purityVerified: false, finish: 'plain' });
  });

  test('takes purity, verified and finish from the silver category when there is one', () => {
    const silver = { purity: '80', purityVerified: true, finish: 'oxidised' } as const;
    expect(assembleProduct({ ...listed({ purity: null, finish: null }), silver }, parts(), TODAY)).toMatchObject({
      purity: '80',
      purityVerified: true,
      finish: 'oxidised',
    });
  });

  test('prices from the saved price and shows no weight unless the product does', () => {
    const found = assembleProduct(listed(), parts(), TODAY);
    expect(found.price).toEqual({ paise: 82400, wasPaise: null, from: false });
    expect(found.weightCentigrams).toBeNull();
    expect(found.options).toMatchObject([{ id: 'size:s1', label: 'One size', maxQuantity: 2, weightCentigrams: null }]);
  });

  test('has no price when the size was never priced, but the option is still there', () => {
    const found = assembleProduct(listed(), parts({ sizes: [size(NO_PRICE)] }), TODAY);
    expect(found.price).toBeNull();
    expect(found.options).toMatchObject([{ pricePaise: null, maxQuantity: 2 }]);
  });

  test('applies the offer on its own size, and only while it runs', () => {
    const offer = (over: object) =>
      ({ id: 'o1', productId: null, sizeId: 's1', pieceId: null, percentBasisPoints: null, priceBeforeGstPaise: 60000, startsOn: null, endsOn: null, ...over }) as never;
    expect(assembleProduct(listed(), parts({ offers: [offer({})] }), TODAY).price).toMatchObject({ paise: 61800, wasPaise: 82400 });
    expect(assembleProduct(listed(), parts({ offers: [offer({ endsOn: '2026-12-14' })] }), TODAY).price).toMatchObject({ paise: 82400, wasPaise: null });
    expect(assembleProduct(listed(), parts({ offers: [offer({ startsOn: '2026-12-16' })] }), TODAY).price).toMatchObject({ wasPaise: null });
    // A removed offer keeps its row with both values empty.
    expect(assembleProduct(listed(), parts({ offers: [offer({ priceBeforeGstPaise: null })] }), TODAY).price).toMatchObject({ paise: 82400, wasPaise: null });
  });

  test('shows the weight when the product shows it and every size agrees', () => {
    const shown = { shownFields: { weight: true, perPair: false, breakdownLineIds: [] } };
    expect(assembleProduct(listed(shown), parts(), TODAY).weightCentigrams).toBe(1250);
    const two = parts({ sizes: [size(), size({ id: 's2', weightCentigrams: 1500 })] });
    expect(assembleProduct(listed(shown), two, TODAY).weightCentigrams).toBeNull();
  });

  test('takes the first and second photo, in the order given', () => {
    const found = assembleProduct(listed(), parts({ photos: [photoRow(0), photoRow(1), photoRow(2)] }), TODAY);
    expect(found.photo).toMatchObject({ alt: 'Photo 0', src: '/photos/p1/k0/800.webp' });
    expect(found.worn).toMatchObject({ alt: 'Photo 1' });
    expect(assembleProduct(listed(), parts({ photos: [photoRow(0)] }), TODAY).worn).toBeNull();
  });
});
