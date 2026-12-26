import { describe, expect, it } from 'vitest';
import { addSent, joins, ratesKey, replacedBy, stillSent } from './sent';
import type { SilverRate } from '../desk';

const at = (silverCategoryId: string, ratePaisePerGram: number) => ({ silverCategoryId, ratePaisePerGram, expectedVersion: 1 });
const silver = (id: string, ratePaisePerGram: number, waitingPaise: number | null): SilverRate => ({
  id,
  name: id,
  ratePaisePerGram,
  waitingPaise,
  version: 1,
  active: true,
  updatedAt: new Date('2026-12-02'),
});

describe('what was sent', () => {
  const both = addSent([], [at('a', 9200), at('b', 8000)], ['x', 'y']);
  const more = addSent(both, [at('a', 9200)], ['z']);

  it('keeps each price with the rates it was sent with', () => {
    expect(more).toEqual([
      { proposed: [at('a', 9200), at('b', 8000)], keys: ['x', 'y'] },
      { proposed: [at('a', 9200)], keys: ['z'] },
    ]);
    // A later change of B still warns of the prices sent with B.
    expect(replacedBy(more, [at('b', 8500)]).flatMap((one) => one.keys)).toEqual(['x', 'y']);
  });

  it('keeps B’s prices known once A is saved and B still waits', () => {
    const after = stillSent(more, [silver('a', 9200, null), silver('b', 7000, 8000)]);
    expect(after.flatMap((one) => one.keys)).toEqual(['x', 'y']);
  });

  it('moves a price sent again to its new rates, and adds to the same rates', () => {
    expect(addSent(more, [at('a', 9500)], ['x'])).toEqual([
      { proposed: [at('a', 9200), at('b', 8000)], keys: ['y'] },
      { proposed: [at('a', 9200)], keys: ['z'] },
      { proposed: [at('a', 9500)], keys: ['x'] },
    ]);
    expect(addSent(more, [at('a', 9200)], ['w']).at(-1)!.keys).toEqual(['z', 'w']);
    expect(addSent(more, [at('a', 9500)], [])).toEqual(more);
  });
});

describe('which rates join a batch', () => {
  const open = ratesKey([at('a', 9200), at('b', 8000)]);
  it('joins when every shared silver type has the same rate', () => {
    expect(joins(open, [at('a', 9200)])).toBe(true);
    expect(joins(open, [at('a', 9200), at('c', 7000)])).toBe(true);
    expect(joins(open, [at('a', 9200), at('b', 8100)])).toBe(false);
    expect(joins(open, [at('c', 7000)])).toBe(false);
  });
});
