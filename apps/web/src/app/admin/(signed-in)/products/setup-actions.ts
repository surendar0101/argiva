'use server';

import type { PricingMethod, Tracking } from '@argiva/domain';
import { revalidatePath } from 'next/cache';
import { openAdminAction } from '../../../../server/admin/open-admin';
import { getProduct } from '../../../../server/admin/product-reads';
import { updateProduct } from '../../../../server/admin/products';

/** A change of how a product is counted or priced: what a full save of its details would change. */
export interface SetupChange {
  id: string;
  expectedVersion: number;
  tracking?: Tracking;
  method?: PricingMethod;
  /** Needed when the price is to be worked out; the other way round the silver stays as it is. */
  silverCategoryId?: string;
}

export type SetupAnswer = { status: 'saved'; version: number } | { status: 'error'; message: string };

export async function saveSetupAction(change: SetupChange): Promise<SetupAnswer> {
  const gate = await openAdminAction('products.edit');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const { id, expectedVersion, tracking, method, silverCategoryId } = change ?? ({} as SetupChange);
  const read = await getProduct(gate.viewer, id);
  if (!read.ok) return { status: 'error', message: read.message };
  const { product } = read;
  // The service refuses a version that is no longer the newest, so nothing read here can write over a later save.
  const result = await updateProduct(gate.viewer, {
    ...product,
    id,
    expectedVersion,
    tracking: tracking ?? product.tracking,
    method: method ?? product.method,
    ...(method === 'calculator' ? { silverCategoryId: silverCategoryId ?? null } : {}),
    ...(method === 'piece_rate'
      ? { purity: product.composition.purity, finish: product.composition.finish, purityVerified: product.composition.purityVerified }
      : {}),
  });
  if (!result.ok) return { status: 'error', message: result.message };
  revalidatePath('/admin', 'layout');
  return { status: 'saved', version: result.version };
}
