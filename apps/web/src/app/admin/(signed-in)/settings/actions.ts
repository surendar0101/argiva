'use server';

import { revalidatePath } from 'next/cache';
import type { PricingFormState } from '../../../../components/admin/form-state';
import { refusalAnswer, unreadAnswer } from '../../../../lib/pricing-answer';
import { readSettingsForm, readWhatsappForm } from '../../../../lib/pricing-form';
import { openAdminAction } from '../../../../server/admin/open-admin';
import { saveSettings } from '../../../../server/admin/settings';
import { saveWhatsapp } from '../../../../server/shop-settings';

/** Rounding and GST. Owner only; the service checks the role again. */
export async function saveSettingsAction(data: FormData): Promise<PricingFormState> {
  const gate = await openAdminAction('settings.edit');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const read = readSettingsForm(data);
  if (!read.ok) return unreadAnswer(read);
  const result = await saveSettings(gate.viewer, read.input);
  if (!result.ok) return refusalAnswer(result);
  revalidatePath('/admin', 'layout');
  return { status: 'saved', message: 'Saved. The settings apply now.', target: { version: result.version } };
}

/** Ask on WhatsApp. Owner only; the service checks the role again. Shop pages show the change on the next visit. */
export async function saveWhatsappAction(data: FormData): Promise<PricingFormState> {
  const gate = await openAdminAction('settings.edit');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const read = readWhatsappForm(data);
  if (!read.ok) return unreadAnswer(read);
  const result = await saveWhatsapp(gate.viewer, read.input);
  if (!result.ok) return refusalAnswer(result);
  revalidatePath('/', 'layout');
  return { status: 'saved', message: 'Saved. Shoppers see the change on their next visit.', target: { version: result.version } };
}
