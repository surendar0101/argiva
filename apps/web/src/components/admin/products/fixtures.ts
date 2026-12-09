/** Made-up values for the product screen tests. */
import type { CategoryView } from '../../../server/admin/categories';
import type { ProductView } from '../../../server/admin/product-reads';
import type { ProductChoices } from './choices';

export const silver: CategoryView = {
  id: 's1',
  version: 1,
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  name: 'Hand-made',
  ratePaisePerGram: 10000,
  purity: '80',
  purityVerified: true,
  finish: 'oxidised',
  active: true,
  lines: [{ id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true }],
};

export const choices: ProductChoices = {
  categories: [{ id: 'c1', name: 'Rings', active: true }],
  silver: [silver],
  sizeLists: [
    {
      id: 'l1',
      name: 'Ring sizes',
      version: 1,
      values: [
        { id: 'v12', label: '12', retired: false },
        { id: 'v14', label: '14', retired: false },
        { id: 'v16', label: '16', retired: true },
      ],
    },
  ],
  occasions: [{ id: 'o1', name: 'Wedding', retired: false }],
  styles: [{ id: 't1', name: 'Temple', retired: false }],
};

export const product: ProductView = {
  id: 'p1',
  state: 'draft',
  version: 2,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  name: 'Kada',
  code: 'K-1',
  categoryId: 'c1',
  tracking: 'piece',
  method: 'calculator',
  silverCategoryId: 's1',
  purity: null,
  purityVerified: null,
  finish: null,
  sizeListId: 'l1',
  description: null,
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
  composition: { purity: '80', purityVerified: true, finish: 'oxidised' },
  photos: [],
  sizes: [{ id: 'z12', sizeValueId: 'v12', label: '12', quantity: 0, weightCentigrams: null, price: null, version: 1, priceVersion: 1 }],
  pieces: [
    { id: 'x1', sizeId: 'z12', code: 'K-1-1', weightCentigrams: 1000, state: 'waiting_price', lineOverrides: [], price: null, version: 1, priceVersion: 1 },
  ],
  pendingPriceRequests: [],
};
