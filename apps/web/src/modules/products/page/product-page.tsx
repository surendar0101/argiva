'use client';

/**
 * A product on one page: it saves its fields by themselves through one engine per product. The real
 * screen and Practice give it their own `desk`.
 */
import { mayEditDetails } from '@argiva/domain';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ProductChoices } from '../../../components/admin/products/choices';
import { ProductActionButtons } from '../../../components/admin/products/product-action-buttons';
import type { ProductDesk } from '../desk';
import { BackToProducts } from '../list/back-link';
import list from '../list/list.module.css';
import { createSaveEngine, type FieldName, type OtherChange, type PageSnapshot } from '../saves/engine';
import { SaveStatus } from '../saves/save-status';
import { SaveProvider, useField, useSavePage, useSaves } from '../saves/use-field';
import { Basics } from './basics';
import { fieldValues } from './field-values';
import { JumpStrip } from './jump-strip';
import { MoreDetails } from './more-details';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { PhotosSummary, PriceSummary, PublishSummary, SizesSummary } from './summaries';
import { ago, ARCHIVED_LOCK, fieldId, LABELS, LIVE_LOCK } from './words';

export interface ProductPageProps {
  desk: ProductDesk;
  product: PageProduct;
  /** Null when they could not be read: what needs them says so. */
  choices: ProductChoices | null;
  /** The piece the list was asked for by code. */
  openedPiece?: string | undefined;
}

/** The engine lives as long as this product's page: another product gets its own. */
export function ProductPage(props: ProductPageProps) {
  const { desk, product } = props;
  return (
    <SaveProvider
      key={product.id}
      create={() =>
        createSaveEngine({
          ...desk.saves(),
          productId: product.id,
          productName: product.name,
          space: desk.space,
          version: product.version,
          values: fieldValues(product),
        })
      }
    >
      <Screen {...props} />
    </SaveProvider>
  );
}

/**
 * Page reads already drawn once. Fields save without a server action, so the browser's own kept copy
 * of this page (shown on Back) does not learn of them.
 */
const drawn = new WeakSet<PageProduct>();

/** Keeps what the engine knows and what the screen shows together. */
function useFreshPage(product: PageProduct, page: PageSnapshot) {
  const engine = useSaves();
  const router = useRouter();
  // After the drawing, so the screen shows these values when the engine counts them as seen.
  useEffect(() => {
    engine.read(product.version, fieldValues(product));
  }, [engine, product]);
  // The same read drawn a second time is a kept copy: ask for a fresh one.
  const [first] = useState(product);
  useEffect(() => {
    if (drawn.has(first)) router.refresh();
    drawn.add(first);
  }, [first, router]);
  // Once for each thing that others changed.
  const behind = page.outOfDate ? JSON.stringify([page.others, page.elsewhere]) : '';
  useEffect(() => {
    if (behind) router.refresh();
  }, [behind, router]);
}

/** "Ravi changed Care 2 min ago", kept on screen after the new value has arrived. */
function useOthersNote(page: PageSnapshot) {
  const say = ({ field, by, at }: OtherChange) => ({
    field,
    words: `${by ? `${by} changed ${LABELS[field]}` : `${LABELS[field]} was changed`} ${ago(at)}.`,
  });
  const [from, setFrom] = useState(page.others);
  const [note, setNote] = useState<{ field: FieldName; words: string }[]>([]);
  if (from !== page.others) {
    setFrom(page.others);
    if (page.others.length) setNote(page.others.map(say));
  }
  return note;
}

function show(field: FieldName) {
  const control = document.getElementById(fieldId(field));
  control?.closest('details')?.setAttribute('open', '');
  control?.scrollIntoView?.({ block: 'center' });
  control?.focus();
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
        <BackToProducts viewer={{ id: desk.person, role: desk.role }} />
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

function Screen({ desk, product, choices, openedPiece }: ProductPageProps) {
  const page = useSavePage();
  useFreshPage(product, page);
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
    <div className={styles.screen}>
      <Header desk={desk} product={product} page={page} />
      {page.signedOut ? (
        <p className={styles.notice}>
          <a href="/admin/sign-in" target="_blank" rel="noopener">
            Sign in again
          </a>{' '}
          in the new tab, then come back here.
        </p>
      ) : null}
      {note.map(({ field, words }) => (
        <p key={field} className={styles.notice}>
          <span>{words}</span>{' '}
          <button type="button" className={styles.link} onClick={() => show(field)}>
            Show
          </button>
        </p>
      ))}
      {archived ? (
        <div className={styles.notice}>
          <p>This product is archived, so nothing on it can be changed. Restore it first, or copy it.</p>
          <ProductActionButtons product={product} role={desk.role} copy={desk.copy} archive={desk.archive} restore={desk.restore} />
        </div>
      ) : null}
      <div className={styles.columns}>
        <div data-column="1">
          <PhotosSummary product={product} mayChange={editable} />
          <Basics product={product} choices={choices} lock={lock} />
        </div>
        <div data-column="2">
          <SizesSummary desk={desk} product={product} choices={choices} openedPiece={openedPiece} mayChangeSetup={editable} />
          <PriceSummary product={product} />
          <MoreDetails desk={desk} product={product} choices={choices} lock={lock} />
          <PublishSummary product={product} />
        </div>
      </div>
      <Toast />
    </div>
  );
}
