import { checkWhatsapp } from '../../../../lib/whatsapp-check';
import { MESSAGES } from '../../../../lib/refusal-messages';
import { change, stop } from './change';
import type { Outcome, PracticeProducts, TryAs } from './types';

/** The practice Ask on WhatsApp setting. Owner only, refusing in the real setting's words. Nothing is sent. */
export function saveWhatsapp(state: PracticeProducts, tryAs: TryAs, input: { enabled: boolean; number: string }): Outcome {
  return change(state, tryAs, 'settings.edit', (next) => {
    const checked = checkWhatsapp(input.enabled, input.number);
    if (!checked.ok) stop(checked.reason, checked.message);
    const saved = { enabled: input.enabled, number: checked.number ?? '' };
    if (JSON.stringify(next.whatsapp) === JSON.stringify(saved)) stop('nothing_changed', MESSAGES.nothing_changed);
    next.whatsapp = saved;
  });
}
