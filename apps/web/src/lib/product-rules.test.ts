import { describe, expect, it } from 'vitest';
import { chargeIds, overridesProblem } from './product-charges';
import { readNewPieces } from './weights';

const line = { id: 'design', name: 'Design charge', basis: 'percent', value: 500, percentOf: 'silver_value', customerVisible: true } as const;

describe('new pieces', () => {
  it('reads weights or a count, never both', () => {
    expect(readNewPieces({ weights: '10.5\n11' })).toEqual({ ok: true, weights: [1050, 1100] });
    expect(readNewPieces({ count: 2 })).toEqual({ ok: true, weights: [null, null] });
    for (const input of [{}, { count: 1, weights: '1' }, { count: 0 }, { count: 101 }, { count: 1.5 }]) {
      expect(readNewPieces(input)).toEqual({ ok: false, reason: 'invalid_pieces' });
    }
    expect(readNewPieces({ weights: '' })).toEqual({ ok: false, reason: 'invalid_item_weight', message: 'Enter at least one weight.' });
    expect(readNewPieces({ weights: '24,6' })).toMatchObject({ ok: false, reason: 'invalid_item_weight' });
    const long = readNewPieces({ weights: '1\n'.repeat(3000) });
    expect(!long.ok && long.message).toContain('too long');
  });
});

describe('charge changes', () => {
  it('must work out and stay within the limits', () => {
    expect(overridesProblem([line], [{ kind: 'change', id: 'design', value: 600 }])).toBeNull();
    expect(overridesProblem([line], [{ kind: 'change', id: 'gone', value: 1 }])).toContain('Check the charge changes');
    expect(overridesProblem([line], [{ kind: 'change', id: 'design', value: 100_001 }])).toContain('Check the charge changes');
    const many = Array.from({ length: 20 }, (_, index) => ({ kind: 'add' as const, line: { ...line, id: `l${index}` } }));
    expect(overridesProblem([line], many)).toBe('Use at most 20 charges.');
    expect([...chargeIds([line], [{ kind: 'remove', id: 'design' }])]).toEqual([]);
  });
});
