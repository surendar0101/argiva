/**
 * What the open page holds that is not saved, for Sign out to ask about. Any part of a page that keeps
 * typing of its own adds itself, naming each change once; a change also kept on the device is named
 * `product/field`, so that it is counted once.
 */
type Source = () => readonly string[];
const sources = new Set<Source>();

/** Returns how to leave. */
export function countsUnsaved(source: Source): () => void {
  sources.add(source);
  return () => void sources.delete(source);
}

export const openPageUnsaved = (): string[] => [...sources].flatMap((source) => source());
