/**
 * Publish, unpublish, archive, restore, their Undo and copy. None is a field: the saves on their way
 * are waited for, nothing is done over something unsaved, field saving is held, the version the page
 * really shows is sent, and the engine is told what came back.
 */
import { useProductRouter } from '../nav';
import { isRedirect } from '../../../components/admin/products/photos-flow';
import { useEffect, useRef, useState } from 'react';
import type { FormAction } from '../../../components/admin/products/step-form';
import type { PricingFormState } from '../../../components/admin/form-state';
import type { ProductDesk } from '../desk';
import { useSaves } from '../saves/use-field';

/** How long an action waits for saves on their way. Past this it gives up and never runs later. */
export const ACTION_WAIT_MS = 10_000;

export type ActionSaid = { words: string; signIn?: boolean };
export type ActionDone = Extract<PricingFormState, { status: 'saved' }>;

export interface RunOptions {
  /** For bringing an archived product back: see `run`. */
  past?: boolean;
  /** Said when the action was sent and nothing came back. */
  noAnswer?: string;
  /** The server answered the action, and said no. */
  refused?: (answer: Extract<PricingFormState, { status: 'error' }>) => void;
}

export function useProductActions(desk: ProductDesk, productId: string) {
  const engine = useSaves();
  const router = useProductRouter();
  const [clock] = useState(() => desk.saves());
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<ActionSaid | null>(null);
  // Set at once, so that a second tap before the drawing does nothing.
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  /**
   * `nothing` says what did not happen: "nothing was published". `past` is for bringing an archived
   * product back, which is the way out for what was typed while it was archived and is still held.
   */
  async function run(
    name: string,
    nothing: string,
    action: FormAction,
    /** A function is asked when it is sent. */
    fields: Record<string, string> | (() => Record<string, string>) = {},
    { past = false, noAnswer = 'No answer came. Reload the page to see how the product is now.', refused }: RunOptions = {},
  ): Promise<ActionDone | null> {
    if (running.current) return null;
    running.current = true;
    setBusy(name);
    setSaid(null);
    let release = () => {};
    try {
      let stop = () => {};
      const idle = await Promise.race([
        engine.idle().then(() => true),
        new Promise<boolean>((resolve) => {
          stop = clock.wait(ACTION_WAIT_MS, () => resolve(false));
        }),
      ]);
      stop();
      // Left the page while waiting: nothing is done behind their back.
      if (!alive.current) return null;
      if (!idle) {
        setSaid({ words: `Your changes are still being saved, so ${nothing}. Try again in a moment.` });
        return null;
      }
      const unsaved = () => {
        if (past || !engine.page().unsaved) return false;
        setSaid({ words: `Something on this page is not saved yet, so ${nothing}. Save it, then try again.` });
        return true;
      };
      if (unsaved()) return null;
      release = engine.hold();
      const refusal = await desk.mayStillSave(productId);
      if (!alive.current) return null;
      if (refusal) {
        setSaid({ words: refusal.message, signIn: refusal.reason === 'signed_out' });
        return null;
      }
      // Something may have been typed while that was being asked.
      if (unsaved()) return null;
      const data = new FormData();
      data.set('id', productId);
      data.set('expectedVersion', String(engine.page().actionVersion));
      for (const [key, value] of Object.entries(typeof fields === 'function' ? fields() : fields)) data.set(key, value);
      // A copy answers by going to the new product, so there may be no answer to read.
      const answer = (await action(data)) as PricingFormState | undefined;
      if (answer?.status === 'saved') {
        if (answer.target) engine.seen(answer.target.version);
        return answer;
      }
      if (answer?.status === 'error') {
        setSaid({ words: answer.message });
        if (answer.reload) router.refresh();
        refused?.(answer);
      }
      return null;
    } catch (error) {
      if (isRedirect(error)) throw error;
      setSaid({ words: noAnswer });
      return null;
    } finally {
      release();
      running.current = false;
      if (alive.current) setBusy(null);
    }
  }
  return { run, busy, said, setSaid };
}
