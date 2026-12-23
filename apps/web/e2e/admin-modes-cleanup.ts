/** What the both-modes rows seeded, to be removed when their test ends. A worker runs one test at a time. */
const waiting: (() => Promise<unknown>)[] = [];

export const removeLater = (remove: () => Promise<unknown>) => void waiting.push(remove);

/** The newest first, so what was made last goes before what it points to. */
export async function removeSeeded() {
  const failed: unknown[] = [];
  for (const remove of waiting.splice(0).reverse()) await remove().catch((error: unknown) => failed.push(error));
  if (failed.length) throw new AggregateError(failed, `Could not remove ${failed.length} of the seeded rows`);
}
