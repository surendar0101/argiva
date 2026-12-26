/**
 * The price work kept in this tab (ticks, typed prices and rates, the products picked for Change
 * many) is wiped when the person signs out. A session that merely ends keeps it.
 */
const KEPT = ['argiva.rate-change.', 'argiva.change-many.', 'argiva.admin.picked.'];

/** The tab's own store, or null where the browser refuses it. */
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function clearPriceWork(storage: Storage | null = tabStorage()): void {
  if (!storage) return;
  try {
    const keys = Array.from({ length: storage.length }, (_, at) => storage.key(at));
    for (const key of keys) if (key && KEPT.some((start) => key.startsWith(start))) storage.removeItem(key);
  } catch {
    // Refused: each screen still restores for the same person only.
  }
}
