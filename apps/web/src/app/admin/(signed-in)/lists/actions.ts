'use server';

import { revalidatePath } from 'next/cache';
import type { PricingFormState } from '../../../../components/admin/form-state';
import { unreadAnswer } from '../../../../lib/pricing-answer';
import { refusedAt } from '../../../../lib/product-answer';
import { readLimitForm, readSizeListForm, readTagForm } from '../../../../lib/product-form';
import { saveSizeList, saveTag } from '../../../../server/admin/lists';
import { openAdminAction } from '../../../../server/admin/open-admin';
import { saveLowStockLimit } from '../../../../server/admin/stock';

/* Owner and Manager; each service checks the role again. */

function saved(message: string): PricingFormState {
  revalidatePath('/admin', 'layout');
  return { status: 'saved', message };
}

export async function saveSizeListAction(data: FormData): Promise<PricingFormState> {
  const gate = await openAdminAction('lists.manage');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const read = readSizeListForm(data);
  if (!read.ok) return unreadAnswer(read);
  const result = await saveSizeList(gate.viewer, read.input);
  return result.ok ? saved('Size list saved.') : refusedAt(result, { invalid_name: 'name', duplicate_name: 'name' });
}

export async function saveTagAction(data: FormData): Promise<PricingFormState> {
  const gate = await openAdminAction('lists.manage');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const read = readTagForm(data);
  if (!read.ok) return unreadAnswer(read);
  const result = await saveTag(gate.viewer, read.input.kind, read.input.tag);
  return result.ok ? saved('Saved.') : refusedAt(result, { invalid_name: 'name', duplicate_name: 'name' });
}

export async function saveLowStockLimitAction(data: FormData): Promise<PricingFormState> {
  const gate = await openAdminAction('lists.manage');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const read = readLimitForm(data);
  if (!read.ok) return unreadAnswer(read);
  const result = await saveLowStockLimit(gate.viewer, read.input);
  return result.ok ? saved('Low-stock limit saved.') : refusedAt(result, { invalid_limit: 'limit' });
}
