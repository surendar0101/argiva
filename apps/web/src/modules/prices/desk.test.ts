import { beforeEach, describe, expect, it, vi } from 'vitest';
import { realDesk } from './desk';

const m = vi.hoisted(() => ({
  saveRatesAction: vi.fn(),
  reviewAction: vi.fn(),
  publishAction: vi.fn(),
  whyAction: vi.fn(),
  pieceRateAction: vi.fn(),
  previewOffersAction: vi.fn(),
  saveOffersAction: vi.fn(),
  offersAction: vi.fn(),
  silverRatesAction: vi.fn(),
}));
vi.mock('../../app/admin/(signed-in)/prices/actions', () => m);

beforeEach(() => vi.resetAllMocks());

describe('the real price desk', () => {
  const desk = () => realDesk({ id: 'u1', role: 'manager' });

  it('says who is at it', () => {
    expect(desk()).toMatchObject({ space: 'real', role: 'manager', person: 'u1' });
  });

  it.each([
    ['saveRates', 'saveRatesAction'],
    ['review', 'reviewAction'],
    ['publish', 'publishAction'],
    ['why', 'whyAction'],
    ['previewOffers', 'previewOffersAction'],
    ['saveOffers', 'saveOffersAction'],
  ] as const)('sends %s to its action with whose screen it is', async (method, action) => {
    const input = { marker: method };
    m[action].mockResolvedValue('answer');
    expect(await (desk()[method] as (input: unknown) => Promise<unknown>)(input)).toBe('answer');
    expect(m[action]).toHaveBeenCalledWith(input, 'u1');
  });

  it.each([
    ['pieceRate', 'pieceRateAction'],
    ['offers', 'offersAction'],
    ['silverRates', 'silverRatesAction'],
  ] as const)('asks %s of its action', async (method, action) => {
    m[action].mockResolvedValue('answer');
    expect(await desk()[method]()).toBe('answer');
    expect(m[action]).toHaveBeenCalledWith('u1');
  });
});
