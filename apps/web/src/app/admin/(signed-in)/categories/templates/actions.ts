'use server';

import { revalidatePath } from 'next/cache';
import type { PricingFormState } from '../../../../../components/admin/form-state';
import { refusalAnswer, savedAnswer, unreadAnswer } from '../../../../../lib/pricing-answer';
import { readTemplateForm } from '../../../../../lib/pricing-form';
import { openAdminAction } from '../../../../../server/admin/open-admin';
import { saveTemplate } from '../../../../../server/admin/templates';

/** Owner: saved at once. Manager: sent for approval. The service checks the role again. */
export async function saveTemplateAction(data: FormData): Promise<PricingFormState> {
  const gate = await openAdminAction('pricing.edit');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const read = readTemplateForm(data);
  if (!read.ok) return unreadAnswer(read);
  const result = await saveTemplate(gate.viewer, read.input);
  // A refusal leaves the screen as it is, so nothing typed is lost.
  if (!result.ok) return refusalAnswer(result);
  revalidatePath('/admin', 'layout');
  return savedAnswer(result);
}
