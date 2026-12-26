/**
 * The ticked products. Kept in this tab under the person's name, over filters and screens, until
 * "Clear ticks" or sign-out (lib/clear-price-work.ts wipes every `argiva.admin.picked.` key).
 */
import { useEffect, useRef, useState } from 'react';

const keyOf = (person: string) => `argiva.admin.picked.ticks.${person}`;

function read(person: string | undefined): string[] {
  if (!person || typeof window === 'undefined') return [];
  try {
    const found: unknown = JSON.parse(window.sessionStorage.getItem(keyOf(person)) ?? '[]');
    return Array.isArray(found) ? found.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function useTicks(person: string | undefined) {
  // Nothing drawn outside select mode depends on these, so the server's page still matches.
  const [ticks, setTicks] = useState<ReadonlySet<string>>(() => new Set(read(person)));
  /** The row last ticked, where a Shift-click starts from. */
  const anchor = useRef<string | null>(null);

  useEffect(() => {
    if (!person) return;
    try {
      if (ticks.size) window.sessionStorage.setItem(keyOf(person), JSON.stringify([...ticks]));
      else window.sessionStorage.removeItem(keyOf(person));
    } catch {
      // Storage refused: they last as long as the screen.
    }
  }, [person, ticks]);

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
