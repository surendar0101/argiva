import { describe, expect, it } from 'vitest';
import { lostForPublishing, missingForPublishing, type PublishView } from './publishing';

const byCount: PublishView = {
  name: 'Anklet',
  code: 'A-1',
  categoryId: 'c',
  tracking: 'count',
  method: 'piece_rate',
  silverCategoryId: null,
  purity: '92.5',
  finish: 'plain',
  description: 'A plain anklet.',
  careInstructions: 'Keep dry.',
  photos: [{ pieceId: null }],
  sizes: [{ price: {} }],
  pieces: [],
};
const byPiece: PublishView = { ...byCount, tracking: 'piece', sizes: [{ price: null }], pieces: [{ state: 'available' }] };

describe('missingForPublishing', () => {
  it('finds nothing missing in a complete product, tracked either way', () => {
    expect(missingForPublishing(byCount)).toEqual([]);
    expect(missingForPublishing(byPiece)).toEqual([]);
  });

  it.each<[Partial<PublishView>, string]>([
    [{ name: '  ' }, 'name'],
    [{ code: '' }, 'code'],
    [{ categoryId: null }, 'category'],
    [{ photos: [] }, 'photo'],
    [{ photos: [{ pieceId: 'p' }] }, 'photo'],
    [{ purity: null }, 'silver'],
    [{ finish: null }, 'silver'],
    [{ method: 'calculator', silverCategoryId: null }, 'silver'],
    [{ description: null }, 'description'],
    [{ careInstructions: ' \n ' }, 'care'],
    [{ sizes: [] }, 'priced_stock'],
    [{ sizes: [{ price: null }] }, 'priced_stock'],
  ])('names what %j leaves out', (change, item) => {
    expect(missingForPublishing({ ...byCount, ...change })).toEqual([item]);
  });

  it('takes the silver of a calculator product from its silver category alone', () => {
    const calculator = { ...byCount, method: 'calculator' as const, silverCategoryId: 's', purity: null, finish: null };
    expect(missingForPublishing(calculator)).toEqual([]);
  });

  it('needs an available piece when tracked by piece, whatever the sizes cost', () => {
    for (const state of ['waiting_price', 'sold', 'withdrawn'] as const) {
      expect(missingForPublishing({ ...byPiece, sizes: [{ price: {} }], pieces: [{ state }] })).toEqual(['priced_stock']);
    }
  });

  it('lists everything missing in a fixed order', () => {
    const empty: PublishView = {
      ...byCount,
      name: '',
      code: '',
      categoryId: '',
      photos: [],
      purity: null,
      description: null,
      careInstructions: null,
      sizes: [],
    };
    expect(missingForPublishing(empty)).toEqual([
      'name',
      'code',
      'category',
      'photo',
      'silver',
      'description',
      'care',
      'priced_stock',
    ]);
  });
});

describe('lostForPublishing', () => {
  it('names what a change takes away', () => {
    const after = { ...byCount, description: null, careInstructions: null, photos: [] };
    expect(lostForPublishing(byCount, after)).toEqual(['photo', 'description', 'care']);
  });

  it('does not count what was already missing, or a lost price or stock', () => {
    const before = { ...byCount, description: null };
    expect(lostForPublishing(before, { ...before, name: 'Renamed' })).toEqual([]);
    expect(lostForPublishing(byCount, { ...byCount, sizes: [] })).toEqual([]);
    expect(lostForPublishing(byPiece, { ...byPiece, pieces: [] })).toEqual([]);
  });
});
