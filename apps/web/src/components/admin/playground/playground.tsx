'use client';

/**
 * The practice area: prices here, products under `products/`. Everything happens in the browser;
 * nothing is sent to the server, and practice is kept only on this device, until sign-out. The real
 * categories that can be copied in arrive with the page.
 */
import type { ThemeId } from '@argiva/design-tokens';
import type { AdminRole } from '@argiva/domain';
import type { ChargeLine } from '@argiva/pricing';
import { Button } from '@argiva/ui';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { options, ROUNDING_MODE_LABELS, ROUNDING_STEPS } from '../../../lib/pricing-labels';
import { formatRupees, percentText } from '../../../lib/rupees';
import { CheckboxField, Field, SelectField } from '../admin-form';
import styles from '../admin.module.css';
import { reloadPage } from '../navigate';
import { useHydrated } from '../use-hydrated';
import { CategoryCard } from './category-card';
import { explainChange, finalOf } from './explain-change';
import { ItemCard, priceText } from './item-card';
import playground from './playground.module.css';
import { PracticeForm } from './practice-form';
import { readSettings } from './practice-readers';
import {
  copyCategory,
  deviceStorage,
  isListed,
  loadPractice,
  markTried,
  practiceRows,
  publishPractice,
  removeCategory,
  resetPractice,
  saveOwnPrice,
  savePractice,
  type PracticeData,
  type PracticeRow,
} from './practice-store';
import { ProductsPractice } from './products/products-practice';
import { PublishList } from './publish-list';
import { useCleared } from './use-cleared';

export type RealCategories =
  | { ok: true; categories: { id: string; name: string; ratePaisePerGram: number; lines: ChargeLine[]; active: boolean }[] }
  | { ok: false };

/** Changes are read out once typing pauses this long. */
const ANNOUNCE_MS = 900;

const TABS = [
  ['prices', 'Price calculator'],
  ['products', 'Products'],
] as const;

export type PlaygroundTab = (typeof TABS)[number][0];

export function Playground({
  userId,
  real,
  role,
  tab: initial = 'prices',
  view,
  lookId,
}: {
  userId: string;
  real: RealCategories;
  /** The signed-in role, which practice products start as. */
  role: AdminRole;
  tab?: PlaygroundTab;
  /** Where practice products open: the practice Prices screen. */
  view?: 'prices';
  lookId?: ThemeId | undefined;
}) {
  // The device is only read once the page is running, so the server's page and the first one match.
  const hydrated = useHydrated();
  const [tab, setTab] = useState<PlaygroundTab>(initial);
  // A tab stays once opened, so what is on it survives looking at the other.
  const [opened, setOpened] = useState<ReadonlySet<PlaygroundTab>>(new Set([initial]));
  const buttons = useRef<Partial<Record<PlaygroundTab, HTMLButtonElement | null>>>({});
  const { cleared } = useCleared();

  const show = (next: PlaygroundTab) => {
    setTab(next);
    setOpened((before) => new Set(before).add(next));
  };
  const arrows = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const other = tab === 'prices' ? 'products' : 'prices';
    show(other);
    buttons.current[other]?.focus();
  };

  // The boards are taken away, with all they hold, so nothing of it is kept on the device again.
  if (cleared) {
    return (
      <div className={styles.form}>
        <p className={styles.warning} role="alert">
          Practice has ended. Practice on this device was cleared, because someone signed out or the sign-in page was opened in another tab.
          Reload this page to carry on.
        </p>
        <div className={playground.start}>
          <Button variant="outline" onClick={reloadPage}>
            Reload this page
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={playground.playground}>
      <div className={playground.banner} role="note" aria-label="Practice">
        <strong>PRACTICE</strong>
        <span>Nothing here changes your shop or your real settings. It is kept only on this device, until sign-out.</span>
      </div>
      <div className={playground.tabs} role="tablist" aria-label="What to practise">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            ref={(button) => {
              buttons.current[id] = button;
            }}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={opened.has(id) ? `panel-${id}` : undefined}
            tabIndex={tab === id ? 0 : -1}
            disabled={!hydrated}
            onClick={() => show(id)}
            onKeyDown={arrows}
          >
            {label}
          </button>
        ))}
      </div>
      {TABS.filter(([id]) => opened.has(id)).map(([id]) => (
        <div key={id} id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} hidden={tab !== id}>
          {id === 'products' ? (
            <ProductsPractice userId={userId} role={role} view={view} lookId={lookId} />
          ) : hydrated ? (
            <Board userId={userId} real={real} />
          ) : (
            <p>Getting your practice ready…</p>
          )}
        </div>
      ))}
    </div>
  );
}

/** Says each piece whose new price has changed, after a pause, so typing is not read out letter by letter. */
function Announcer({ data, rows }: { data: PracticeData; rows: PracticeRow[] }) {
  const [words, setWords] = useState('');
  const now = rows.map((row) => {
    const name = data.items.find((item) => item.id === row.id)!.name;
    return { id: row.id, price: finalOf(row.after), words: `${name}: ${explainChange(row)} Price now: ${priceText(row.after)}.` };
  });
  const heard = useRef<Map<string, number | null>>(new Map(now.map((one) => [one.id, one.price])));
  const key = JSON.stringify(now);
  useEffect(() => {
    const timer = setTimeout(() => {
      const current = JSON.parse(key) as typeof now;
      const changed = current.filter((one) => heard.current.get(one.id) !== one.price);
      if (changed.length === 0) return;
      heard.current = new Map(current.map((one) => [one.id, one.price]));
      setWords(changed.map((one) => one.words).join(' '));
    }, ANNOUNCE_MS);
    return () => clearTimeout(timer);
  }, [key]);
  return (
    <p className="argiva-visually-hidden" role="status" data-testid="announcement">
      {words}
    </p>
  );
}

function Board({ userId, real }: { userId: string; real: RealCategories }) {
  const [storage] = useState(deviceStorage);
  const [loaded] = useState(() => loadPractice(storage));
  const [data, setData] = useState(loaded.data);
  const [warning, setWarning] = useState(loaded.warning);
  /** Raised to draw every box afresh after the data is changed other than by typing. */
  const [generation, setGeneration] = useState(0);
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(new Set());
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [published, setPublished] = useState('');
  const [wasReset, setWasReset] = useState(0);
  const [copied, setCopied] = useState('');
  const [chosen, setChosen] = useState('');
  const current = useRef(data);
  const publishedMessage = useRef<HTMLParagraphElement>(null);
  const resetMessage = useRef<HTMLParagraphElement>(null);
  const [publishCount, setPublishCount] = useState(0);
  const { check } = useCleared();

  useEffect(() => {
    if (publishCount) publishedMessage.current?.focus();
  }, [publishCount]);
  useEffect(() => {
    if (wasReset) resetMessage.current?.focus();
  }, [wasReset]);

  /** Takes new practice data, keeps it on this device and notes that practice has been tried. */
  const change = useCallback(
    (next: PracticeData) => {
      if (JSON.stringify(next) === JSON.stringify(current.current)) return;
      // Cleared in another tab: nothing may be kept on the device again, even before this page is told.
      if (check()) return;
      current.current = next;
      setData(next);
      // Ticks were chosen for the prices as they were.
      setTicks({});
      setPublished('');
      setWasReset(0);
      setWarning(savePractice(storage, next));
      markTried(storage, userId);
    },
    [storage, userId, check],
  );

  const onValidity = useCallback((name: string, valid: boolean) => {
    setInvalid((before) => {
      if (before.has(name) !== valid) return before;
      const next = new Set(before);
      if (valid) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);

  const rows = practiceRows(data);
  const listed = rows.filter(isListed);
  const ticked = (row: PracticeRow) => row.proposed.ok && (ticks[row.id] ?? row.selectedByDefault);
  const held = invalid.size > 0;

  function publish() {
    const going = new Set(listed.filter(ticked).map((row) => row.id));
    if (going.size === 0) {
      setPublished('Nothing was ticked, so nothing was published. Saved prices are unchanged.');
    } else {
      const done = publishPractice(current.current, going);
      change(done.data);
      setGeneration((number) => number + 1);
      const after = practiceRows(done.data);
      const say = (ids: string[]) =>
        ids.map((id) => `${done.data.items.find((item) => item.id === id)!.name} ${priceText(after.find((row) => row.id === id)!.before)}`).join(', ');
      const kept = listed.map((row) => row.id).filter((id) => !going.has(id));
      setPublished(`Practice publish done. Saved: ${say(done.published)}.${kept.length ? ` Kept as before: ${say(kept)}.` : ''}`);
    }
    setPublishCount((number) => number + 1);
  }

  function reset() {
    const fresh = resetPractice(storage);
    current.current = fresh.data;
    setData(fresh.data);
    setWarning(fresh.warning);
    setTicks({});
    setPublished('');
    setCopied('');
    setChosen('');
    setGeneration((number) => number + 1);
    setWasReset((number) => number + 1);
  }

  function copy() {
    const source = real.ok ? real.categories.find((one) => one.id === chosen) : undefined;
    if (!source) return setCopied('Choose one of your categories first.');
    const result = copyCategory(current.current, source);
    if (!result.ok) return setCopied(result.message);
    change(result.data);
    setCopied(`Copied “${result.name}” into practice. To price a piece with it, choose it under “Silver category” on that piece.`);
  }

  return (
    <div className={styles.form}>
      <p>
        Try changes and see what they do to prices. The names and numbers are made up unless you copy one of your own
        categories.
      </p>
      {warning ? (
        <p className={styles.warning} role="alert">
          {warning}
        </p>
      ) : null}
      <div className={playground.start}>
        <Button variant="outline" onClick={reset}>
          Reset to the samples
        </Button>
      </div>
      <p ref={resetMessage} className={wasReset ? styles.success : styles.quiet} role="status" tabIndex={-1}>
        {wasReset ? 'Practice is back to the samples.' : ''}
      </p>

      <section className={styles.form} aria-labelledby="practice-settings">
        <h2 id="practice-settings">Practice rounding and GST</h2>
        <PracticeForm
          key={generation}
          name="settings"
          label="Practice rounding and GST boxes"
          read={readSettings}
          onRead={(settings) => change({ ...current.current, ...settings })}
          onValidity={onValidity}
        >
          <SelectField
            name="step"
            label="Round prices to a step of"
            hint="Calculated prices become a multiple of this amount."
            defaultValue={String(data.rounding.stepPaise)}
          >
            {ROUNDING_STEPS.map((paise) => (
              <option key={paise} value={paise}>
                {formatRupees(paise)}
              </option>
            ))}
          </SelectField>
          <SelectField name="mode" label="Which way to round" hint="What happens to an amount between two steps." defaultValue={data.rounding.mode}>
            {options(ROUNDING_MODE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <CheckboxField
            name="gstEnabled"
            label="Add GST (practice)"
            hint="Shows what prices would be with GST. It does not switch GST on for the shop."
            defaultChecked={data.gst.enabled}
          />
          <Field
            name="gstRate"
            label="GST rate (%)"
            hint="3% is an example. Confirm the real rate with your accountant."
            defaultValue={percentText(data.gst.rateBasisPoints)}
            inputMode="decimal"
            autoComplete="off"
          />
        </PracticeForm>
      </section>

      <section className={styles.form} aria-labelledby="practice-categories">
        <h2 id="practice-categories">Silver categories (practice)</h2>
        {data.categories.map((category) => (
          <CategoryCard
            key={`${generation}-${category.id}`}
            category={category}
            removable={!data.items.some((item) => item.method === 'calculator' && item.categoryId === category.id)}
            onChange={(changes) =>
              change({
                ...current.current,
                categories: current.current.categories.map((one) => {
                  if (one.id !== category.id) return one;
                  const next = { ...one, ...changes };
                  if (next.ratePaisePerGram === undefined) delete next.ratePaisePerGram;
                  return next;
                }),
              })
            }
            onRemove={() => {
              change(removeCategory(current.current, category.id));
              setCopied(`Removed “${category.name}” from practice.`);
            }}
            onValidity={onValidity}
          />
        ))}
        {!real.ok ? (
          <p>Your categories could not be loaded, so none can be copied. The rest of practice works.</p>
        ) : real.categories.length === 0 ? (
          <p>You have no categories to copy yet.</p>
        ) : (
          <div className={styles.roleForm}>
            <div className={styles.field}>
              <label htmlFor="copy-category">One of your categories</label>
              <p id="copy-category-hint" className={styles.hint}>
                Copies its name, rate and charges, as they were when this page opened.
              </p>
              <select
                id="copy-category"
                className={styles.input}
                aria-describedby="copy-category-hint"
                value={chosen}
                onChange={(event) => setChosen(event.target.value)}
              >
                <option value="">Choose…</option>
                {real.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.active ? '' : ' (deactivated)'}
                  </option>
                ))}
              </select>
            </div>
            <Button variant="outline" onClick={copy}>
              Copy into practice
            </Button>
          </div>
        )}
        <p className={copied ? styles.hint : styles.quiet} role="status">
          {copied}
        </p>
      </section>

      <section className={styles.form} aria-labelledby="practice-pieces">
        <h2 id="practice-pieces">Practice pieces</h2>
        {data.items.map((item) => (
          <ItemCard
            key={`${generation}-${item.id}`}
            item={item}
            row={rows.find((row) => row.id === item.id)!}
            categories={data.categories}
            held={held}
            onChange={(boxes) =>
              change({
                ...current.current,
                items: current.current.items.map((one) => {
                  if (one.id !== item.id) return one;
                  const next = { ...one, ...boxes } as typeof one;
                  if (next.typedPricePaise === undefined) delete next.typedPricePaise;
                  if (next.method === 'calculator' && next.weightCentigrams === undefined) delete next.weightCentigrams;
                  return next;
                }),
              })
            }
            onSaveOwnPrice={() => change(saveOwnPrice(current.current, item.id))}
            onValidity={onValidity}
          />
        ))}
      </section>

      {held ? (
        <p className={styles.warning}>
          A box above needs fixing. Until then, prices use the last values that could be read, and nothing can be
          published.
        </p>
      ) : null}
      <PublishList
        items={data.items}
        rows={listed}
        ticked={ticked}
        held={held}
        said={published}
        saidRef={publishedMessage}
        onTick={(id, value) => setTicks((all) => ({ ...all, [id]: value }))}
        onPublish={publish}
      />
      <Announcer data={data} rows={rows} />
    </div>
  );
}
