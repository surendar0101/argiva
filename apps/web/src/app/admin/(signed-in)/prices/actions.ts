'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import type { PublishState } from '../../../../components/admin/form-state';
import { OUT_OF_STEP, publishedAnswer } from '../../../../lib/pricing-answer';
import { MESSAGES } from '../../../../lib/refusal-messages';
import { openAdminAction } from '../../../../server/admin/open-admin';
import { publishPrices, type PublishRow } from '../../../../server/admin/price-review';

/** The most prices published in one go. The service holds the same limit. */
const MAX_ROWS = 200;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Keeps only what the person may decide: which price, the version and final price they saw, and a typed price. */
function readRows(input: unknown): PublishRow[] | null {
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_ROWS) return null;
  const rows: PublishRow[] = [];
  for (const row of input as unknown[]) {
    if (!isRecord(row) || !isRecord(row.target)) return null;
    const { target, expectedVersion, expectedFinalPaise, typedPricePaise } = row;
    // The service checks every value; this only drops what was never asked for.
    rows.push({
      target: { type: target.type, id: target.id } as PublishRow['target'],
      expectedVersion: expectedVersion as number,
      expectedFinalPaise: expectedFinalPaise as number,
      ...(typedPricePaise === undefined ? {} : { typedPricePaise: typedPricePaise as number }),
    });
  }
  return rows;
}

/**
 * The Owner's prices apply at once and a Manager's are sent for approval. The browser sends only
 * which prices, the versions and final prices it saw, and any typed price; each price is worked out
 * again by the service.
 */
export async function publishPricesAction(input: unknown): Promise<PublishState> {
  const gate = await openAdminAction('products.price');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const rows = readRows(input);
  if (!rows) return { status: 'error', message: MESSAGES.invalid_details, reload: true };
  // This screen sends no token of its own yet, so each call is new; its screen is being replaced.
  const result = await publishPrices(gate.viewer, { token: randomUUID(), rows });
  if (!result.ok) return { status: 'error', message: result.message, ...(OUT_OF_STEP.has(result.reason) ? { reload: true } : {}) };
  revalidatePath('/admin', 'layout');
  return publishedAnswer(result);
}
