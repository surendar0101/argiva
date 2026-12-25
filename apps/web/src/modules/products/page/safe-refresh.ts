/**
 * Reading the page again when nothing asked the server to change. A refresh by someone who has been
 * signed out leaves for sign-in, and one without a network loads the whole page: either way what is
 * typed and the photos that wait are gone. So the server is asked first.
 */
import { useCallback } from 'react';
import type { ProductDesk } from '../desk';
import { useProductRouter } from '../nav';
import type { SaveEngine } from '../saves/engine';
import { useSaves } from '../saves/use-field';

const running = new WeakSet<SaveEngine>();
/** A read that was wanted and has not happened: tried again when the person or the network is back. */
const owed = new WeakSet<SaveEngine>();
export const owesRead = (engine: SaveEngine) => owed.has(engine);

export function useSafeRefresh(desk: ProductDesk, productId: string) {
  const engine = useSaves();
  const router = useProductRouter();
  return useCallback(async () => {
    owed.add(engine);
    // Under an open sheet, what a colleague changed would count as seen.
    const blocked = () => engine.page().offline || document.querySelector('dialog[open]') !== null;
    if (running.has(engine) || blocked()) return;
    running.add(engine);
    try {
      if ((await desk.mayStillSave(productId)) === null && !blocked()) {
        owed.delete(engine);
        router.refresh();
      }
    } catch {
      // No answer: it stays owed.
    } finally {
      running.delete(engine);
    }
  }, [desk, productId, engine, router]);
}
