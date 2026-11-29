'use server';

import { revalidatePath } from 'next/cache';
import type { FormState } from '../../../components/admin/form-state';
import { setGuideDismissed } from '../../../server/admin/guide';
import { openAdminAction } from '../../../server/admin/open-admin';

/* Skip the getting-started guide, or show it again. Nothing is read from the form. */

async function change(dismissed: boolean, done: string): Promise<FormState> {
  const gate = await openAdminAction('pricing.view');
  if (!gate.allowed) return { status: 'error', message: gate.message };
  const result = await setGuideDismissed(gate.viewer, dismissed);
  if (!result.ok) return { status: 'error', message: result.message };
  revalidatePath('/admin', 'layout');
  return { status: 'success', message: done };
}

export async function skipGuideAction(): Promise<FormState> {
  return change(true, 'The guide is hidden. You can show it again here or on the Help page.');
}

export async function showGuideAction(): Promise<FormState> {
  return change(false, 'The guide is on the Home page again.');
}
