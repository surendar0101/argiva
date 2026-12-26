// Faults seen by eye on the Prices screens: jsdom draws nothing, so the style sheets are read.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Amount } from './price-cells';

afterEach(cleanup);

const read = (path: string) => readFileSync(join(__dirname, '..', '..', '..', path), 'utf8');
/** The declarations of the rule with exactly this selector. */
const rule = (css: string, selector: string) =>
  new RegExp(`(?:^|\\n)\\s*${selector.replace(/[.[\]>]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('an old price, its new price and the difference', () => {
  it('stay on one line: an amount is not a block, and never breaks inside', () => {
    const amount = rule(read('components/admin/prices/prices.module.css'), '.amount');
    expect(amount).toContain('white-space: nowrap');
    expect(amount).not.toContain('display: block');
  });

  it('with GST on, each price keeps its two lines together as one piece of that line', () => {
    const css = read('components/admin/prices/prices.module.css');
    expect(rule(css, '.pair')).toContain('display: inline-block');
    expect(rule(css, '.pair > .amount')).toContain('display: block');
    const { container } = render(<Amount finalPaise={103000} beforeGstPaise={100000} gstOn />);
    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild!.children).toHaveLength(2);
  });
});

describe('the sheets', () => {
  const css = () => read('components/admin/price-sheets/price-sheets.module.css');

  it('do not give the comma of an amount the width of a digit', () => {
    expect(rule(css(), '.amount')).not.toContain('tabular-nums');
  });

  it('set the shop tile apart from what is above and below it', () => {
    expect(rule(css(), '.how')).toContain('margin-block: 16px');
    expect(rule(css(), '.how h3')).toContain('margin: 0 0 8px');
  });
});

describe('the bar over ticked products', () => {
  const css = () => read('modules/products/list/list.module.css');

  it('never breaks "3 ticked", and gives the count its own line on a phone', () => {
    expect(rule(css(), '.bulkCount strong')).toContain('white-space: nowrap');
    expect(rule(css(), '.bulkCount')).toContain('flex: 1 0 100%');
    expect(css()).toMatch(/@media \(min-width: 48rem\) \{[\s\S]*?\.bulkCount \{\s*flex: 1;/);
  });
});
