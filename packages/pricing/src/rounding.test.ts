import { describe, expect, it } from 'vitest';
import { roundPaise } from './index';

describe('roundPaise', () => {
  it('rounds to the nearest step with halves going up', () => {
    expect(roundPaise(319249, { stepPaise: 100, mode: 'nearest' })).toBe(319200);
    expect(roundPaise(319250, { stepPaise: 100, mode: 'nearest' })).toBe(319300);
    expect(roundPaise(319499, { stepPaise: 1000, mode: 'nearest' })).toBe(319000);
    expect(roundPaise(319500, { stepPaise: 1000, mode: 'nearest' })).toBe(320000);
  });

  it('rounds up to the next step in up mode', () => {
    expect(roundPaise(319201, { stepPaise: 100, mode: 'up' })).toBe(319300);
    expect(roundPaise(1, { stepPaise: 5000, mode: 'up' })).toBe(5000);
  });

  it('leaves an exact multiple of the step unchanged', () => {
    expect(roundPaise(320000, { stepPaise: 5000, mode: 'nearest' })).toBe(320000);
    expect(roundPaise(320000, { stepPaise: 5000, mode: 'up' })).toBe(320000);
  });

  it('never turns a positive amount into zero', () => {
    expect(roundPaise(2000, { stepPaise: 5000, mode: 'nearest' })).toBe(5000);
    expect(roundPaise(1, { stepPaise: 100, mode: 'nearest' })).toBe(100);
  });

  it('keeps zero as zero', () => {
    expect(roundPaise(0, { stepPaise: 100, mode: 'nearest' })).toBe(0);
    expect(roundPaise(0, { stepPaise: 100, mode: 'up' })).toBe(0);
  });

  it('refuses amounts that are not whole, safe, non-negative paise', () => {
    const rule = { stepPaise: 100, mode: 'nearest' } as const;
    expect(() => roundPaise(-1, rule)).toThrow(RangeError);
    expect(() => roundPaise(1.5, rule)).toThrow(RangeError);
    expect(() => roundPaise(Number.NaN, rule)).toThrow(RangeError);
    expect(() => roundPaise(Number.MAX_SAFE_INTEGER, rule)).toThrow(RangeError);
  });
});
