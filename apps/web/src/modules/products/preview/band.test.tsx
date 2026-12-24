import { describe, expect, it } from 'vitest';
import { bandMessage, type Facts } from './facts';

export const facts = (over: Partial<Facts> = {}): Facts => ({
  state: 'draft',
  customersSee: false,
  missing: [],
  blockers: [],
  hasWaiting: false,
  samplesLeftOut: false,
  ...over,
});

const say = (over: Partial<Facts>, how: { waiting?: boolean; practice?: boolean } = {}) =>
  bandMessage(facts(over), { waiting: false, practice: false, ...how });

describe('the band message', () => {
  it.each<[string, Partial<Facts>, string]>([
    ['a ready draft', {}, 'Preview. Customers cannot see this yet.'],
    ['a draft that is not ready', { missing: ['photo', 'priced_stock'] }, 'Preview. Customers cannot see this yet. Missing: photo, price.'],
    ['a live product', { state: 'published', customersSee: true }, 'Preview. This product is live: customers see this page now.'],
    ['an archived product', { state: 'archived', missing: ['photo'] }, 'Preview. This product is archived. Customers cannot see it.'],
    [
      'a published product in a category that is off',
      { state: 'published', blockers: ['category_off'] },
      'Preview. Customers cannot see this. This product’s shop category is deactivated.',
    ],
    [
      'a draft in a category that is off',
      { blockers: ['category_off'] },
      'Preview. Customers cannot see this yet. This product’s shop category is deactivated, so it cannot be published. Choose an active category under Basics.',
    ],
    [
      'retired silver and sample photos',
      { missing: ['care'], blockers: ['silver_retired', 'sample_photo'] },
      'Preview. Customers cannot see this yet. Missing: care. This product’s silver category is deactivated, so it cannot be published. Activate it on Categories, or choose an active one under Basics. Replace the sample photos before publishing.',
    ],
  ])('%s', (_name, over, message) => {
    expect(say(over)).toBe(message);
  });

  it('says only that waiting prices are on, whatever the product', () => {
    expect(say({ state: 'published', customersSee: true, hasWaiting: true }, { waiting: true })).toBe(
      'Preview with waiting prices. Customers do not see these.',
    );
  });

  it('says that practice is practice', () => {
    expect(say({ missing: ['photo'] }, { practice: true })).toBe('Preview. Practice only. Customers never see this.');
  });
});
