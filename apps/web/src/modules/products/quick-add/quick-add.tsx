'use client';

/**
 * Quick add (Round 3, 2.1): a sheet over the list, full screen on a phone. Nothing is made until a
 * button is pressed. What each role may do is decided by the server; this only words it.
 */
import { ProductLink, useSaidWords } from '../nav';
import { can } from '@argiva/domain';
import { calculatePrice } from '@argiva/pricing';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { ModalSheet } from '../../../components/admin/frame/more-sheet';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { MAX_NAME_LENGTH, MAX_PRODUCT_CODE_LENGTH, MAX_PRODUCT_TEXT_LENGTH } from '../../../lib/pricing-limits';
import { MESSAGES } from '../../../lib/refusal-messages';
import { FINISH_LABELS, options, PURITY_OPTIONS } from '../../../lib/pricing-labels';
import { formatRupees, parseWeight, rupeesText } from '../../../lib/rupees';
import type { CurrentPricingSettings } from '../../../server/admin/settings';
import page from '../page/page.module.css';
import { SignInAgain } from '../page/size-table';
import { silverWords } from '../page/words';
import type { QuickAddDesk } from './desk';
import { draftMissing, emptyTyped, needs, publishMissing, read, reason, weightMissing, type Entry, type Typed } from './form';
import { HeldPhotos, useHeldPhotos } from './photos';
import styles from './quick-add.module.css';
import { useSave, type Mode } from './save';
import { saySaved, undoOfPublish } from './saved-toast';
import { SizeChips, SizeRows } from './sizes';
import { useBackGuard } from './use-back-guard';

const LIST = '/admin/products';
const CHECK_AFTER = 400;

export interface QuickAddProps {
  desk: QuickAddDesk;
  choices: ProductChoices;
  /** Rounding and GST, for working a price out; null for those who see no prices. */
  pricing: Pick<CurrentPricingSettings, 'rounding' | 'gst'> | null;
  uploadsOn: boolean;
  /** From the address. */
  code?: string | undefined;
  leave: (to: string) => void;
}

export function QuickAdd({ desk, choices, pricing, uploadsOn, code, leave }: QuickAddProps) {
  const id = useId();
  const may = { price: can(desk.role, 'products.price'), stock: can(desk.role, 'stock.edit') };
  const [typed, setTyped] = useState<Typed>(() => emptyTyped(code));
  const latest = useRef(typed);
  useEffect(() => {
    latest.current = typed;
  }, [typed]);
  /** Changed through this, so that a late answer is compared with what is there now. */
  const change = (patch: Partial<Typed>) => {
    latest.current = { ...latest.current, ...patch };
    setTyped(latest.current);
  };
  const held = useHeldPhotos();
  const online = useSyncExternalStore(desk.online.subscribe, desk.online.get, () => true);
  /** What was filled in for the person, which may be filled over. */
  const [auto, setAuto] = useState<{ code: string; care: string; from: string }>({ code: '', care: '', from: '' });
  const [taken, setTaken] = useState('');
  const [asking, setAsking] = useState(false);
  const nameBox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // On a phone the keyboard would cover the camera.
    if (window.matchMedia?.('(min-width: 48rem)').matches) nameBox.current?.focus();
  }, []);

  function pickCategory(categoryId: string) {
    const now = latest.current;
    const codeFree = !now.code || now.code === auto.code;
    const careFree = !now.care || now.care === auto.care;
    change({ categoryId, ...(codeFree ? { code: '' } : {}), ...(careFree ? { care: '' } : {}) });
    setAuto((was) => ({ code: codeFree ? '' : was.code, care: careFree ? '' : was.care, from: careFree ? '' : was.from }));
    if (!categoryId) return;
    // An answer for a category no longer chosen, or for a box typed in meanwhile, is dropped. A
    // failed one leaves the box empty: saving takes the next free code itself.
    if (codeFree) {
      desk.quickAdd.nextCode(categoryId).then(
        (next) => {
          if (!next || save.closed() || latest.current.categoryId !== categoryId || latest.current.code) return;
          change({ code: next });
          setAuto((was) => ({ ...was, code: next }));
        },
        () => {},
      );
    }
    if (careFree) {
      desk.quickAdd.careFrom(categoryId).then(
        (found) => {
          if (!found || save.closed() || latest.current.categoryId !== categoryId || latest.current.care) return;
          change({ care: found.care });
          setAuto((was) => ({ ...was, care: found.care, from: found.from }));
        },
        () => {},
      );
    }
  }

  const { codeTaken } = desk.quickAdd;
  const wanted = typed.code.trim() && typed.code !== auto.code ? typed.code.trim() : '';
  useEffect(() => {
    if (!wanted) return;
    const timer = setTimeout(() => {
      codeTaken(wanted).then(
        (yes) => yes && setTaken(wanted),
        () => {},
      );
    }, CHECK_AFTER);
    return () => clearTimeout(timer);
  }, [wanted, codeTaken]);

  const { sent, problems } = read(typed, choices, may);
  const isTaken = wanted !== '' && taken === wanted;

  const { goAway, watch } = useBackGuard();
  const saidWords = useSaidWords();
  const done = (mode: Mode, made: { id: string; version: number }) => {
    const name = latest.current.name.trim();
    const href = `${LIST}/${made.id}`;
    const published = mode === 'publish' && desk.role === 'owner';
    if (mode !== 'page') {
      saySaved({
        words: saidWords(
          published
          ? `Published ${name}.`
          : mode === 'publish'
            ? `Saved ${name}. Price sent for approval.`
            : `Saved ${name} as a draft.${desk.role === 'manager' && sent.prices.length ? ' Price sent for approval.' : ''}`,
        ),
        href,
        // Publishing raised the version by one.
        ...(published ? { undo: undoOfPublish(desk, { id: made.id, name, href, version: made.version + 1 }) } : {}),
      });
    }
    goAway(() => leave(mode === 'page' ? href : LIST));
  };
  /** A code filled in for the person can be taken by someone else before the Save: the next one is put in. */
  const codeGone = async () => {
    const { code, categoryId } = latest.current;
    if (code !== auto.code) {
      setTaken(code.trim());
      return null;
    }
    const next = await desk.quickAdd.nextCode(categoryId).catch(() => null);
    if (!next || latest.current.code !== code) return null;
    change({ code: next });
    setAuto((was) => ({ ...was, code: next }));
    return `That code was just taken. The code is now ${next}. Save again.`;
  };
  const save = useSave(desk, done, codeGone);
  const left = save.made ? held.photos.length - save.uploaded : 0;
  const dirty = held.photos.length > 0 || JSON.stringify(typed) !== JSON.stringify(emptyTyped(code));
  const atRisk = save.made ? left > 0 : dirty;
  // A save on its way goes on: Back waits for it, and asks nothing it could not keep.
  useEffect(() =>
    watch(atRisk || save.busy, () => {
      if (!save.busy) setAsking(true);
    }),
  );
  const close = () => {
    // The photo guide is a sheet inside this one: what closes it must not close this too.
    if (save.busy || document.querySelectorAll('dialog[open]').length > 1) return;
    if (atRisk) setAsking(true);
    else goAway(() => leave(LIST));
  };

  const offline = online ? null : 'Needs a connection';
  const short = [...draftMissing(typed), ...weightMissing(typed, sent)];
  const draftWhy = offline ?? (short.length ? needs(short) : reason([], isTaken, problems));
  const mainWhy = offline ?? reason(publishMissing(typed, sent, held.photos.length, may), isTaken, problems);
  const main = desk.role === 'owner' ? 'Save and publish' : desk.role === 'manager' ? 'Save and send price' : null;
  // The one thing said beside the buttons: of the main button, or of Save draft where it is alone.
  const why = main ? mainWhy : draftWhy;
  const press = (mode: Mode, stopped: string | null) => {
    if (!stopped) void save.run(mode, sent, held.photos);
  };

  const weights = typed.byWeight;
  const silver = weights ? choices.silver.find((one) => one.id === typed.silver) : undefined;
  /** The shop's own calculation, from the weight typed. */
  const suggest = (weight: string) => {
    const parsed = parseWeight(weight);
    if (!silver || !pricing || !parsed.ok || parsed.centigrams < 1) return null;
    const result = calculatePrice({
      method: 'calculator',
      weightCentigrams: parsed.centigrams,
      ratePaisePerGram: silver.ratePaisePerGram,
      lines: silver.lines,
      ...pricing,
    });
    return result.ok && typeof result.suggestedPaise === 'number'
      ? { words: `Use ${formatRupees(result.suggestedPaise)}`, price: rupeesText(result.suggestedPaise) }
      : null;
  };

  const one = (patch: Partial<Entry>) => change({ one: { ...latest.current.one, ...patch } });
  const oneProblem = (box: keyof Entry) => problems.find((problem) => problem.key === 'one' && problem.box === box)?.words;
  const count = /^\d+$/.test(typed.one.quantity) ? Number(typed.one.quantity) : null;
  const offer = weights ? suggest(typed.one.weight) : null;
  const categories = choices.categories.filter((category) => category.active);
  const silvers: [string, string][] = weights
    ? choices.silver.filter((one) => one.active).map((one) => [one.id, `${one.name}: ${silverWords(one.purity, one.finish)}`])
    : PURITY_OPTIONS.flatMap(([purity]) => options(FINISH_LABELS).map(([finish]): [string, string] => [`${purity}|${finish}`, silverWords(purity, finish)]));
  // What is on its way was read at the press, so nothing can be changed until the answer.
  const fixed = save.made !== null || save.busy;

  const boxProblem = (words: string | undefined) => (words ? <p className={styles.problem}>{words}</p> : null);

  return (
    <>
      <ModalSheet title="Add a product" panelClass={styles.panel} onClose={close}>
        {!categories.length ? (
          <p>There are no shop categories yet, so a product cannot be added. Ask for the shop’s categories to be set up.</p>
        ) : (
          <>
            <fieldset className={styles.fields} disabled={fixed}>
              {uploadsOn ? (
                <HeldPhotos held={held} fixed={fixed} />
              ) : (
                <p className={page.notice}>{MESSAGES.photos_off}</p>
              )}

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${id}-name`}>
                  Name
                </label>
                <input ref={nameBox} id={`${id}-name`} className={page.input} maxLength={MAX_NAME_LENGTH} autoComplete="off" value={typed.name} onChange={(event) => change({ name: event.target.value })} />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${id}-category`}>
                  Category
                </label>
                <select id={`${id}-category`} className={page.input} value={typed.categoryId} onChange={(event) => pickCategory(event.target.value)}>
                  <option value="">Choose…</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${id}-code`}>
                  Code
                </label>
                <input
                  id={`${id}-code`}
                  className={`${page.input} ${page.mono}`}
                  maxLength={MAX_PRODUCT_CODE_LENGTH}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  aria-invalid={isTaken || undefined}
                  aria-describedby={isTaken ? `${id}-taken` : undefined}
                  value={typed.code}
                  onChange={(event) => change({ code: event.target.value })}
                />
                {isTaken ? (
                  <p id={`${id}-taken`} className={styles.problem} role="alert">
                    Taken
                  </p>
                ) : null}
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${id}-silver`}>
                  Silver
                </label>
                <select id={`${id}-silver`} className={page.input} value={typed.silver} onChange={(event) => change({ silver: event.target.value })}>
                  <option value="">Choose…</option>
                  {silvers.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                {weights && !silvers.length ? (
                  <p className={page.hint}>
                    {desk.role === 'owner' ? (
                      <>
                        Add a category first. <ProductLink href="/admin/categories" target="_blank">Categories</ProductLink>
                      </>
                    ) : (
                      'Ask the Owner to add a category'
                    )}
                  </p>
                ) : null}
              </div>

              {!typed.sizeListId ? (
                <>
                  {may.price ? (
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor={`${id}-price`}>
                        {desk.role === 'manager' ? 'Price (sent for approval)' : 'Price'}
                      </label>
                      <span className={styles.money}>
                        <span aria-hidden="true">₹</span>
                        <input id={`${id}-price`} className={page.input} inputMode="decimal" autoComplete="off" value={typed.one.price} onChange={(event) => one({ price: event.target.value })} />
                      </span>
                      {boxProblem(oneProblem('price'))}
                    </div>
                  ) : null}
                  {may.stock ? (
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor={`${id}-count`}>
                        How many
                      </label>
                      <span className={page.stepper}>
                        <button type="button" className={page.button} aria-label="One fewer" disabled={!count} onClick={() => one({ quantity: String(count! - 1) })}>
                          −
                        </button>
                        <input id={`${id}-count`} className={`${page.input} ${styles.count}`} inputMode="numeric" autoComplete="off" value={typed.one.quantity} onChange={(event) => one({ quantity: event.target.value })} />
                        <button type="button" className={page.button} aria-label="One more" disabled={count === null} onClick={() => one({ quantity: String(count! + 1) })}>
                          +
                        </button>
                      </span>
                      {boxProblem(oneProblem('quantity'))}
                    </div>
                  ) : null}
                </>
              ) : null}

              <SizeChips typed={typed} choices={choices} mayList={can(desk.role, 'lists.manage')} choose={(sizeListId) => change({ sizeListId, sizes: {} })} />
              {typed.sizeListId ? (
                <SizeRows typed={typed} choices={choices} may={may} weights={weights} problems={problems} suggest={suggest} change={(sizes) => change({ sizes })} />
              ) : null}

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${id}-description`}>
                  Description
                </label>
                <textarea id={`${id}-description`} className={page.input} rows={2} maxLength={MAX_PRODUCT_TEXT_LENGTH} value={typed.description} onChange={(event) => change({ description: event.target.value })} />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${id}-care`}>
                  Care
                </label>
                <textarea
                  id={`${id}-care`}
                  className={page.input}
                  rows={2}
                  maxLength={MAX_PRODUCT_TEXT_LENGTH}
                  aria-describedby={auto.care && typed.care === auto.care ? `${id}-from` : undefined}
                  value={typed.care}
                  onChange={(event) => change({ care: event.target.value })}
                />
                {auto.care && typed.care === auto.care ? (
                  <p id={`${id}-from`} className={page.hint}>
                    From {auto.from}. Check it.
                  </p>
                ) : null}
              </div>

            </fieldset>

            <details className={styles.more}>
              <summary>More details</summary>
              {may.price ? (
                <fieldset className={styles.typedMore} disabled={fixed}>
                  <button type="button" className={page.choice} aria-pressed={weights} onClick={() => change({ byWeight: !weights, silver: '' })}>
                    Work it out from the weight
                  </button>
                  {weights && !typed.sizeListId ? (
                    <div className={styles.field}>
                      <label className={styles.label} htmlFor={`${id}-weight`}>
                        Weight (g)
                      </label>
                      <input id={`${id}-weight`} className={page.input} inputMode="decimal" autoComplete="off" value={typed.one.weight} onChange={(event) => one({ weight: event.target.value })} />
                      {boxProblem(oneProblem('weight'))}
                      {offer ? (
                        <button type="button" className={page.button} onClick={() => one({ price: offer.price })}>
                          {offer.words}
                        </button>
                      ) : (
                        <p className={page.hint}>{silver ? 'Type the weight to see a price.' : 'Choose the silver first.'}</p>
                      )}
                    </div>
                  ) : null}
                </fieldset>
              ) : null}
              {/* Outside what a save locks: a button that locks itself loses the keyboard's place. */}
              {!save.made || save.busy ? (
                <>
                  <p className={page.hint}>Everything else is on the product’s page. It is saved as a draft first.</p>
                  <button type="button" className={page.button} aria-disabled={draftWhy !== null || save.busy || undefined} onClick={() => press('page', draftWhy)}>
                    Save draft and open the full page
                  </button>
                  {draftWhy ? <p className={page.hint}>{draftWhy}</p> : null}
                </>
              ) : null}
            </details>

            <div className={styles.foot}>
              {save.said ? (
                <div role="alert" className={styles.said}>
                  <p>{save.said.words}</p>
                  {save.said.signIn ? <SignInAgain /> : null}
                  {save.made ? (
                    <ProductLink className={styles.link} href={`${LIST}/${save.made.id}`}>
                      Open the product
                    </ProductLink>
                  ) : null}
                </div>
              ) : null}
              {save.said?.again ? (
                <button type="button" className={page.primary} aria-disabled={offline !== null || save.busy || undefined} onClick={() => press(save.said!.again!, offline)}>
                  {save.busy ? 'Saving…' : 'Try again'}
                </button>
              ) : !fixed || save.busy ? (
                <>
                  {why ? (
                    <p id={`${id}-why`} className={styles.why}>
                      {why}
                    </p>
                  ) : null}
                  <div className={styles.buttons}>
                    <button
                      type="button"
                      className={main ? page.button : page.primary}
                      aria-disabled={draftWhy !== null || save.busy || undefined}
                      aria-describedby={!main && why ? `${id}-why` : undefined}
                      onClick={() => press('draft', draftWhy)}
                    >
                      {main ? 'Save as draft' : save.busy ? 'Saving…' : 'Save draft'}
                    </button>
                    {main ? (
                      <button
                        type="button"
                        className={page.primary}
                        aria-disabled={mainWhy !== null || save.busy || undefined}
                        aria-describedby={why ? `${id}-why` : undefined}
                        onClick={() => press('publish', mainWhy)}
                      >
                        {save.busy ? 'Saving…' : main}
                      </button>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          </>
        )}
      </ModalSheet>
      {save.said?.old ? (
        <ModalSheet title="Send it again?" onClose={save.dismiss}>
          <p className={page.lead}>{save.said.words}</p>
          <div className={page.sheetActions}>
            <button type="button" className={page.primary} onClick={() => goAway(() => leave(LIST))}>
              Look in Products
            </button>
            <button type="button" className={page.button} onClick={() => void save.run(save.said!.old!, sent, held.photos, true)}>
              Send it again
            </button>
          </div>
        </ModalSheet>
      ) : null}
      {asking && save.made ? (
        <ModalSheet title={`${left} ${left === 1 ? 'photo' : 'photos'} not uploaded`} onClose={() => setAsking(false)}>
          <p className={page.lead}>The product is saved as a draft. You can add photos on its page.</p>
          <div className={page.sheetActions}>
            <button type="button" className={page.primary} onClick={() => setAsking(false)}>
              Stay
            </button>
            <button type="button" className={page.button} onClick={() => goAway(() => leave(LIST))}>
              Leave without them
            </button>
          </div>
        </ModalSheet>
      ) : asking ? (
        <ModalSheet title="Keep this as a draft?" onClose={() => setAsking(false)}>
          {draftWhy ? (
            <p id={`${id}-keep`} className={page.lead}>
              {draftWhy}
            </p>
          ) : null}
          <div className={page.sheetActions}>
            <button
              type="button"
              className={page.primary}
              aria-disabled={draftWhy !== null || undefined}
              aria-describedby={draftWhy ? `${id}-keep` : undefined}
              onClick={() => {
                if (draftWhy) return;
                setAsking(false);
                press('draft', null);
              }}
            >
              Keep draft
            </button>
            <button type="button" className={page.button} onClick={() => goAway(() => leave(LIST))}>
              Discard
            </button>
            <button type="button" className={page.button} onClick={() => setAsking(false)}>
              Keep editing
            </button>
          </div>
        </ModalSheet>
      ) : null}
    </>
  );
}
