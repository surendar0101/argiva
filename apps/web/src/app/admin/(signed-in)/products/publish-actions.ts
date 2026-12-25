'use server';

import { revalidatePath } from 'next/cache';
import type { PricingFormState } from '../../../../components/admin/form-state';
import { refusedAt } from '../../../../lib/product-answer';
import { openAdminAction } from '../../../../server/admin/open-admin';
import { publishProduct, unpublishProduct } from '../../../../server/admin/publishing';

/* Publishing and unpublishing: the guard first, then the service, which checks the role again. */

async function change(data: FormData, run: typeof publishProduct, done: string): Promise<PricingFormState> {
  const gate = await openAdminAction('products.manage');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const id = data.get('id');
  const seen = data.get('seenPrices');
  const result = await run(gate.viewer, {
    id: typeof id === 'string' ? id : '',
    expectedVersion: Number(data.get('expectedVersion') || Number.NaN),
    // Not sent, it matches no priced product, so nothing is published unseen.
    seenPrices: typeof seen === 'string' ? seen : '',
  });
  if (!result.ok) return refusedAt(result);
  revalidatePath('/admin', 'layout');
  return { status: 'saved', message: done, target: { id: result.id, version: result.version } };
}

export async function publishProductAction(data: FormData): Promise<PricingFormState> {
  return change(data, publishProduct, 'Published. It is now in the shop.');
}

export async function unpublishProductAction(data: FormData): Promise<PricingFormState> {
  return change(data, unpublishProduct, 'Unpublished. It is a draft again.');
}
