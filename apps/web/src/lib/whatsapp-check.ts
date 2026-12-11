import { normaliseWhatsapp } from '@argiva/domain';
import { refuse, type PricingRefusal } from './refusal-messages';

/**
 * What the Ask on WhatsApp setting accepts, shared by the service and the practice area so that both
 * refuse in the same words. `typed` is the number as typed; empty is fine only while the link is off.
 * An unreadable number is refused either way.
 */
export function checkWhatsapp(enabled: boolean, typed: string): { ok: true; number: string | null } | PricingRefusal {
  const text = typed.trim();
  const number = text ? normaliseWhatsapp(text) : null;
  if (text && !number) return refuse('invalid_whatsapp_number');
  if (enabled && !number) return refuse('whatsapp_number_required');
  return { ok: true, number };
}
