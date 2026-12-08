/**
 * The rules for names and charge lines, shared by the services and the practice area.
 */
import type { ChargeLine } from '@argiva/pricing';
import { z } from 'zod';
import {
  HAS_LETTER_OR_NUMBER,
  MAX_AMOUNT_PAISE,
  MAX_LINE_NAME_LENGTH,
  MAX_LINES,
  MAX_NAME_LENGTH,
  MAX_PERCENT_BASIS_POINTS,
  PLAIN_TEXT,
} from './pricing-limits';
import { MESSAGES } from './refusal-messages';

/** Text kept as typed apart from surrounding spaces, in one Unicode form so equal names compare equal. */
export const label = (max: number, message: string) =>
  z
    .string(message)
    .transform((text) => text.normalize('NFC').trim())
    .pipe(z.string().min(1, message).max(max, message).regex(PLAIN_TEXT, message).regex(HAS_LETTER_OR_NUMBER, message));

export const nameSchema = label(MAX_NAME_LENGTH, MESSAGES.invalid_name);

export const VALUE_MESSAGE = 'enter an amount that is zero or more and not too large.';

export const lineSchema = z
  .object(
    {
      id: z.string('remove it and add it again.').regex(/^[A-Za-z0-9_-]{1,64}$/, 'remove it and add it again.'),
      name: label(MAX_LINE_NAME_LENGTH, 'enter a name of up to 60 characters.'),
      basis: z.enum(['fixed', 'per_gram', 'percent'], 'choose fixed rupees, rupees per gram or percent.'),
      value: z.number(VALUE_MESSAGE).int(VALUE_MESSAGE).min(0, VALUE_MESSAGE).max(MAX_AMOUNT_PAISE, VALUE_MESSAGE),
      percentOf: z.unknown().optional(),
      customerVisible: z.boolean('say whether customers may see it.'),
    },
    'remove it and add it again.',
  )
  .transform(({ id, name, basis, value, percentOf, customerVisible }, context): ChargeLine => {
    if (basis !== 'percent') return { id, name, basis, value, customerVisible };
    const fail = (message: string) => {
      context.addIssue({ code: 'custom', message });
      return z.NEVER;
    };
    if (percentOf !== 'silver_value' && percentOf !== 'running_total') return fail('choose what the percentage is of.');
    if (value > MAX_PERCENT_BASIS_POINTS) return fail('enter a percentage of 1000 or less.');
    return { id, name, basis, value, percentOf, customerVisible };
  });

const TOO_MANY_LINES = `Use at most ${MAX_LINES} charges.`;

export const linesSchema = z
  .array(lineSchema, MESSAGES.invalid_lines)
  .max(MAX_LINES, TOO_MANY_LINES)
  .refine((lines) => new Set(lines.map((line) => line.id)).size === lines.length, 'Two charges are the same entry. Remove one and add it again.');

export const activeSchema = z.boolean(MESSAGES.invalid_status);
