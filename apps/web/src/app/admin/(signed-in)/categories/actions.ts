'use server';

import { revalidatePath } from 'next/cache';
import type { PricingFormState } from '../../../../components/admin/form-state';
import { refusalAnswer, savedAnswer, unreadAnswer } from '../../../../lib/pricing-answer';
import { readCategoryForm } from '../../../../lib/pricing-form';
import { saveCategory } from '../../../../server/admin/categories';
import { openAdminAction } from '../../../../server/admin/open-admin';

/** Owner: saved at once. Manager: sent for approval. The service checks the role again. */
export async function saveCategoryAction(data: FormData): Promise<PricingFormState> {
  const gate = await openAdminAction('pricing.edit');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const read = readCategoryForm(data);
  if (!read.ok) return unreadAnswer(read);
  const result = await saveCategory(gate.viewer, read.input);
  // A refusal leaves the screen as it is, so nothing typed is lost.
  if (!result.ok) return refusalAnswer(result);
  revalidatePath('/admin', 'layout');
  return savedAnswer(result);
}
