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
  /**
   * What was changed from somewhere else: the version that must be on screen. `mineAt` is set while
   * the only such change is one the person's own account made, at that version: it may yet prove to
   * be a save of this page's whose answer was lost.
   */
  interface Need {
    version: number;
    mineAt: number | null;
  }
  const fields = new Map<string, Need>();
  const parts = new Map<Elsewhere['what'], Need & { part: Elsewhere }>();
  /** Versions this page's own field saves made. */
  const ours = new Set<number>();
  /** The newest version the page has loaded: what it holds is on the screen. */
  let shown = initial;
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
  /** A change this page made itself. */
  const isOwn = (change: { mine?: boolean; version?: number }) => Boolean(change.mine) && ours.has(change.version ?? NaN);
  const blocks = (change: { mine?: boolean; version?: number }) => !isOwn(change) && !((change.version ?? Infinity) <= shown);
  const need = (before: Need | undefined, change: { mine?: boolean; version?: number }, version: number): Need => {
    const mineAt = change.mine ? (change.version ?? null) : null;
    // A replayed older answer never lowers the version that must be on screen.
    return { version: Math.max(version, before?.version ?? 0), mineAt: before && before.mineAt !== mineAt ? null : mineAt };
  };
  /** This page's save made `version`, so nothing the account did there is from somewhere else. */
  function claim(version: number) {
    ours.add(version);
    for (const [name, entry] of fields) if (entry.mineAt === version) fields.delete(name);
    let removed = false;
    for (const [what, entry] of parts) if (entry.mineAt === version) removed = parts.delete(what);
    if (removed) listParts();
  }

  return {
    /** Sent with field saves. */
    seen: () => seen,
    /**
     * Everything up to here has been reported to this page or is on it. `seen` can be further, past
     * changes nobody has named to it, until that version is loaded.
     */
    reported: () => (unnamed ? shown : seen),
    action: () => action,
    outOfDate,
    parts: () => partList,
    stale: (name: string) => fields.has(name),
    isOwn,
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
      const needed = fields.get(name)?.version;
      if (needed !== undefined && (known.get(name)?.version ?? initial) >= needed) fields.delete(name);
      settle();
    },
    /** `wrote`: this save made `version`. */
    answered(version: number, others: readonly OtherChange[], elsewhere: readonly Elsewhere[], unexplained = false, wrote = false) {
      seen = Math.max(seen, version);
      if (wrote) claim(version);
      const changed = others.filter(blocks);
      const changedParts = elsewhere.filter(blocks);
      for (const change of changed) fields.set(change.field, need(fields.get(change.field), change, version));
      for (const part of changedParts) {
        const before = parts.get(part.what);
        const newer = before && (before.part.version ?? 0) > (part.version ?? 0) ? before.part : part;
        parts.set(part.what, { part: newer, ...need(before, part, version) });
      }
      if (changedParts.length) listParts();
      if (unexplained) unnamed = Math.max(unnamed, version);
      // The account's own changes hold the action version back only until they are shown.
      if (!unexplained && [...changed, ...changedParts].every((change) => change.mine)) clean = Math.max(clean, version);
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
      shown = Math.max(shown, version);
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
