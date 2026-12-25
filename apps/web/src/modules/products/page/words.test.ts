import { describe, expect, it } from 'vitest';
import { choices, silver } from '../../../components/admin/products/fixtures';
import { clashWords, valueWords, withOwnLines } from './words';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const shown = (...breakdownLineIds: string[]) => ({ weight: true, perPair: false, breakdownLineIds });
const page = withOwnLines(choices, { silverCategoryId: silver.id, ownCharges: { added: [{ id: A, name: 'Stone' }] } });

describe('a stored value in words', () => {
  it('names the charge lines, the product’s own included', () => {
    expect(valueWords('shownFields', shown('design'), page)).toBe('weight, charge lines: Design charge');
    expect(valueWords('shownFields', shown('design', A), page)).toBe('weight, charge lines: Design charge, Stone');
    expect(valueWords('shownFields', shown(B), page)).toBe('weight, charge lines: 1 charge line (name not loaded)');
  });

  it.each([
    ['occasionIds', 'occasion'],
    ['styleIds', 'style'],
  ] as const)('counts %s it cannot name, and never says None for them', (field, kind) => {
    expect(valueWords(field, [A, B], null)).toBe(`2 ${kind}s (names not loaded)`);
    expect(valueWords(field, [choices.occasions[0]!.id, B], null)).toContain('not loaded');
    expect(valueWords(field, [], null)).toBe('None');
  });

  it.each([
    ['shownFields', shown(A), shown(B), page],
    ['occasionIds', [A], [B], null],
    ['styleIds', [A, B], [B, 'c'], choices],
    ['categoryId', A, B, null],
    ['silver', { silverCategoryId: A }, { silverCategoryId: B }, null],
  ] as const)('never says two different values of %s the same way', (field, mine, theirs, known) => {
    const [here, there] = clashWords(field, mine, theirs, known);
    expect(here).not.toBe(there);
  });
});
