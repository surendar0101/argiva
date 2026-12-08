import type { SavedPrice } from '@argiva/domain';
import { z } from 'zod';

/**
 * A price as stored in a request, checked before anything reads it: a row with a missing or
 * unreadable price must not break the screens that list it.
 */
const savedPriceSchema = z.looseObject({
  beforeGstPaise: z.number().int(),
  finalPaise: z.number().int(),
  handSet: z.boolean(),
  input: z.looseObject({
    method: z.enum(['calculator', 'piece_rate']),
    rounding: z.looseObject({ stepPaise: z.number(), mode: z.string() }),
    gst: z.looseObject({ enabled: z.boolean(), rateBasisPoints: z.number() }),
  }),
});

/** The price in a request's `before` or `after.price`, or null if it cannot be read. */
export function readSavedPrice(value: unknown): SavedPrice | null {
  return savedPriceSchema.safeParse(value).success ? (value as SavedPrice) : null;
}

/** The requested price of a price request, from its stored `after`. */
export const requestedPrice = (after: unknown): SavedPrice | null =>
  readSavedPrice((after as { price?: unknown } | null | undefined)?.price);
