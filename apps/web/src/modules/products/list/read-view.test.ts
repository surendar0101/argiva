import { describe, expect, it } from 'vitest';
import { readView } from './read-view';

const read = (params: Record<string, string | string[]>) => readView(params, undefined, true);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('an address read back', () => {
  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('takes "%s" as no chip, filter, sort or method', (word) => {
    const view = readView({ filter: word, chip: word, sort: word, method: word }, word, true);
    expect(view).toMatchObject({ chip: 'all', sort: 'changed' });
    expect(view.method).toBeUndefined();
  });

  it('drops repeated categories and silver', () => {
    const view = read({ category: [id(1), id(1), id(2)], silver: ['92.5:plain', '92.5:plain', '80:plain'] });
    expect(view.categoryIds).toEqual([id(1), id(2)]);
    expect(view.silver).toEqual([
      { purity: '92.5', finish: 'plain' },
      { purity: '80', finish: 'plain' },
    ]);
  });

  it('drops silver that is the same once read', () => {
    expect(read({ silver: ['92.5:plain', '92.5:plain:again'] }).silver).toEqual([{ purity: '92.5', finish: 'plain' }]);
  });

  it('keeps no more categories than the server takes', () => {
    expect(read({ category: Array.from({ length: 130 }, (_, index) => id(index)) }).categoryIds).toHaveLength(100);
  });
});
