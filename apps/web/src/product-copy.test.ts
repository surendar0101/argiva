import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { productCopy } from './product-copy';

const source = readFileSync(resolve(__dirname, '../../../docs/brand-content.md'), 'utf8');

describe('productCopy', () => {
  const plain = [
    ...productCopy.careDefault,
    productCopy.tarnishNote,
    productCopy.damaged,
    productCopy.noPreferenceReturns,
    productCopy.packingVideo,
    productCopy.contactHelp,
  ];

  test.each(plain)('appears in brand-content.md word for word: %s', (text) => {
    expect(source).toContain(text);
  });

  test('has the five care lines', () => {
    expect(productCopy.careDefault).toHaveLength(5);
  });

  test('restOfMetals keeps the source phrase and never says 925', () => {
    const text = productCopy.restOfMetals('80');
    expect(source).toContain('the remainder is other metals');
    expect(text).toContain('the remainder is other metals');
    expect(text).not.toContain('925');
  });

  test('promises nothing the brand file does not', () => {
    const all = [...plain, productCopy.restOfMetals('60')].join(' ');
    expect(all).not.toMatch(/\bfree\b|BIS|hallmark|certified|lifetime|days to deliver/i);
    expect(all).not.toMatch(/\b(delivered|arrives?) (by|on)\b/i);
  });
});
