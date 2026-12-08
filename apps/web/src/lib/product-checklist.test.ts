import { describe, expect, it } from 'vitest';
import { missingForPublish } from './product-checklist';

const ready = {
  tracking: 'count' as const,
  description: 'A ring',
  careInstructions: 'Wipe',
  sizes: [{ price: {} }],
  pieces: [] as { state: string }[],
};

describe('what is missing before publishing', () => {
  it('lists nothing but the photo, which arrives later', () => {
    expect(missingForPublish(ready)).toEqual([expect.stringMatching(/photo/i) as string]);
  });

  it('lists each missing thing', () => {
    const missing = missingForPublish({ ...ready, description: null, careInstructions: null, sizes: [] }).join(' | ');
    expect(missing).toMatch(/description.*care instructions.*size/i);
  });

  it('needs a priced size by count, and an available piece by piece', () => {
    expect(missingForPublish({ ...ready, sizes: [{ price: null }] }).join()).toMatch(/approved price/);
    expect(missingForPublish({ ...ready, tracking: 'piece', pieces: [{ state: 'waiting_price' }] }).join()).toMatch(/available piece/);
    expect(missingForPublish({ ...ready, tracking: 'piece', pieces: [{ state: 'available' }] })).toHaveLength(1);
  });
});
