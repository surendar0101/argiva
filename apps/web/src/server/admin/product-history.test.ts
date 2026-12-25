// @vitest-environment node
// A version raised without a group would be a change `saveProductField` never mentions, so the
// sources are read here: every History action beside a `bumpProduct` call must be sorted.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VERSION_ACTIONS } from './product-history';

/** Actions in the same files that leave the version alone. */
const KEEPS_VERSION = [
  // A copy is a new product.
  'product.copied',
  'stock.quantity_changed',
  'stock.piece_changed',
  'stock.settings_saved',
];

const folder = new URL('./', import.meta.url);
const sources = readdirSync(folder)
  .filter((file) => file.endsWith('.ts') && !file.includes('.test.'))
  .map((file) => ({ file, text: readFileSync(new URL(file, folder), 'utf8') }));
const raising = sources.filter(({ file, text }) => file !== 'product-writes.ts' && text.includes('bumpProduct('));
const actionsIn = (text: string) => [...text.matchAll(/'((?:product|stock|photo)\.[a-z_]+)'/g)].map((match) => match[1]!);
/** A permission that reads like an action. */
const found = new Set(raising.flatMap(({ text }) => actionsIn(text)).filter((action) => action !== 'stock.edit'));

describe('the History actions that raise a product’s version', () => {
  it('are each sorted into a group for `elsewhere`, or known to leave the version alone', () => {
    expect(raising.length).toBeGreaterThan(4);
    const sorted = [...Object.keys(VERSION_ACTIONS), ...KEEPS_VERSION];
    expect([...found].filter((action) => !sorted.includes(action))).toEqual([]);
  });

  it('are all still written somewhere', () => {
    expect(Object.keys(VERSION_ACTIONS).filter((action) => !found.has(action))).toEqual([]);
  });

  it('raise the version only through bumpProduct', () => {
    const direct = sources.filter(({ file, text }) => file !== 'product-writes.ts' && text.includes('.update(catalogProducts)'));
    expect(direct.map(({ file }) => file)).toEqual([]);
  });
});
