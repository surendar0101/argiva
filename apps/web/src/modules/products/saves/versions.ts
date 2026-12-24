import type { Elsewhere, OtherChange } from './engine';

/**
 * Which product version this page really holds. Two things depend on it: an older value (a late page
 * read, a replayed answer) never replaces a newer one, and a change by someone else counts as seen
 * only once the screen shows it. Until then the version used by actions (publish, sizes) stays, so
 * nothing is saved over a change the person has not seen.
 */
export function createVersions(initial: number, values: Record<string, unknown>) {
  /** The newest value of each field known to the page, and the version it is from. */
  const known = new Map(Object.entries(values).map(([name, value]) => [name, { value, version: initial }]));
  /** Fields and parts someone else changed, by the version that must be on screen. */
  const fields = new Map<string, number>();
  const parts = new Map<Elsewhere['what'], { part: Elsewhere; version: number }>();
  let partList: Elsewhere[] = [];
  /** A version with a change that History cannot name, not loaded yet; 0 if none. */
  let unnamed = 0;
  let seen = initial;
  /** The newest version loaded or saved with nothing by others in it. */
  let clean = initial;
  let action = initial;

  const outOfDate = () => fields.size > 0 || parts.size > 0 || unnamed > 0;
  const settle = () => {
    if (!outOfDate()) action = Math.max(action, clean);
  };
  const listParts = () => (partList = [...parts.values()].map((entry) => entry.part));

  return {
    /** Sent with field saves. */
    seen: () => seen,
    action: () => action,
    outOfDate,
    parts: () => partList,
    stale: (name: string) => fields.has(name),
    value: (name: string): unknown => known.get(name)?.value ?? null,
    /** A value as of `version`; false if the page already has a newer one. */
    offer(name: string, version: number, value: unknown): boolean {
      if (version < (known.get(name)?.version ?? initial)) return false;
      known.set(name, { value, version });
      return true;
    },
    /** What a clash showed to be stored: newer than anything read at a version already seen. */
    learned(name: string, value: unknown) {
      known.set(name, { value, version: seen + 1 });
    },
    /** The screen now shows the newest value of this field. */
    shows(name: string) {
      const needed = fields.get(name);
      if (needed !== undefined && (known.get(name)?.version ?? initial) >= needed) fields.delete(name);
      settle();
    },
    answered(version: number, others: readonly OtherChange[], elsewhere: readonly Elsewhere[], unexplained = false) {
      seen = Math.max(seen, version);
      for (const { field } of others) fields.set(field, version);
      for (const part of elsewhere) parts.set(part.what, { part, version });
      if (elsewhere.length) listParts();
      if (unexplained) unnamed = Math.max(unnamed, version);
      if (!others.length && !elsewhere.length && !unexplained) clean = Math.max(clean, version);
      settle();
    },
    /** An action of the person's own, which the server allows only on a version that is up to date. */
    acted(version: number) {
      seen = Math.max(seen, version);
      clean = Math.max(clean, version);
      settle();
    },
    /** The page has loaded this version: its parts are on screen. Its fields are offered one by one. */
    loaded(version: number) {
      seen = Math.max(seen, version);
      clean = Math.max(clean, version);
      let removed = false;
      for (const [what, entry] of parts) if (version >= entry.version) removed = parts.delete(what);
      if (removed) listParts();
      if (version >= unnamed) unnamed = 0;
      settle();
    },
  };
}
