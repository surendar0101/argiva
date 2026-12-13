import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');

describe('styles of the tile and its sheet', () => {
  test.each(['quick-add.module.css', 'size-sheet.module.css'])('%s colours only through tokens, never raw rgb()', (file) => {
    expect(read(file)).not.toMatch(/\brgba?\(/);
  });

  test('the Sample label is not faded', () => {
    const css = readFileSync(join(__dirname, '../../../../../packages/ui/src/components/ProductCard/ProductCard.module.css'), 'utf8');
    const block = /\.sample\s*\{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(block).not.toMatch(/opacity/);
    expect(block).toMatch(/background/);
  });
});

describe('the search panel Clear button', () => {
  test('is at least the tap size wide, with its word on the left', () => {
    const rule = /\.clear \{[^}]*\}/.exec(read('search-panel.module.css'))![0];
    expect(rule).toContain('min-width: var(--argiva-size-tap-min);');
    expect(rule).toContain('text-align: left;');
  });
});

describe('the collection breadcrumb links', () => {
  test('are at least the tap size each way', () => {
    const rule = /\.breadcrumbs a \{[^}]*\}/.exec(read('../../app/(shop)/collections/[slug]/page.module.css'))![0];
    expect(rule).toContain('min-height: var(--argiva-size-tap-min);');
    expect(rule).toContain('min-width: var(--argiva-size-tap-min);');
  });
});

describe('the product page breadcrumbs', () => {
  // The collection "Anklets — Our Heritage Collection" is wider than a 390 px phone with Home and
  // Collections beside it; a trail that cannot wrap makes the whole page scroll sideways.
  test('wrap, so a long collection name never widens the page', () => {
    const rule = /\.breadcrumbs ol \{[^}]*\}/.exec(read('../../app/(shop)/products/[slug]/page.module.css'))![0];
    expect(rule).toContain('flex-wrap: wrap;');
    expect(rule).not.toContain('flex-wrap: nowrap;');
  });
});
