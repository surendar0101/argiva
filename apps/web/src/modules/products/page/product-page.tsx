'use client';

/**
 * A product on one page: it saves its fields by themselves through one engine per product. The real
 * screen and Practice give it their own `desk`.
 */
import { useProductRouter } from '../nav';
import { mayEditDetails } from '@argiva/domain';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { countsUnsaved } from '../../../lib/unsaved-changes';
import type { ProductDesk } from '../desk';
import { BackToProducts } from '../list/back-link';
import list from '../list/list.module.css';
import { createSaveEngine, type Elsewhere, type FieldName, type PageSnapshot } from '../saves/engine';
import { SaveStatus } from '../saves/save-status';
import { SaveProvider, useField, useSavePage, useSaves } from '../saves/use-field';
import { Basics } from './basics';
import { createDrafts, DraftsContext } from './drafts';
import { CompareContext } from './field';
import { JumpStrip } from './jump-strip';
import { ProductLeaveGuard } from './leave-sheet';
import { Leftovers } from './leftovers';
import { MoreDetails } from './more-details';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { sectionId, type SectionName } from './section';
import { PageSheets, useClosedClashes } from './sheets';
import { PriceSection } from './price';
import { ReadyBar } from './ready-bar';
import { owesRead, useSafeRefresh } from './safe-refresh';
import { SizesSection } from './sizes';
import { PhotosSection } from './photos';
import { ARCHIVED_LOCK, changedWords, fieldId, LABELS, LIVE_LOCK, withOwnLines } from './words';

export interface ProductPageProps {
  desk: ProductDesk;
  product: PageProduct;
  /** The same read's values as the engine holds them: `fieldValues`, worked out on the server. */
  values: Record<FieldName, unknown>;
  /** Null when they could not be read: what needs them says so. */
  choices: ProductChoices | null;
  /** The piece the list was asked for by code. */
  openedPiece?: string | undefined;
  /** The calculator's price for each size or piece id, before GST; only for those who may set prices. */
  suggested?: Record<string, number> | undefined;
  /** Photo storage is set up. */
  uploadsOn?: boolean;
}

/** What is typed belongs to one product: another starts afresh. */
export function ProductPage(props: ProductPageProps) {
  return <OneProduct key={props.product.id} {...props} />;
}

/** The engine lives as long as this product's page: another product gets its own. */
function OneProduct(props: ProductPageProps) {
  const { desk, product, values } = props;
  // A product that moved leaves its engine holding everything; a new one starts from the page as it is.
  const [engine, setEngine] = useState(0);
  // Typed rows and prices outlive the engine, so that a renewed page still holds them.
  const [drafts] = useState(createDrafts);
  // The page arrives after the browser has looked for the address's "#section-…", as after the
  // redirect from an old step page. Only on arrival: a page that starts saving afresh stays put.
  useEffect(() => {
    const named = window.location.hash.slice(1);
    if (named.startsWith('section-')) document.getElementById(named)?.scrollIntoView?.({ block: 'start' });
  }, []);
  // Sign out asks about them too. Practice typing is not the shop's.
  useEffect(() => (desk.space === 'real' ? countsUnsaved(() => [...drafts.all().keys()]) : undefined), [desk.space, drafts]);
  return (
    <DraftsContext.Provider value={drafts}>
    <SaveProvider
      key={`${product.id}:${engine}`}
      create={() =>
        createSaveEngine({
          ...desk.saves(),
          productId: product.id,
          productName: product.name,
          space: desk.space,
          version: product.version,
          values,
        })
      }
    >
      <Screen {...props} onRenew={() => setEngine((before) => before + 1)} />
    </SaveProvider>
    </DraftsContext.Provider>
  );
}

/**
 * Page reads already drawn once. Fields save without a server action, so the browser's own kept copy
 * of this page (shown on Back) does not learn of them.
 */
const drawn = new WeakSet<PageProduct>();

/** Keeps what the engine knows and what the screen shows together. */
function useFreshPage(desk: ProductDesk, product: PageProduct, values: ProductPageProps['values'], page: PageSnapshot) {
  const engine = useSaves();
  const router = useProductRouter();
  const readAgain = useSafeRefresh(desk, product.id);
  // After the drawing, so the screen shows these values when the engine counts them as seen.
  useEffect(() => {
    engine.read(product.version, values);
  }, [engine, product, values]);
  // The same read drawn a second time is a kept copy: ask for a fresh one.
  const [first] = useState(product);
  useEffect(() => {
    if (drawn.has(first)) router.refresh();
    drawn.add(first);
  }, [first, router]);
  // A price that waits may have been approved elsewhere: read again when the person comes back.
  const waiting = [...product.sizes, ...product.pieces].some((item) => item.waiting);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible' && (waiting || owesRead(engine))) void readAgain();
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [waiting, engine, readAgain]);
  // Once for each thing that others changed.
  const behind = page.outOfDate ? JSON.stringify([page.others, page.elsewhere]) : '';
  useEffect(() => {
    if (behind) router.refresh();
  }, [behind, router]);
  // That refresh may have failed with the connection: once more for each time it comes back.
  const wasOffline = useRef(false);
  useEffect(() => {
    if (wasOffline.current && !page.offline && (page.outOfDate || owesRead(engine))) void readAgain();
    wasOffline.current = page.offline;
  }, [page.offline, page.outOfDate, engine, readAgain]);
}

function show(field: FieldName) {
  const control = document.getElementById(fieldId(field));
  control?.closest('details')?.setAttribute('open', '');
  control?.scrollIntoView?.({ block: 'center' });
  control?.focus();
}

const SECTION_OF: Record<Elsewhere['what'], SectionName> = {
  sizes: 'sizes',
  pieces: 'sizes',
  setup: 'sizes',
  photos: 'photos',
  charges: 'price',
  state: 'publish',
};

function showPart(what: Elsewhere['what']) {
  const title = document.getElementById(`${sectionId(SECTION_OF[what])}-title`);
  title?.scrollIntoView?.({ block: 'center' });
  title?.focus();
}

interface Note {
  key: string;
  words: string;
  /** Shows what was changed. */
  go: () => void;
}

/** "Ravi changed Care 2 min ago", kept on screen after the new value has arrived. */
function useOthersNote(page: PageSnapshot): Note[] {
  const [from, setFrom] = useState<Pick<PageSnapshot, 'others' | 'elsewhere'>>({ others: [], elsewhere: [] });
  const [notes, setNotes] = useState<Note[]>([]);
  if (from.others !== page.others || from.elsewhere !== page.elsewhere) {
    setFrom({ others: page.others, elsewhere: page.elsewhere });
    const news: Note[] = [
      ...page.others.map((change) => ({ key: change.field, words: changedWords(change.field, change), go: () => show(change.field) })),
      ...page.elsewhere.map((change) => ({ key: change.what, words: changedWords(change.what, change), go: () => showPart(change.what) })),
    ];
    // The latest of each; what was said before stays until something newer is said of the same thing.
    if (news.length) setNotes((before) => [...before.filter((note) => !news.some((one) => one.key === note.key)), ...news]);
  }
  return notes;
}

/** A save that ran out of tries is said over the page too, as its field may be out of sight. */
function Toast() {
  const engine = useSaves();
  const read = () =>
    (Object.keys(LABELS) as FieldName[]).find((name) => {
      const field = engine.field(name);
      return field.state === 'failed' && field.canRetry && !field.message;
    }) ?? '';
  const failed = useSyncExternalStore(engine.subscribe, read, read);
  const [closed, setClosed] = useState('');
  if (closed && closed !== failed) setClosed('');
  if (!failed || closed === failed) return null;
  return (
    <div className={styles.toast} data-testid="save-toast">
      <span>Could not save {LABELS[failed]}. Your text is kept. </span>
      <button type="button" onClick={() => engine.retry(failed)}>
        Try again
      </button>
      <button type="button" aria-label="Close this message" onClick={() => setClosed(failed)}>
        ×
      </button>
    </div>
  );
}

function Header({ desk, product, page }: { desk: ProductDesk; product: PageProduct; page: PageSnapshot }) {
  const name = useField('name').value as string | null;
  const code = useField('code').value as string | null;
  const trouble = page.offline || page.signedOut || page.moved !== null || page.notSaved > 0;
  return (
    <>
      <p className={styles.back}>
        <BackToProducts viewer={{ id: desk.space === 'practice' ? `practice ${desk.person}` : desk.person, role: desk.role }} />
      </p>
      <div className={styles.head}>
        <div className={styles.titleRow}>
          <h1>{name?.trim() || product.name}</h1>
          {product.state === 'archived' ? (
            <span className={list.stamp}>ARCHIVED</span>
          ) : (
            <span className={list.stamp} data-s={product.state === 'published' ? 'live' : 'draft'}>
              {product.state === 'published' ? 'LIVE' : 'DRAFT'}
            </span>
          )}
        </div>
        <div className={styles.meta}>
          <span className={styles.code}>{code}</span>
          <SaveStatus className={trouble ? styles.band : styles.status} />
        </div>
        <JumpStrip product={product} />
      </div>
    </>
  );
}

/**
 * What a published or archived product leads to: the screen reads it again. Saving starts afresh once
 * it is back as it was (restored, or unpublished), or, after the sheet is closed, once the screen
 * shows the new state and this person may still change it. What was kept then waits for "Try again".
 * `reload`: starting afresh would lose what is only on the screen.
 */
function useMoved(product: PageProduct, page: PageSnapshot, role: ProductDesk['role'], onRenew: () => void) {
  const router = useProductRouter();
  const state = page.moved?.state;
  const [seen, setSeen] = useState<{ version: number; closed: boolean } | null>(null);
  if (state && !seen) setSeen({ version: product.version, closed: false });
  if (!state && seen) setSeen(null);
  useEffect(() => {
    if (state) router.refresh();
  }, [state, router]);
  const back = state !== undefined && seen !== null && product.version > seen.version && product.state !== state;
  const goOn = Boolean(seen?.closed) && product.state === state && product.state !== 'archived' && mayEditDetails(role, product.state);
  const safe = page.keptOnDevice || !page.unsaved;
  const renew = (back || goOn) && !page.sending && safe;
  useEffect(() => {
    if (renew) onRenew();
  }, [renew, onRenew]);
  return {
    reload: goOn && !safe,
    open: !seen?.closed,
    close: () => setSeen((before) => before && { ...before, closed: true }),
    show: () => setSeen((before) => before && { ...before, closed: false }),
  };
}

function Screen({ desk, product, values, choices: loaded, openedPiece, suggested = {}, uploadsOn = false, onRenew }: ProductPageProps & { onRenew: () => void }) {
  const choices = withOwnLines(loaded, product);
  const page = useSavePage();
  const moved = useMoved(product, page, desk.role, onRenew);
  const clashes = useClosedClashes();
  const [wait] = useState(() => {
    const saves = desk.saves();
    return (ms: number, run: () => void) => saves.wait(ms, run);
  });
  useFreshPage(desk, product, values, page);
  const note = useOthersNote(page);

  // What is kept on the page belongs to someone else now.
  if (page.gone) {
    return (
      <div className={styles.screen}>
        <h1>Product</h1>
        <SaveStatus className={styles.band} />
        <button type="button" className={styles.button} onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }

  const archived = product.state === 'archived';
  const editable = !archived && mayEditDetails(desk.role, product.state);
  const lock = editable ? null : archived ? ARCHIVED_LOCK : LIVE_LOCK;
  return (
    <CompareContext.Provider value={clashes.reopen}>
    <div className={styles.screen}>
      <Header desk={desk} product={product} page={page} />
      {page.moved && !moved.open ? (
        <p className={styles.notice}>
          <button type="button" className={styles.link} onClick={moved.show}>
            See what is kept
          </button>
        </p>
      ) : null}
      {moved.reload ? (
        <div className={styles.notice}>
          <p>Reload to go on. Copy your text first: what is not saved is lost.</p>
          <button type="button" className={styles.button} onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      ) : null}
      {page.signedOut ? (
        <p className={styles.notice}>
          <a href="/admin/sign-in" target="_blank" rel="noopener">
            Sign in again
          </a>{' '}
          in the new tab, then come back here.
        </p>
      ) : null}
      {/* Always here: a region added with its words in it is not read out. */}
      <div aria-live="polite" data-testid="others-notes">
        {note.map(({ key, words, go }) => (
          <p key={key} className={styles.notice}>
            <span>{words}</span>{' '}
            <button type="button" className={styles.link} onClick={go}>
              Show
            </button>
          </p>
        ))}
      </div>
      {archived ? (
        <p className={styles.notice}>This product is archived, so nothing on it can be changed. Bring it back, or copy it.</p>
      ) : null}
      <Leftovers desk={desk} product={product} choices={choices} editable={editable} />
      <div className={styles.columns}>
        <div data-column="1">
          <PhotosSection desk={desk} product={product} editable={editable} uploadsOn={uploadsOn} />
          <Basics product={product} choices={choices} lock={lock} />
        </div>
        <div data-column="2">
          <SizesSection
            desk={desk}
            product={product}
            choices={choices}
            openedPiece={openedPiece}
            editable={editable}
            suggested={suggested}
            uploadsOn={uploadsOn}
          />
          <PriceSection desk={desk} product={product} suggested={suggested} />
          <MoreDetails desk={desk} product={product} choices={choices} lock={lock} />
        </div>
      </div>
      <ReadyBar desk={desk} product={product} above={<Toast />} />
      <PageSheets page={page} choices={choices} clashes={clashes} moved={moved} />
      <ProductLeaveGuard wait={wait} />
    </div>
    </CompareContext.Provider>
  );
}
