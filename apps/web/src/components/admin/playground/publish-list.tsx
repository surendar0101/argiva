'use client';

import { Button } from '@argiva/ui';
import { formatRupees } from '../../../lib/rupees';
import type { Ref } from 'react';
import styles from '../admin.module.css';
import { finalOf, plainProblem } from './explain-change';
import { priceText } from './item-card';
import playground from './playground.module.css';
import type { PracticeData, PracticeRow } from './practice-store';

/** What ticking or not ticking a row would do, in plain sentences. */
function notes(row: PracticeRow): string[] {
  const saved = finalOf(row.before);
  const next = finalOf(row.proposed);
  const keeps = saved === null ? 'it stays without a price' : `it stays ${formatRupees(saved)}`;
  const gstAdded = row.inputs.after.gst.enabled && !row.inputs.before.gst.enabled && saved !== null;
  if (!row.proposed.ok) {
    const noGst = gstAdded ? ' and no GST is added' : '';
    return [`No new price: ${plainProblem(row.proposed)} Left as it is, ${keeps}${noGst}.`];
  }
  const savedOwn = row.inputs.before.method === 'calculator' && row.before.ok && row.before.handSet;
  const own = row.handSet || savedOwn;
  const out: string[] = [];
  if (gstAdded) {
    out.push(
      savedOwn
        ? `Your own price ${formatRupees(saved)} was saved without GST. Left unticked, it stays ${formatRupees(saved)} and no GST is added.`
        : `This price was saved without GST. Left unticked, it stays ${formatRupees(saved)} and no GST is added.`,
    );
  } else if (own) {
    out.push(`Left unticked, ${keeps}.`);
  }
  if (row.handSet) {
    out.push(
      next === saved
        ? `Ticking would not change the amount; it removes your own price.`
        : `Ticking replaces your own price with the calculated ${formatRupees(next!)}.`,
    );
    const typed = finalOf(row.after);
    if (typed !== null && typed !== saved) {
      const gst = row.inputs.after.gst.enabled ? 'With GST your own price' : 'Your own price';
      out.push(`${gst} would come to ${formatRupees(typed)}. To save that instead, use “Save my own price” on this piece.`);
    }
  } else if (savedOwn) {
    out.push(`Ticking replaces your saved own price with the calculated ${formatRupees(next!)}.`);
  }
  return out;
}

export function PublishList({
  items,
  rows,
  ticked,
  held,
  said,
  saidRef,
  onTick,
  onPublish,
}: {
  items: PracticeData['items'];
  /** The listed rows only. */
  rows: PracticeRow[];
  ticked: (row: PracticeRow) => boolean;
  held: boolean;
  said: string;
  saidRef: Ref<HTMLParagraphElement>;
  onTick: (id: string, value: boolean) => void;
  onPublish: () => void;
}) {
  const name = (id: string) => items.find((item) => item.id === id)!.name;
  return (
    <section className={styles.form} aria-labelledby="practice-publish">
      <h2 id="practice-publish">Practice publish list</h2>
      <p className={styles.hint}>
        Shoppers would only ever see saved prices. Tick the new prices to save in practice. Where you typed your own price
        in place of a calculated one, it is left unticked. New piece rate prices are ticked. Nothing is published to the
        shop.
      </p>
      {rows.length === 0 ? (
        <p>Nothing to publish: every practice price matches its saved price.</p>
      ) : (
        <ul className={styles.people}>
          {rows.map((row) => {
            const id = `publish-${row.id}`;
            const about = notes(row);
            const flagged = row.handSet;
            return (
              <li key={row.id} className={styles.card}>
                <label className={styles.checkbox} htmlFor={id}>
                  <input
                    id={id}
                    type="checkbox"
                    checked={ticked(row)}
                    disabled={!row.proposed.ok}
                    aria-describedby={about.length || flagged ? `${id}-about` : undefined}
                    onChange={(event) => onTick(row.id, event.target.checked)}
                  />
                  <span>
                    <strong>{name(row.id)}</strong>: saved {priceText(row.before)}, new {priceText(row.proposed)}
                  </span>
                </label>
                {about.length || flagged ? (
                  <div id={`${id}-about`} className={playground.about}>
                    {flagged ? <strong className={styles.changed}>Hand-set price</strong> : null}
                    {about.map((note) => (
                      <p key={note}>{note}</p>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <div className={playground.start}>
        <Button disabled={held || rows.length === 0} onClick={onPublish}>
          Publish ticked prices (practice)
        </Button>
      </div>
      <p ref={saidRef} className={said ? styles.success : styles.quiet} role="status" tabIndex={-1}>
        {said}
      </p>
    </section>
  );
}
