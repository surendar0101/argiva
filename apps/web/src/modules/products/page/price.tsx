/**
 * The Price section. A product counted by size takes its prices in the size table, so here it says
 * what each one is and what is waiting. One-off pieces are priced here, with one button.
 */
import { useProductRouter, useSaidWords } from '../nav';
import { can, changeMode } from '@argiva/domain';
import { useEffect, useState } from 'react';
import { isRedirect } from '../../../components/admin/products/photos-flow';
import { WITHDRAWN_MESSAGE } from '../../../lib/pricing-answer';
import { readPriceForm } from '../../../lib/product-form';
import { sizeName } from '../../../lib/product-labels';
import { formatRupees, rupeesText } from '../../../lib/rupees';
import type { ProductDesk } from '../desk';
import { money } from '../list/words';
import { useSavePage, useSaves } from '../saves/use-field';
import { useDrafts } from './drafts';
import type { PagePrice, PageProduct } from './page-product';
import styles from './page.module.css';
import { priceNow, Waiting } from './price-words';
import { pieceKey, savedVersion, sizeKey } from './prices-seen';
import { priceTyped, readPrice, samePrice } from './rows';
import { Section } from './section';
import { SignInAgain, UNREACHED } from './size-table';

interface Target {
  type: 'size' | 'piece';
  id: string;
  name: string;
  priceVersion: number;
  price: PagePrice | null;
  waiting: { paise: number | null } | null;
  /** Of a piece. */
  sizeId?: string;
  state?: string;
  priced?: boolean;
}

interface PriceDraft {
  text: string;
  base: { text: string; priceVersion: number };
}

/** What a price can be typed for: pieces on sale or waiting, and for a typed price each size too. */
export function targetsOf(product: PageProduct): Target[] {
  const pieces = product.pieces
    .filter((piece) => piece.state === 'waiting_price' || piece.state === 'available')
    .map((piece): Target => ({ ...piece, type: 'piece', name: piece.code }));
  const sizes =
    product.method === 'calculator'
      ? []
      : product.sizes.map((size): Target => ({ ...size, type: 'size', name: sizeName(size.label) }));
  return [...sizes, ...pieces];
}

function PiecePrices({ desk, product, suggested }: { desk: ProductDesk; product: PageProduct; suggested: Record<string, number> }) {
  const engine = useSaves();
  const page = useSavePage();
  const saidWords = useSaidWords();
  const router = useProductRouter();
  const { drafts, all } = useDrafts();
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [said, setSaid] = useState<{ words: string; signIn?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [same, setSame] = useState('');
  const manager = changeMode(desk.role) === 'request';
  const targets = targetsOf(product);
  const draftOf = (target: Target) => all.get(`price:${target.id}`)?.data as PriceDraft | undefined;
  const saved = (target: Target) => ({ text: priceTyped(target.price), priceVersion: target.priceVersion });
  const keep = (target: Target, next: PriceDraft) => {
    const done = next.text.trim() === next.base.text || next.text.trim() === priceTyped(target.price);
    drafts.set(`price:${target.id}`, done ? null : { rows: 0, prices: 1, data: next });
  };
  /** The price in use written another way is nothing to send. */
  const tidy = (target: Target) => {
    const draft = drafts.all().get(`price:${target.id}`)?.data as PriceDraft | undefined;
    if (draft && samePrice(draft.text, priceTyped(target.price))) drafts.set(`price:${target.id}`, null);
  };
  function edit(target: Target, text: string) {
    keep(target, { base: draftOf(target)?.base ?? saved(target), text });
    setProblems(({ [target.id]: gone, ...rest }) => (void gone, rest));
    setSaid(null);
  }
  useEffect(() => {
    for (const target of targets) {
      const draft = drafts.all().get(`price:${target.id}`)?.data as PriceDraft | undefined;
      if (draft && draft.text.trim() === priceTyped(target.price)) drafts.set(`price:${target.id}`, null);
    }
  });

  const changed = targets.filter(draftOf);
  const why = page.offline ? 'Needs a connection' : null;

  async function save(): Promise<boolean> {
    targets.forEach(tidy);
    const left = () => targets.some((target) => drafts.all().has(`price:${target.id}`));
    if (!left()) return true;
    if (busy || page.offline) return false;
    const found: Record<string, string> = {};
    const sending: { target: Target; data: FormData; draft: PriceDraft }[] = [];
    // Pieces first: a size's new price goes to its pieces that have none.
    for (const target of [...targets].sort((a, b) => a.type.localeCompare(b.type))) {
      const draft = drafts.all().get(`price:${target.id}`)?.data as PriceDraft | undefined;
      if (!draft || draft.base.priceVersion !== target.priceVersion) continue;
      const data = new FormData();
      data.set('targetType', target.type);
      data.set('targetId', target.id);
      data.set('expectedVersion', String(draft.base.priceVersion));
      data.set('price', draft.text);
      data.set('priceRequired', 'yes');
      const read = readPriceForm(data);
      if (read.ok) sending.push({ target, data, draft });
      else found[target.id] = read.message;
    }
    setProblems(found);
    const refused = targets.filter((target) => found[target.id]).map((target) => `${target.name}: ${found[target.id]}`);
    if (!sending.length) {
      setSaid(refused.length ? { words: refused.join(' ') } : null);
      return !left();
    }
    setBusy(true);
    let done = 0;
    /** What the server said of prices it did not send or save as asked. */
    const told: string[] = [];
    const words = () => {
      const prices = `${done} ${done === 1 ? 'price' : 'prices'}`;
      return [done ? (manager ? `Sent ${prices} for approval.` : `Saved ${prices}.`) : '', ...told, ...refused];
    };
    const say = (...more: string[]) => {
      const all = [...words(), ...more].filter(Boolean).join(' ');
      setSaid({ words: done || told.length ? saidWords(all) : all });
    };
    try {
      await engine.idle();
      const release = engine.hold();
      try {
        // A price action sends an ended sign-in away from the page, so it is asked first.
        const refusal = await desk.mayStillSave(product.id);
        if (refusal) {
          setSaid({ words: refusal.message, signIn: refusal.reason === 'signed_out' });
          return false;
        }
        for (const { target, data, draft } of sending) {
          // A size's price goes to its waiting pieces that have none: not past one's own typed price.
          const held = targets.filter(
            (one) => one.sizeId === target.id && one.state === 'waiting_price' && !one.priced && drafts.all().has(`price:${one.id}`),
          );
          if (held.length) {
            found[target.id] = `Not saved yet. Sort out the price of ${held.map((one) => one.name).join(', ')} first, or it would take this one.`;
            refused.push(`${target.name}: ${found[target.id]}`);
            continue;
          }
          const answer = await desk.savePrice(data);
          if (answer.status === 'saved') {
            if (answer.message === WITHDRAWN_MESSAGE) told.push(`${target.name}: ${answer.message}`);
            else {
              done += 1;
              const typed = readPrice(draft.text);
              if (!manager && 'paise' in typed) {
                const key = target.type === 'piece' ? pieceKey(target.id) : sizeKey(product.sizes.find((size) => size.id === target.id)?.sizeValueId ?? null);
                drafts.ownPrices.set(key, { paise: typed.paise, version: savedVersion({ priceVersion: target.priceVersion, priced: target.price !== null }) });
              }
            }
            if (drafts.all().get(`price:${target.id}`)?.data === draft) drafts.set(`price:${target.id}`, null);
          } else if (answer.status === 'error') {
            found[target.id] = answer.message;
            refused.push(`${target.name}: ${answer.message}`);
            if (answer.reload) router.refresh();
          }
        }
      } finally {
        release();
      }
      setProblems({ ...found });
      say();
      // What the server said of a price is read before the page is left.
      return !left() && !told.length;
    } catch (error) {
      if (isRedirect(error)) throw error;
      setProblems({ ...found });
      say(UNREACHED);
      return false;
    } finally {
      setBusy(false);
    }
  }
  // As the page is now, on every drawing, for the guard's own Save.
  useEffect(() => {
    drafts.savers.set('price', save);
    return () => void drafts.savers.delete('price');
  });

  if (!targets.length) return <p>Add a piece, then price it here.</p>;
  const fresh = targets.filter((target) => target.type === 'piece' && !target.price);

  return (
    <div>
      {fresh.length > 1 ? (
        <div className={styles.fillRow}>
          <label htmlFor="same-new-price">Same price for all new pieces</label>
          <input id="same-new-price" className={styles.input} inputMode="decimal" autoComplete="off" value={same} onChange={(event) => setSame(event.target.value)} />
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              if (same.trim()) {
                for (const target of fresh) edit(target, same);
                fresh.forEach(tidy);
              }
            }}
          >
            Fill
          </button>
        </div>
      ) : null}
      <p className={styles.hint}>
        Prices are in rupees. GST, if switched on, is added to them.
        {product.method === 'calculator' ? '' : ' New and waiting pieces of a size take its price.'}
      </p>
      <ul className={styles.priceRows}>
        {targets.map((target) => {
          const draft = draftOf(target);
          const what = target.type === 'size' ? `new pieces in ${target.name.toLowerCase()}` : target.name;
          const problem = problems[target.id];
          const offer = suggested[target.id];
          return (
            <li key={target.id}>
              <label htmlFor={`price-input-${target.id}`} className={styles.label}>
                Price of {what}
              </label>
              <input
                id={`price-input-${target.id}`}
                className={styles.input}
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? `price-${target.id}-problem` : undefined}
                value={draft?.text ?? priceTyped(target.price)}
                onChange={(event) => edit(target, event.target.value)}
                onBlur={() => tidy(target)}
              />
              {offer !== undefined ? (
                <button type="button" className={styles.link} onClick={() => edit(target, rupeesText(offer))}>
                  Use {formatRupees(offer)}
                </button>
              ) : null}
              <p>
                <span className={styles.now}>{priceNow(target.price)}</span> <Waiting waiting={target.waiting} />
              </p>
              {draft && draft.base.priceVersion !== target.priceVersion ? (
                <p className={styles.rowProblem}>
                  This price changed since you started typing.{' '}
                  <button type="button" className={styles.link} aria-label={`Keep mine for ${what}`} onClick={() => {
                    keep(target, { ...draft, base: saved(target) });
                    tidy(target);
                  }}>
                    Keep mine
                  </button>{' '}
                  <button type="button" className={styles.link} aria-label={`Use saved for ${what}`} onClick={() => drafts.set(`price:${target.id}`, null)}>
                    Use saved
                  </button>
                </p>
              ) : null}
              {problem ? (
                <p id={`price-${target.id}-problem`} className={styles.rowProblem}>
                  {problem}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className={styles.tableFoot} data-changed={changed.length ? true : undefined}>
        {changed.length ? <span>{changed.length === 1 ? '1 price' : `${changed.length} prices`} changed</span> : null}
        <button
          type="button"
          className={styles.primary}
          aria-disabled={!changed.length || why !== null || busy || !page.ready ? true : undefined}
          onClick={() => {
            if (changed.length && !why && !busy && page.ready) void save();
          }}
        >
          {manager ? 'Send for approval' : 'Save price'}
        </button>
        {why ? <span className={styles.hint}>{why}</span> : null}
        {busy ? <span className={styles.hint}>Saving…</span> : null}
      </div>
      <p className={styles.result} aria-live="polite">
        {said?.words} {said?.signIn ? <SignInAgain /> : null}
      </p>
    </div>
  );
}

function BySize({ product }: { product: PageProduct }) {
  if (!product.sizes.length) return <p>Tick a size and give it a price in the size table.</p>;
  return (
    <>
      <ul className={styles.priceRows}>
        {product.sizes.map((size) => (
          <li key={size.id}>
            <span className={styles.label}>{sizeName(size.label)}</span>: <span className={styles.now}>{priceNow(size.price)}</span>{' '}
            <Waiting waiting={size.waiting} />
          </li>
        ))}
      </ul>
      {product.state === 'archived' ? null : (
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            const input = document.getElementById(`price-input-${product.sizes[0]!.id}`);
            input?.scrollIntoView?.({ block: 'center' });
            input?.focus();
          }}
        >
          Change prices in the size table
        </button>
      )}
    </>
  );
}

export function PriceSection({ desk, product, suggested }: { desk: ProductDesk; product: PageProduct; suggested: Record<string, number> }) {
  const { prices } = product;
  return (
    <Section name="price" title="Price">
      {!prices || !can(desk.role, 'products.price') ? (
        <p>Price is set by the Owner or a Manager.</p>
      ) : (
        <>
          <p className={styles.price}>{prices.range ? money(prices.range) : 'No price yet.'}</p>
          {prices.waiting ? (
            <p className={styles.waiting}>{prices.waiting === 1 ? '1 price is' : `${prices.waiting} prices are`} waiting for the Owner.</p>
          ) : null}
          {product.tracking === 'count' ? (
            <BySize product={product} />
          ) : product.state === 'archived' ? null : (
            <PiecePrices desk={desk} product={product} suggested={suggested} />
          )}
        </>
      )}
    </Section>
  );
}
