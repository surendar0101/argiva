'use server';

/** It never redirects, so that the choice stays on the page. */
import { can, type PricingMethod, type Tracking } from '@argiva/domain';
import { revalidatePath } from 'next/cache';
import { keptOverrides } from '../../../../lib/product-charges';
import type { PricingRefusalReason } from '../../../../lib/refusal-messages';
import { openAdminSaveAs } from '../../../../server/admin/open-admin';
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

export type SetupAnswer =
  | { status: 'saved'; version: number }
  | { status: 'error'; message: string; reason?: PricingRefusalReason };

/** `person`: whose page sends this (see `openAdminSaveAs`). */
export async function saveSetupAction(change: SetupChange & { person: string }): Promise<SetupAnswer> {
  const gate = await openAdminSaveAs('products.edit', change?.person);
  if (!gate.allowed) return { status: 'error', reason: gate.refusal.reason, message: gate.refusal.message };
  const { id, expectedVersion, tracking, method, silverCategoryId } = change ?? ({} as SetupChange);
  const read = await getProduct(gate.viewer, id);
  if (!read.ok) return { status: 'error', message: read.message };
  const { product } = read;
  const next = {
    method: method ?? product.method,
    silverCategoryId: method === 'calculator' ? (silverCategoryId ?? null) : product.silverCategoryId,
  };
  // The service refuses a version that is no longer the newest, so nothing read here can write over a later save.
  const result = await updateProduct(gate.viewer, {
    ...product,
    id,
    expectedVersion,
    tracking: tracking ?? product.tracking,
    method: next.method,
    ...(method === 'calculator' ? { silverCategoryId: next.silverCategoryId } : {}),
    // As the older details form: charge changes belong to one silver type's charges.
    lineOverrides: keptOverrides(can(gate.viewer.role, 'products.price'), product, next),
    ...(method === 'piece_rate'
      ? { purity: product.composition.purity, finish: product.composition.finish, purityVerified: product.composition.purityVerified }
      : {}),
  });
  if (!result.ok) return { status: 'error', message: result.message };
  revalidatePath('/admin', 'layout');
  return { status: 'saved', version: result.version };
}
