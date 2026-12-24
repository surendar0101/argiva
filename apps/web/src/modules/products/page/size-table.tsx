/**
 * The size table (spec 2.4): every size's tick, stock, weight and price, saved by one button. A row
 * that is refused keeps what was typed, with why; the others are saved.
 */
import { useProductRouter, useSaidWords } from '../nav';
import { can, mayClearPrice } from '@argiva/domain';
import { useEffect, useRef, useState } from 'react';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { isRedirect } from '../../../components/admin/products/photos-flow';
import { formatRupees, rupeesText, weightText } from '../../../lib/rupees';
import type { SaveStockTableInput, StockTableRow } from '../../../server/admin/stock-table';
import type { ProductDesk } from '../desk';
import { useSavePage, useSaves } from '../saves/use-field';
import { useDrafts } from './drafts';
import { MainButton } from './main-button';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { priceNow, Waiting } from './price-words';
import { savedVersion, sizeKey } from './prices-seen';
import {
  alreadySaved,
  keptMine,
  movedOn,
  priceChanged,
  samePrice,
  savedBase,
  sentRow,
  settled,
  tableRows,
  cannotBeSent,
  untouched,
  weightDiffers,
  type RowDraft,
  type RowValues,
  type TableRow,
} from './rows';
import { LIVE_LOCK } from './words';

const counted = (number: number, one: string) => `${number} ${one}${number === 1 ? '' : 's'}`;
export const UNREACHED = 'The shop could not be reached. What you typed is kept. Try again.';
const NOT_KEPT = 'The weight you typed was not kept:';
const WEIGHT_PRICED = `${NOT_KEPT} this size has a price now, so only the Owner can change it.`;
const WEIGHT_LIVE = `${NOT_KEPT} this product is live now, so only the Owner or a Manager can change it.`;

/** An ended sign-in is mended in another tab, so that this page and what is typed stay. */
export function SignInAgain() {
  return (
    <a href="/admin/sign-in" target="_blank" rel="noopener">
      Sign in again
    </a>
  );
}

export function SizeTable({
  desk,
  product,
  choices,
  editable,
  suggested,
}: {
  desk: ProductDesk;
  product: PageProduct;
  choices: ProductChoices | null;
  /** This person may change the product's details, which the ticks and weights are. */
  editable: boolean;
  /** The calculator's price for each size id, before GST. */
  suggested: Record<string, number>;
}) {
  const engine = useSaves();
  const page = useSavePage();
  const saidWords = useSaidWords();
  const router = useProductRouter();
  const { drafts, all } = useDrafts();
  const [problems, setProblems] = useState<Record<string, string>>({});
  /** `refused`: the rows the server would not save. */
  const [said, setSaid] = useState<{ words: string; signIn?: boolean; refused?: { key: string; name: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [same, setSame] = useState('');
  /** Why a row's typed weight was let go. */
  const [dropped, setDropped] = useState<Record<string, string>>({});
  /** A Save that got no answer: sent again as it was, token and all, if nothing has changed since. */
  const unanswered = useRef<SaveStockTableInput | null>(null);

  const archived = product.state === 'archived';
  const count = product.tracking === 'count';
  const takes = {
    weights: count && product.method === 'calculator',
    quantities: count,
    prices: count && can(desk.role, 'products.price'),
  };
  const manager = desk.role === 'manager';
  const stock = !archived && can(desk.role, 'stock.edit');
  const rows = tableRows(product, choices);
  /** A product without a size list has one size, which typing ticks. */
  const unlisted = !product.sizeListId;
  const draftKey = (row: TableRow) => `size:${row.key}`;
  const draftOf = (row: TableRow): RowDraft | null => {
    const draft = all.get(draftKey(row))?.data as RowDraft | undefined;
    // What can no longer be saved here is listed under "Not saved" instead (leftovers.tsx).
    return draft && !cannotBeSent(draft, row, product, editable) ? settled(draft, row) : null;
  };
  const priceKept = (row: TableRow) => row.saved !== null && row.saved.priced && !mayClearPrice(desk.role);
  /** Why this person cannot change the row's weight, or null. */
  const weightLock = (row: TableRow) => (!editable ? WEIGHT_LIVE : priceKept(row) ? WEIGHT_PRICED : null);
  const changed = rows.filter((row) => draftOf(row));
  const prices = takes.prices ? changed.filter((row) => priceChanged(draftOf(row)!)).length : 0;

  /** Counted once: as a price where the price is all that was typed, else as a row. */
  const counts = (next: RowDraft) => {
    const price =
      takes.prices && priceChanged(next) && next.ticked === next.base.ticked && next.quantity === next.base.quantity && next.weight === next.base.weight;
    return price ? { rows: 0, prices: 1 } : { rows: 1, prices: 0 };
  };
  const keep = (row: TableRow, next: RowDraft | null) =>
    drafts.set(draftKey(row), next && !untouched(next) && !alreadySaved(next, row) ? { ...counts(next), data: next } : null);
  function edit(row: TableRow, patch: Partial<RowValues>) {
    const base = savedBase(row);
    keep(row, { ...(draftOf(row) ?? { ...base, base }), ...(unlisted ? { ticked: true } : {}), ...patch });
    setProblems(({ [row.key]: gone, ...rest }) => (void gone, rest));
    setDropped(({ [row.key]: gone, ...rest }) => (void gone, rest));
  }
  // What a page read shows to be saved is no longer unsaved.
  // `setDropped` cannot loop: the draft's weight is put back as it is called, so it is called once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    for (const row of rows) {
      const kept = drafts.all().get(draftKey(row));
      if (!kept) continue;
      let draft = settled(kept.data as RowDraft, row);
      if (cannotBeSent(draft, row, product, editable)) continue;
      // A weight typed before its box was locked can never be sent: the saved one takes its place.
      const why = takes.weights && !archived ? weightLock(row) : null;
      if (why && draft.weight.trim() !== draft.base.weight) {
        if (weightDiffers(draft, row)) setDropped((before) => ({ ...before, [row.key]: why }));
        const { weight } = savedBase(row);
        draft = { ...draft, weight, base: { ...draft.base, weight } };
        if (untouched(draft)) {
          drafts.set(draftKey(row), null);
          continue;
        }
      }
      if (alreadySaved(draft, row)) drafts.set(draftKey(row), null);
      else if (draft !== kept.data) drafts.set(draftKey(row), { ...kept, data: draft });
    }
  });

  async function save(): Promise<boolean> {
    // Nothing of this section to save is this section done.
    const left = () =>
      rows.some((row) => {
        const kept = drafts.all().get(draftKey(row));
        return kept !== undefined && !cannotBeSent(kept.data as RowDraft, row, product, editable);
      });
    if (!left()) return true;
    if (busy || page.offline) return false;
    const found: Record<string, string> = {};
    const sending: { row: TableRow; draft: unknown; sent: StockTableRow }[] = [];
    for (const row of rows) {
      const stored = drafts.all().get(draftKey(row))?.data as RowDraft | undefined;
      if (!stored || cannotBeSent(stored, row, product, editable)) continue;
      const draft = settled(stored, row);
      if (movedOn(draft, row)) continue;
      const answer = sentRow(row, draft, takes);
      if ('problem' in answer) found[row.key] = answer.problem;
      else sending.push({ row, draft: stored, sent: answer.row });
    }
    setProblems(found);
    const notRead = rows.filter((row) => found[row.key]).map((row) => `${row.name}: ${found[row.key]}`);
    setSaid(notRead.length ? { words: notRead.join(' ') } : null);
    if (!sending.length) return !left();
    setBusy(true);
    try {
      await engine.idle();
      if (engine.page().unsaved) {
        setSaid({ words: 'Some changes are not saved yet. Save them first.' });
        return false;
      }
      const release = engine.hold();
      try {
        const table = sending.map((one) => one.sent);
        const again = unanswered.current && JSON.stringify(unanswered.current.rows) === JSON.stringify(table);
        const request = again
          ? unanswered.current!
          : { productId: product.id, expectedVersion: engine.page().actionVersion, token: desk.saves().token(), rows: table };
        unanswered.current = request;
        const answer = await desk.saveTable(request);
        unanswered.current = null;
        if (!answer.ok) {
          setSaid({ words: answer.message, signIn: answer.reason === 'signed_out' });
          // The page is out of date: ask for it again.
          if (answer.reason === 'stale') router.refresh();
          return false;
        }
        engine.seen(answer.version);
        const refused: string[] = [];
        for (const { row, draft, sent } of sending) {
          const result = answer.rows.find((one) => one.sizeValueId === row.sizeValueId);
          const untyped = drafts.all().get(draftKey(row))?.data === draft;
          if (result?.ok) {
            if (!sent.ticked) drafts.ownPrices.delete(sizeKey(row.sizeValueId));
            else if (sent.price && desk.role === 'owner') {
              const reweighed = takes.weights && sent.weightCentigrams !== (row.saved?.weightCentigrams ?? null);
              drafts.ownPrices.set(sizeKey(row.sizeValueId), { paise: Number(sent.price.paise), version: savedVersion(row.saved, reweighed) });
            }
            setDropped(({ [row.key]: gone, ...rest }) => (void gone, rest));
            if (untyped) drafts.set(draftKey(row), null);
            continue;
          }
          found[row.key] = result?.message ?? 'Not saved.';
          refused.push(`${row.name}: ${found[row.key]}`);
          const kept = drafts.all().get(draftKey(row));
          if (kept && found[row.key]!.startsWith('Stock saved.')) {
            const partly = { quantity: String(sent.quantity), weight: sent.weightCentigrams === null ? '' : weightText(sent.weightCentigrams) };
            drafts.set(draftKey(row), { ...kept, data: { ...(kept.data as RowDraft), partly } });
          }
        }
        setProblems({ ...found });
        const saved = sending.length - refused.length;
        const problemsSaid = [...notRead, ...refused];
        setSaid({
          words: saidWords(problemsSaid.length ? `Saved ${saved}.` : `Saved ${counted(saved, 'size')}.`),
          refused: rows.filter((row) => found[row.key]).map(({ key, name }) => ({ key, name })),
        });
        return !problemsSaid.length;
      } finally {
        release();
      }
    } catch (error) {
      // Sent to sign in: Next does that itself.
      if (isRedirect(error)) throw error;
      setSaid({ words: UNREACHED });
      return false;
    } finally {
      setBusy(false);
    }
  }
  // As the page is now, on every drawing, for the guard's own Save.
  useEffect(() => {
    drafts.savers.set('sizes', save);
    return () => void drafts.savers.delete('sizes');
  });

  // A row someone else changed is explained at the row, with what to choose.
  const moved = (row: TableRow) => {
    const draft = draftOf(row);
    return draft !== null && movedOn(draft, row);
  };
  const refusedWords = (said?.refused ?? []).map(({ key, name }) => {
    const row = rows.find((one) => one.key === key);
    return `${name}: ${row && moved(row) ? 'Changed meanwhile. Choose at the row.' : (problems[key] ?? '')}`;
  });

  if (!choices && product.sizeListId && !product.sizes.length) return <p>The size lists could not be read. Reload the page.</p>;

  const label =
    manager && prices
      ? `Save stock and send ${counted(prices, 'price')}`
      : changed.length
        ? `Save ${counted(changed.length, 'size')}`
        : 'Save sizes';
  const why = page.offline ? 'Needs a connection' : null;

  return (
    <div className={styles.tableBlock}>
      {takes.prices && rows.length > 1 && !archived ? (
        <div className={styles.fillRow}>
          <label htmlFor="same-price">Same price for all ticked</label>
          <input id="same-price" className={styles.input} inputMode="decimal" autoComplete="off" value={same} onChange={(event) => setSame(event.target.value)} />
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              for (const row of rows) if ((draftOf(row) ?? savedBase(row)).ticked && same.trim()) edit(row, { price: same });
            }}
          >
            Fill
          </button>
        </div>
      ) : null}
      {!editable && !archived ? <p className={styles.hint}>{LIVE_LOCK} You can change how many there are.</p> : null}
      {takes.prices ? <p className={styles.hint}>Prices are in rupees. GST, if switched on, is added to them.</p> : null}
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Make</th>
            <th scope="col">Size</th>
            {takes.quantities ? <th scope="col">How many</th> : null}
            {takes.weights ? <th scope="col">Weight (g)</th> : null}
            {takes.prices ? (
              <>
                <th scope="col">Price (₹)</th>
                <th scope="col">Price now / waiting</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const draft = draftOf(row);
            const values = draft ?? savedBase(row);
            const saved = row.saved;
            const what = row.sizeValueId === null ? 'one size' : row.name.toLowerCase();
            const hasStock = saved !== null && (count ? saved.quantity > 0 : product.pieces.some((piece) => piece.sizeId === saved.id));
            const locked = hasStock ? 'Has stock' : priceKept(row) ? 'Has a price' : null;
            const stored = all.get(draftKey(row))?.data as RowDraft | undefined;
            const gone = stored !== undefined && cannotBeSent(stored, row, product, editable);
            const entering = values.ticked || (unlisted && !saved);
            const problem = draft && movedOn(draft, row) ? undefined : problems[row.key];
            const described = problem ? `${row.key}-problem` : undefined;
            const number = /^\d+$/.test(values.quantity.trim()) ? Number(values.quantity) : null;
            // A suggestion is worked out from the saved weight.
            const offer = saved && values.weight.trim() === savedBase(row).weight ? suggested[saved.id] : undefined;
            return (
              <tr key={row.key} data-changed={draft ? true : undefined}>
                <td data-cell="tick">
                  <label className={styles.tick}>
                    <input
                      type="checkbox"
                      aria-label={`Make ${what}`}
                      checked={values.ticked}
                      disabled={!editable || locked !== null || gone || busy}
                      onChange={(event) => edit(row, { ticked: event.target.checked })}
                    />
                  </label>
                </td>
                <th scope="row" data-cell="name">
                  {row.name}
                  {locked && saved ? <span className={styles.rowNote}>{locked}</span> : null}
                  {draft && movedOn(draft, row) ? (
                    <span className={styles.rowProblem}>
                      This row changed since you started typing. Saved now:{' '}
                      {saved
                        ? [takes.quantities ? `${saved.quantity} in stock` : 'made', saved.price ? formatRupees(saved.price.finalPaise) : '']
                            .filter(Boolean)
                            .join(', ')
                        : 'not made'}
                      .{' '}
                      <button
                        type="button"
                        className={styles.link}
                        aria-label={`Keep mine for ${what}`}
                        onClick={() => keep(row, keptMine(draft, row))}
                      >
                        Keep mine
                      </button>{' '}
                      <button type="button" className={styles.link} aria-label={`Use saved for ${what}`} onClick={() => drafts.set(draftKey(row), null)}>
                        Use saved
                      </button>
                    </span>
                  ) : null}
                  {draft?.again && draft.ticked && !saved && editable && !movedOn(draft, row) ? (
                    <span className={styles.rowNote}>Someone else removed this size. Saving adds it again.</span>
                  ) : null}
                  {dropped[row.key] ? <span className={styles.rowProblem}>{dropped[row.key]}</span> : null}
                  {problem ? (
                    <span id={described} className={styles.rowProblem}>
                      {problem}
                    </span>
                  ) : null}
                </th>
                {takes.quantities ? (
                  <td data-cell="How many">
                    <span className={styles.stepper}>
                      <button
                        type="button"
                        className={styles.button}
                        aria-label={`One fewer of ${what}`}
                        disabled={!stock || !entering || !number}
                        onClick={() => edit(row, { quantity: String(number! - 1) })}
                      >
                        −
                      </button>
                      <input
                        className={styles.input}
                        aria-label={`How many of ${what}`}
                        aria-invalid={described ? true : undefined}
                        aria-describedby={described}
                        inputMode="numeric"
                        autoComplete="off"
                        value={values.quantity}
                        disabled={!stock || !entering}
                        onChange={(event) => edit(row, { quantity: event.target.value })}
                      />
                      <button
                        type="button"
                        className={styles.button}
                        aria-label={`One more of ${what}`}
                        disabled={!stock || !entering || number === null}
                        onClick={() => edit(row, { quantity: String(number! + 1) })}
                      >
                        +
                      </button>
                    </span>
                  </td>
                ) : null}
                {takes.weights ? (
                  <td data-cell="Weight (g)">
                    <input
                      className={styles.input}
                      aria-label={`Weight of ${what} in grams`}
                      aria-describedby={described}
                      inputMode="decimal"
                      autoComplete="off"
                      value={weightLock(row) ? savedBase(row).weight : values.weight}
                      disabled={weightLock(row) !== null || !entering}
                      onChange={(event) => edit(row, { weight: event.target.value })}
                    />
                  </td>
                ) : null}
                {takes.prices ? (
                  <>
                    <td data-cell="Price (₹)">
                      <input
                        id={saved ? `price-input-${saved.id}` : undefined}
                        className={styles.input}
                        aria-label={`Price of ${what}`}
                        aria-describedby={described}
                        inputMode="decimal"
                        autoComplete="off"
                        value={values.price}
                        disabled={archived || !entering}
                        onChange={(event) => edit(row, { price: event.target.value })}
                        onBlur={() => {
                          // The same price written another way is put back, so that it is not counted as typing.
                          if (draft && draft.price !== draft.base.price && samePrice(draft.price, draft.base.price)) {
                            keep(row, { ...draft, price: draft.base.price });
                          }
                        }}
                      />
                      {draft && saved?.price && !archived && weightDiffers(draft, row) ? (
                        <span className={styles.hint}>The weight changed. Check the price.</span>
                      ) : null}
                      {offer !== undefined && entering && !archived ? (
                        <button type="button" className={styles.link} onClick={() => edit(row, { price: rupeesText(offer) })}>
                          Use {formatRupees(offer)}
                        </button>
                      ) : null}
                    </td>
                    <td data-cell="now">
                      <span className={styles.now}>{priceNow(saved?.price ?? null)}</span>
                      <Waiting waiting={saved?.waiting ?? null} />
                    </td>
                  </>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
      {(editable || stock) && !archived ? (
        <div className={styles.tableFoot} data-changed={changed.length ? true : undefined}>
          {changed.length ? <span>{counted(changed.length, 'row')} changed</span> : null}
          <MainButton why={why} busy={busy} blocked={!changed.length || !page.ready} onPress={() => void save()}>
            {label}
          </MainButton>
          {busy ? <span className={styles.hint}>Saving…</span> : null}
        </div>
      ) : null}
      {/* Always there, so that what is put into it is read out. */}
      <p className={styles.result} aria-live="polite">
        {[said?.words, ...refusedWords].filter(Boolean).join(' ')} {said?.signIn ? <SignInAgain /> : null}
      </p>
    </div>
  );
}
