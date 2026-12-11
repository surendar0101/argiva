/**
 * WhatsApp numbers, as the "Ask on WhatsApp" link needs them: digits only, with the country code
 * and no plus sign (what wa.me wants).
 */

const INDIA = '91';
const LOCAL_DIGITS = 10;
const MIN_DIGITS = 11;
const MAX_DIGITS = 15;

/**
 * Reads what a person typed. Spaces, hyphens, dots, brackets and one leading plus are ignored.
 * Ten digits are an Indian number; eleven starting with 0 are one with its trunk 0. Anything else
 * must be 11 to 15 digits that do not start with 0 (country code included). Otherwise null.
 */
export function normaliseWhatsapp(text: string): string | null {
  const digits = text.replace(/[\s\-.()]/g, '').replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === LOCAL_DIGITS) return `${INDIA}${digits}`;
  if (digits.length === MIN_DIGITS && digits.startsWith('0')) return `${INDIA}${digits.slice(1)}`;
  if (digits.length >= MIN_DIGITS && digits.length <= MAX_DIGITS && !digits.startsWith('0')) return digits;
  return null;
}

/** The click-to-chat link for a normalised number, with the first message filled in. */
export const whatsappLink = (number: string, message: string): string =>
  `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
