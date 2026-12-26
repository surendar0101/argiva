/** The made-up products practice starts with. Nothing here is a real product, rate or price. */
import { savedPriceFrom, type SavedPrice } from '@argiva/domain';
import type { ChargeLine, PriceInput } from '@argiva/pricing';
import { DEFAULT_LOW_STOCK_LIMIT } from '../../../../lib/pricing-limits';
import type { ProductDetails } from '../../../../lib/product-schema';
import type { PracticeProducts } from './types';

/** Fixed ids, so that Reset gives exactly the same samples. */
const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const CREATED = '2026-12-08T00:00:00.000Z';

function priced(input: PriceInput): SavedPrice {
  const result = savedPriceFrom(input);
  if (!result.ok) throw new Error(result.reason);
  return result.price;
}

const NO_DETAILS = {
  silverCategoryId: null,
  purity: null,
  purityVerified: null,
  finish: null,
  sizeListId: null,
  careInstructions: null,
  returnEligibility: null,
  dimensions: null,
  shippingWeightCentigrams: null,
  packageNote: null,
  searchTitle: null,
  searchDescription: null,
  soldAsPair: false,
  lowStockLimit: null,
  occasionIds: [],
  styleIds: [],
  lineOverrides: [],
  shownFields: { weight: false, perPair: false, breakdownLineIds: [] },
} satisfies Partial<ProductDetails>;

/** A new object every time. */
export function sampleProducts(): PracticeProducts {
  const rounding = { stepPaise: 100 as const, mode: 'nearest' as const };
  const gst = { enabled: false, rateBasisPoints: 300 };
  const settings = () => ({ rounding: { ...rounding }, gst: { ...gst } });
  const lines = (): ChargeLine[] => [
    { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true },
    { id: 'making', name: 'Making charge', basis: 'per_gram', value: 2000, customerVisible: true },
  ];
  const ringPrice = (): SavedPrice => priced({ method: 'piece_rate', typedPricePaise: 50000, ...settings() });
  const ringSize = (number: number, value: number, quantity: number) => ({
    id: id(number),
    sizeValueId: id(value),
    quantity,
    weightCentigrams: null,
    price: ringPrice(),
    priceVersion: 1,
  });
  const piece = { sizeId: id(30), lineOverrides: [] };
  return {
    revision: 0,
    ...settings(),
    whatsapp: { enabled: false, number: '' },
    categories: [
      { id: id(1), name: 'Practice toe rings', active: true },
      { id: id(2), name: 'Practice kadas', active: true },
    ],
    silver: [
      {
        id: id(3),
        name: 'Practice 92.5',
        ratePaisePerGram: 10000,
        purity: '92.5',
        purityVerified: false,
        finish: 'plain',
        lines: lines(),
        active: true,
      },
    ],
    sizeLists: [
      {
        id: id(4),
        name: 'Practice ring sizes',
        values: ['12', '14', '16'].map((label, index) => ({ id: id(5 + index), label, retired: false })),
      },
    ],
    occasions: [{ id: id(8), name: 'Practice wedding', retired: false }],
    styles: [{ id: id(9), name: 'Practice temple', retired: false }],
    lowStockLimit: DEFAULT_LOW_STOCK_LIMIT,
    products: [
      {
        ...NO_DETAILS,
        id: id(10),
        state: 'draft',
        nextPieceNumber: 1,
        createdAt: CREATED,
        updatedAt: CREATED,
        name: 'Practice toe ring',
        code: 'PTR-1',
        categoryId: id(1),
        tracking: 'count',
        method: 'piece_rate',
        purity: '92.5',
        purityVerified: false,
        finish: 'plain',
        sizeListId: id(4),
        description: 'A made-up product for practice.',
        soldAsPair: true,
        sizes: [ringSize(20, 5, 5), ringSize(21, 6, 1)],
        pieces: [],
        photos: [],
      },
      {
        ...NO_DETAILS,
        id: id(11),
        state: 'draft',
        nextPieceNumber: 3,
        createdAt: CREATED,
        updatedAt: CREATED,
        name: 'Practice kada',
        code: 'PK-1',
        categoryId: id(2),
        tracking: 'piece',
        method: 'calculator',
        silverCategoryId: id(3),
        description: 'A made-up product for practice.',
        sizes: [{ id: id(30), sizeValueId: null, quantity: 0, weightCentigrams: null, price: null, priceVersion: 0 }],
        pieces: [
          {
            ...piece,
            id: id(31),
            code: 'PK-1-1',
            weightCentigrams: 2410,
            state: 'available',
            price: priced({
              method: 'calculator',
              weightCentigrams: 2410,
              ratePaisePerGram: 10000,
              lines: lines(),
              ...settings(),
            }),
            priceVersion: 1,
          },
          { ...piece, id: id(32), code: 'PK-1-2', weightCentigrams: 2550, state: 'waiting_price', price: null, priceVersion: 0 },
        ],
        photos: [],
      },
    ],
    requests: [],
    rateRequests: [],
    offers: [],
    offerRequests: [],
  };
}
