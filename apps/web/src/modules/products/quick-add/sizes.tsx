/** The sizes of the new product: the chips that choose a size list, and its table (spec 2.4). */
import { ProductLink } from '../nav';
import { useState } from 'react';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { sizeName } from '../../../lib/product-labels';
import page from '../page/page.module.css';
import { emptySize, offeredSizes, type May, type Problem, type SizeEntry, type Typed } from './form';
import styles from './quick-add.module.css';

export function SizeChips({ typed, choices, mayList, choose }: { typed: Typed; choices: ProductChoices; mayList: boolean; choose: (id: string) => void }) {
  return (
    <fieldset className={page.group}>
      <legend>Sizes</legend>
      <div className={page.choices}>
        {[{ id: '', name: 'One size' }, ...choices.sizeLists].map((list) => (
          <button key={list.id || 'one'} type="button" className={page.choice} aria-pressed={typed.sizeListId === list.id} onClick={() => choose(list.id)}>
            {list.name}
          </button>
        ))}
      </div>
      {!choices.sizeLists.length && mayList ? (
        <ProductLink className={styles.link} href="/admin/lists" target="_blank">
          Make a size list
        </ProductLink>
      ) : null}
    </fieldset>
  );
}

export function SizeRows({
  typed,
  choices,
  may,
  weights,
  problems,
  suggest,
  change,
}: {
  typed: Typed;
  choices: ProductChoices;
  may: May;
  /** "Work it out from the weight" is chosen. */
  weights: boolean;
  problems: Problem[];
  suggest: (weight: string) => { words: string; price: string } | null;
  change: (sizes: Typed['sizes']) => void;
}) {
  const [same, setSame] = useState('');
  const sizes = offeredSizes(choices, typed.sizeListId);
  const of = (id: string): SizeEntry => typed.sizes[id] ?? emptySize;
  const edit = (id: string, patch: Partial<SizeEntry>) => change({ ...typed.sizes, [id]: { ...of(id), ...patch } });
  return (
    <div className={page.tableBlock}>
      {may.price ? (
        <div className={page.fillRow}>
          <label htmlFor="quick-same">Same price for all ticked</label>
          <input id="quick-same" className={page.input} inputMode="decimal" autoComplete="off" value={same} onChange={(event) => setSame(event.target.value)} />
          <button
            type="button"
            className={page.button}
            onClick={() => {
              if (!same.trim()) return;
              change(Object.fromEntries(sizes.map(({ id }) => [id, of(id).ticked ? { ...of(id), price: same } : of(id)])));
            }}
          >
            Fill
          </button>
        </div>
      ) : null}
      <ul className={styles.sizes}>
        {sizes.map((size) => {
          const entry = of(size.id);
          const name = sizeName(size.label);
          const what = name.toLowerCase();
          const offer = weights ? suggest(entry.weight) : null;
          return (
            <li key={size.id}>
              <label className={page.tick}>
                <input type="checkbox" aria-label={`Make ${what}`} checked={entry.ticked} onChange={(event) => edit(size.id, { ticked: event.target.checked })} />
                <span aria-hidden="true">{name}</span>
              </label>
              {entry.ticked ? (
                <div className={styles.sizeBoxes}>
                  {may.stock ? (
                    <label>
                      How many
                      <input className={page.input} aria-label={`How many of ${what}`} inputMode="numeric" autoComplete="off" value={entry.quantity} onChange={(event) => edit(size.id, { quantity: event.target.value })} />
                    </label>
                  ) : null}
                  {weights ? (
                    <label>
                      Weight (g)
                      <input className={page.input} aria-label={`Weight of ${what} in grams`} inputMode="decimal" autoComplete="off" value={entry.weight} onChange={(event) => edit(size.id, { weight: event.target.value })} />
                    </label>
                  ) : null}
                  {may.price ? (
                    <label>
                      Price (₹)
                      <input className={page.input} aria-label={`Price of ${what}`} inputMode="decimal" autoComplete="off" value={entry.price} onChange={(event) => edit(size.id, { price: event.target.value })} />
                    </label>
                  ) : null}
                  {offer ? (
                    <button type="button" className={page.button} aria-label={`${offer.words} for ${what}`} onClick={() => edit(size.id, { price: offer.price })}>
                      {offer.words}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {problems
                .filter((problem) => problem.key === size.id)
                .map((problem) => (
                  <p key={problem.box} className={styles.problem}>
                    {problem.words}
                  </p>
                ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
