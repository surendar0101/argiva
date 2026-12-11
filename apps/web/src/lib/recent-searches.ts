/**
 * The searches a shopper made, kept on this device only, in `localStorage`. Nothing is sent
 * anywhere. Every use is wrapped, so a blocked, full or corrupt store never breaks the page; it
 * just remembers nothing.
 */

export const RECENT_KEY = 'argiva:recent-searches';
const KEEP = 8;
const MIN_LENGTH = 2;
const MAX_LENGTH = 60;

/** Seven or more digits (spaces, dots, dashes and brackets allowed between them) or an "@": a phone number or an email. */
export function looksPersonal(text: string): boolean {
  return text.includes('@') || /\d(?:[\s().-]*\d){6,}/.test(text);
}

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();

function usable(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const text = clean(value);
  return text.length >= MIN_LENGTH && text.length <= MAX_LENGTH && !looksPersonal(text);
}

export function readRecentSearches(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const found: string[] = [];
    for (const entry of parsed) {
      if (!usable(entry)) continue;
      const text = clean(entry);
      if (seen.has(text.toLowerCase())) continue;
      seen.add(text.toLowerCase());
      found.push(text);
    }
    return found.slice(0, KEEP);
  } catch {
    return [];
  }
}

/** Call only for a search that was submitted or that led to a click. Phone-like and email-like text is never kept. */
export function rememberSearch(text: string): void {
  const search = clean(text);
  if (!usable(search)) return;
  try {
    const rest = readRecentSearches().filter((one) => one.toLowerCase() !== search.toLowerCase());
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([search, ...rest].slice(0, KEEP)));
  } catch {
    // Blocked or full: nothing is remembered.
  }
}

export function forgetSearches(): void {
  try {
    window.localStorage.removeItem(RECENT_KEY);
  } catch {
    // Blocked: nothing to forget.
  }
}
