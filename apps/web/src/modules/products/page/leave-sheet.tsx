/**
 * The product page's leave guard (spec 2.11): a change the device does not keep, typing a button
 * saves, or a save on its way.
 */
import { useCallback } from 'react';
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import { LeaveGuard } from '../../../components/admin/price-sheets/leave-guard';
import { useProductRouter } from '../nav';
import type { SaveEngineOptions } from '../saves/engine';
import { useSaves } from '../saves/use-field';
import { useDrafts } from './drafts';
import styles from './page.module.css';

/** A save that arrives within this is waited for without a sheet. */
const QUICK_MS = 1000;

export function ProductLeaveGuard({ wait }: { wait: SaveEngineOptions['wait'] }) {
  const engine = useSaves();
  const { drafts } = useDrafts();
  const router = useProductRouter();
  const subscribe = useCallback(
    (changed: () => void) => {
      const stop = engine.subscribe(changed);
      const stopDrafts = drafts.subscribe(changed);
      return () => {
        stop();
        stopDrafts();
      };
    },
    [engine, drafts],
  );
  const fieldsAtRisk = () => {
    const page = engine.page();
    return page.sending || (page.unsaved > 0 && !page.keptOnDevice);
  };

  return (
    <LeaveGuard
      memory={drafts}
      subscribe={subscribe}
      atRisk={() => !engine.page().gone && (drafts.count().any || fieldsAtRisk())}
      // A clash or a refusal.
      refused={() => Boolean(engine.page().notSaved)}
      hold={(open) => (engine.page().keptOnDevice && !drafts.count().any ? wait(QUICK_MS, open) : null)}
      fallback={() => router.replace('/admin/products')}
      snapshot={() => Math.max(drafts.count().any ? 0 : 1, engine.page().unsaved)}
    >
      {(count, leaving) => {
        const typed = drafts.count();
        // Saving here is offered only for what a button saves; fields and photo uploads go by themselves.
        const savable = drafts.savable();
        const own = typed.photos + typed.words;
        // Worded as `typedTitle` does: one kind has its own word, and a mix is "changes".
        const total = count + own + typed.rows + typed.prices;
        const prices = typed.prices > 0 && total === typed.prices;
        const uploadsOnly = typed.photos > 0 && total === typed.photos;
        const thing = uploadsOnly ? 'photo' : prices ? 'price' : typed.rows > 0 && total === typed.rows ? 'row' : 'change';
        return (
          <ModalSheet title={`${total} ${thing}${total === 1 ? '' : 's'} not saved`} onClose={() => leaving.stay()}>
            <p className={styles.lead}>If you leave now, what is not saved yet may be lost.</p>
            {drafts.stuck.size ? <p>Some of it can no longer be saved: see “Not saved” on the page.</p> : null}
            <div className={styles.sheetActions}>
              {savable ? (
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => {
                    leaving.hide();
                    // What could not be saved says why at its row.
                    void drafts.saveAll().then((all) => leaving.saved(all));
                  }}
                >
                  {typed.prices && !typed.rows && !typed.words ? 'Save prices' : 'Save changes'}
                </button>
              ) : null}
              <button type="button" className={savable ? styles.button : styles.primary} onClick={() => leaving.stay()}>
                Stay
              </button>
              <button type="button" className={styles.button} onClick={() => leaving.leave()}>
                Leave without saving
              </button>
            </div>
          </ModalSheet>
        );
      }}
    </LeaveGuard>
  );
}
