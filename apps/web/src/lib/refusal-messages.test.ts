import { describe, expect, it } from 'vitest';
import * as words from './refusal-messages';

const BANNED = /by piece|by count|piece[- ]rate|calculator|composition/i;
const ALL = ['name', 'code', 'category', 'photo', 'silver', 'description', 'care', 'priced_stock'] as const;

describe('refusal messages', () => {
  it('uses the words of the screens, not the old ones', () => {
    const said = [
      ...Object.values(words).filter((one): one is string => typeof one === 'string'),
      ...Object.values(words.MESSAGES),
      words.notReadyMessage(ALL),
      words.neededWhilePublishedMessage(ALL),
      words.liveProductNeedsMessage(ALL),
    ];
    expect(said.filter((one) => BANNED.test(one))).toEqual([]);
  });
});
