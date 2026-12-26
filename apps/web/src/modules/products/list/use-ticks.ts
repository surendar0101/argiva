/**
 * The ticked products. Kept in this tab under the person's name, over filters and screens, until
 * "Clear ticks" or sign-out (lib/clear-price-work.ts names the keys and wipes them).
 */
import { useEffect, useRef, useState } from 'react';

function read(key: string | undefined): string[] {
  if (!key || typeof window === 'undefined') return [];
  try {
    const found: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? '[]');
    return Array.isArray(found) ? found.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function useTicks(key: string | undefined) {
  // Nothing drawn outside select mode depends on these, so the server's page still matches.
  const [ticks, setTicks] = useState<ReadonlySet<string>>(() => new Set(read(key)));
  /** The row last ticked, where a Shift-click starts from. */
  const anchor = useRef<string | null>(null);

  useEffect(() => {
    if (!key) return;
    try {
      if (ticks.size) window.sessionStorage.setItem(key, JSON.stringify([...ticks]));
      else window.sessionStorage.removeItem(key);
    } catch {
      // Storage refused: they last as long as the screen.
    }
  }, [key, ticks]);

  const set = (ids: string[], on: boolean) =>
    setTicks((before) => {
      const next = new Set(before);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  /** One row, or with `range` every row from the last one to it. */
  const toggle = (id: string, shown: string[], range: boolean) => {
    const from = range && anchor.current ? shown.indexOf(anchor.current) : -1;
    const to = shown.indexOf(id);
    const ids = from < 0 || to < 0 ? [id] : shown.slice(Math.min(from, to), Math.max(from, to) + 1);
    anchor.current = id;
    set(ids, !ticks.has(id));
  };

  return { ticks, set, toggle, keep: (ids: string[]) => setTicks(new Set(ids)) };
}
