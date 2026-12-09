import { describe, expect, it } from 'vitest';
import { stillMissing } from './publish-checklist';

const ready = {
  name: 'Kada',
  code: 'K-1',
  categoryId: 'c1',
  tracking: 'count' as const,
  method: 'piece_rate' as const,
  silverCategoryId: null,
  purity: '92.5' as const,
  finish: 'plain' as const,
  description: 'A ring',
  careInstructions: 'Wipe',
  photos: [{ pieceId: null }],
  sizes: [{ price: {} }],
  pieces: [],
};

describe('what is missing before publishing', () => {
  it('lists nothing for a complete product', () => {
    expect(stillMissing(ready)).toEqual([]);
  });

  it('says which step each missing thing is on', () => {
    expect(
      stillMissing({ ...ready, description: null, careInstructions: null, photos: [{ pieceId: 'x1' }], sizes: [] }),
    ).toEqual([
      'Add at least one product photo (step 2). A photo of a single piece does not count.',
      'Add a description (step 1).',
      'Add care instructions (step 1).',
      'Choose at least one size (step 3) and give it an approved price (step 4).',
    ]);
  });

  it('needs a priced size by count, and an available piece by piece', () => {
    expect(stillMissing({ ...ready, sizes: [{ price: null }] })).toEqual(['Give at least one size an approved price (step 4).']);
    expect(stillMissing({ ...ready, tracking: 'piece', pieces: [{ state: 'waiting_price' }] })).toEqual([
      'Have at least one available piece: add pieces (step 3) and give them an approved price (step 4).',
    ]);
    expect(stillMissing({ ...ready, tracking: 'piece', pieces: [{ state: 'available' }] })).toEqual([]);
  });
});
