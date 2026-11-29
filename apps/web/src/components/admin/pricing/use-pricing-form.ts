'use client';

import { useState } from 'react';
import type { PricingFormState } from '../form-state';
import { useAdminAction } from '../use-admin-action';

/**
 * Runs a pricing save. Keeps the item and version this form started from, moving on only after its
 * own successful save: if the page is drawn again with newer values, saving is still refused as out
 * of date instead of overwriting them.
 */
export function usePricingForm<Target extends { id?: string; version: number }>(
  action: (data: FormData) => Promise<PricingFormState>,
  start: Target | null,
) {
  const [target, setTarget] = useState<{ id?: string; version: number } | null>(start);
  const form = useAdminAction(async (data: FormData) => {
    const answer = await action(data);
    if (answer.status === 'saved' && answer.target) setTarget(answer.target);
    return answer;
  });
  return { ...form, target };
}
