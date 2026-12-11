import { describe, expect, test } from 'vitest';
import { collectionShortName } from './collection-copy';

describe('collectionShortName', () => {
  test('keeps the part before the dash', () => {
    expect(collectionShortName('Anklets — Our Heritage Collection')).toBe('Anklets');
  });
  test('leaves other names alone', () => {
    expect(collectionShortName('Chains & Pendants')).toBe('Chains & Pendants');
  });
});
