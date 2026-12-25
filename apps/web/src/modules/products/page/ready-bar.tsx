/**
 * The bar at the foot of the product page (spec 2.8): what is missing, Publish, or that it is live,
 * with Preview and the "…" menu. The missing list is the server's `missingForPublishing`.
 */
import { ProductLink, useProductRouter } from '../nav';
import { can, type PublishItem } from '@argiva/domain';
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { LinkPending } from '../../../components/admin/frame/waiting';
import { newToken } from '../../../lib/new-token';
import { formatRupees } from '../../../lib/rupees';
import type { ProductDesk } from '../desk';
import { changedWhen, MISSING } from '../list/words';
import { BLOCKERS } from '../preview/facts';
import { PreviewButton } from '../preview/preview-button';
import { useSavePage, useSaves } from '../saves/use-field';
import { useDrafts } from './drafts';
import { filled } from './jump-strip';
import { MainButton } from './main-button';
import { FIELD_OF, jumpTo, targetId } from './missing';
import type { PageProduct } from './page-product';
import { sendingPhotos } from './photo-changes';
import styles from './page.module.css';
import { markToSend, notShown } from './prices-seen';
import { ACTION_WAIT_MS, useProductActions, type ActionDone, type RunOptions } from './product-actions';
import { CopySheet, ProductMenu, type MenuChoice } from './product-menu';
import own from './ready-bar.module.css';
import { sectionId } from './section';
import { TypedSheet } from './typed-sheet';
import { OVER, UndoToast, type Told } from './undo-toast';

const OFFLINE = 'Needs a connection';
/** Set while a copy is being made, so that the copy's page can say its code. */
export const COPIED = 'argiva.admin.copied';
const forgetCopy = () => window.sessionStorage.removeItem(COPIED);
/** How long the page may take to show a price just saved. Past it Publish goes on, and the server checks. */
const REDRAW_WAIT_MS = 3_000;
/** Less than the server's minute, to allow for a slow answer. */
const UNDO_ARCHIVE_MS = 50_000;

/** Autosave does not redraw the page: once a needed field and the missing list differ, it is read again. */
function useFreshMissing(product: PageProduct) {
  const engine = useSaves();
  const router = useProductRouter();
  const read = () => {
    const page = engine.page();
    if (page.unsaved || page.offline || page.signedOut || page.moved || page.outOfDate) return '';
    const changed = FIELD_OF.filter(([item, field]) => filled(engine.field(field).value) === product.missing.includes(item)).map(([, field]) => field as string);
    if (product.blockers.length) {
      const category = engine.field('categoryId').value as string | null;
      const silver = (engine.field('silver').value as { silverCategoryId?: string | null } | null)?.silverCategoryId;
      if (category && category !== product.categoryId) changed.push(`category ${category}`);
      if (silver && silver !== product.silverCategoryId) changed.push(`silver ${silver}`);
    }
    return changed.join(';');
  };
  const differs = useSyncExternalStore(engine.subscribe, read, read);
  const asked = useRef('');
  useEffect(() => {
    const key = `${product.version}:${differs}`;
    if (!differs || asked.current === key) return;
    asked.current = key;
    router.refresh();
  }, [differs, product.version, router]);
}

/** The price waiting for the Owner; no amount is sent to a role that may not see it. */
function waitingWords(product: PageProduct): string | null {
  const waiting = [...product.sizes, ...product.pieces].flatMap((item) => (item.waiting ? [item.waiting] : []));
  if (!waiting.length) return null;
  const [one] = waiting;
  const what = waiting.length > 1 ? `${waiting.length} prices` : one!.paise === null ? 'A price' : formatRupees(one!.paise);
  return `${what} waiting for the Owner`;
}

function MissingWords({ product, role }: { product: PageProduct; role: string }) {
  const mayPrice = can(role, 'products.price');
  const approval = mayPrice && product.missing.includes('priced_stock') && (product.prices?.waiting ?? 0) > 0;
  const items = product.missing.filter((item) => !(approval && item === 'priced_stock'));
  if (!mayPrice && items.length === 1 && items[0] === 'priced_stock') {
    return <p>Ready for a price. The Owner or a Manager sets it.</p>;
  }
  /** The comma is inside the link's box, which is at least 44px wide: outside it, a short word stands apart. */
  const link = (item: PublishItem, comma: string) => (
    <a
      href={`#${targetId(item)}`}
      className={own.missing}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        jumpTo(item);
      }}
    >
      <span className={own.word}>{MISSING[item]}</span>
      {comma ? <span aria-hidden="true">{comma}</span> : null}
    </a>
  );
  return (
    <>
      {items.length ? (
        <p className={own.list}>
          Missing:{' '}
          {items.map((item, at) => {
            const comma = at < items.length - 1 ? ',' : '';
            return (
              <Fragment key={item}>
                {item === 'priced_stock' && !mayPrice ? `${MISSING[item]}${comma}` : link(item, comma)}
                {comma ? ' ' : ''}
              </Fragment>
            );
          })}
        </p>
      ) : null}
      {approval ? (
        <p>
          {role === 'owner' ? 'A price is waiting for your approval.' : 'Waiting for the Owner to approve the price.'}{' '}
          <ProductLink href="/admin" className={`${own.missing} ${own.word}`}>
            Sent for approval
            <LinkPending />
          </ProductLink>
        </p>
      ) : null}
    </>
  );
}

function setAsideWords({ prices, offers }: { prices: number; offers: number }): string {
  const count = (number: number, one: string) => (number ? [`${number} waiting ${one}${number === 1 ? '' : 's'}`] : []);
  const named = [...count(prices, 'price'), ...count(offers, 'offer')];
  if (!named.length) return '';
  return ` ${named.join(' and ')} set aside. ${prices + offers === 1 ? 'It needs' : 'They need'} sending again.`;
}

type Ask = 'publish' | 'copy' | 'archive';
const NOTHING: Record<Ask, string> = { publish: 'nothing was published', copy: 'no copy was made', archive: 'nothing was archived' };

/** `above` is said over the bar, as the Undo message is. */
export function ReadyBar({ desk, product, above }: { desk: ProductDesk; product: PageProduct; above?: ReactNode }) {
  const page = useSavePage();
  const { drafts } = useDrafts();
  const [clock] = useState(() => desk.saves());
  const { run, busy, said, setSaid } = useProductActions(desk, product.id);
  const [told, setTold] = useState<Told | null>(null);
  const [asking, setAsking] = useState<Ask | null>(null);
  /** The sheet's Save is running. */
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  /** Kept until a copy is made or refused, so that trying again cannot make a second one. */
  const copyToken = useRef<string | null>(null);
  const sending = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(product);
  const redrawn = useRef(() => {});
  useEffect(() => {
    shown.current = product;
    redrawn.current();
  }, [product]);
  useFreshMissing(product);

  const prefix = desk.space === 'practice' ? 'Practice: ' : '';
  // Read through a ref: an Undo is pressed on a later drawing than the one that made it.
  const name = product.name;

  useEffect(() => {
    const from = window.sessionStorage.getItem(COPIED);
    if (!from || from === product.id) return;
    // After the drawing, so that the status region is there before its words and is read out.
    const timer = window.setTimeout(() => {
      forgetCopy();
      setTold({ words: `${prefix}Copied as ${product.code}` });
    });
    return () => window.clearTimeout(timer);
  }, [product.id, product.code, prefix]);

  /** The button just pressed is often gone: the focus goes to the bar, whose next stop is Undo. */
  function tell(next: Told) {
    setTold(next);
    title.current?.focus({ preventScroll: true });
  }
  const after = (words: string, undo?: () => void): Told => ({ words: `${prefix}${words}`, ...(undo ? { undo } : {}) });

  const focusTitle = () => title.current?.focus({ preventScroll: true });
  /** After a refusal the button that was pressed may be gone, or about to go. */
  const focusIfLost = () => {
    if (alive.current && document.activeElement === document.body) focusTitle();
  };

  /**
   * Sent with the prices this person knows: those on the screen when they decided and those they saved
   * themselves (prices-seen.ts). The page is waited for until it shows their own.
   */
  async function publish() {
    // Each photo saved raises the version, so a publish now would be refused as out of date.
    if (sendingPhotos(drafts.all())) {
      setSaid({ words: 'A photo is still uploading, so nothing was published. Try again when it has finished.' });
      return focusTitle();
    }
    const own = drafts.ownPrices;
    if (notShown(shown.current, own).length) {
      setSaving(true);
      await new Promise<void>((resolve) => {
        const stop = clock.wait(REDRAW_WAIT_MS, resolve);
        redrawn.current = () => {
          if (notShown(shown.current, own).length) return;
          stop();
          resolve();
        };
      });
      redrawn.current = () => {};
      if (!alive.current) return;
      // Not there after the wait, it was taken away meanwhile: never waited for again.
      for (const key of notShown(shown.current, own)) own.delete(key);
      setSaving(false);
    }
    const seenPrices = () => markToSend(product, shown.current, own);
    setTold(null);
    let reload = false;
    if (await run('publish', 'nothing was published', desk.publish, () => ({ seenPrices: seenPrices() }), { refused: (answer) => void (reload = Boolean(answer.reload)) })) {
      tell(after(`Published ${name}.`, () => void undoPublish()));
    } else if (reload) focusTitle();
    else focusIfLost();
  }
  /** An Undo that may still work stays, with its 10 seconds again. */
  async function undo(what: string, action: ProductDesk['publish'], done: (answer: ActionDone) => Told) {
    let over = false;
    const refused: RunOptions['refused'] = (answer) => void (over = Boolean(answer.reload) || OVER.includes(answer.message));
    const answer = await run(what, 'nothing was undone', action, {}, { refused });
    if (answer) tell(done(answer));
    else if (over) {
      setTold(null);
      focusTitle();
    } else setTold((shown) => shown && { ...shown });
  }
  const undoPublish = () => undo('unpublish', desk.unpublish, () => after(`${name} is a draft again.`));
  async function unpublish() {
    setTold(null);
    if (await run('unpublish', 'nothing was unpublished', desk.unpublish)) tell(after(`Unpublished ${name}. It is a draft again.`));
  }
  async function archive() {
    setTold(null);
    const done: ActionDone | null = await run('archive', 'nothing was archived', desk.archive);
    if (!done) return;
    const aside = done.setAside ?? { prices: 0, offers: 0 };
    const again = aside.prices + aside.offers ? ` What was set aside needs sending again.` : '';
    const undoArchive = () => void undo('restore', desk.undoArchive, (answer) => after(`${answer.message}${again}`));
    tell({ ...after(`Archived ${name}.${setAsideWords(aside)}`, undoArchive), until: clock.now() + UNDO_ARCHIVE_MS });
  }
  async function restore() {
    setTold(null);
    // The version on screen: an engine that heard of the archiving from a refused save holds an older one.
    const done = await run('restore', 'nothing was brought back', desk.restore, { expectedVersion: String(product.version) }, { past: true });
    if (done) tell(after(`${name} is a draft again.`));
  }
  async function copy() {
    // A second tap: the first one's mark must stay.
    if (sending.current) return;
    sending.current = true;
    const token = (copyToken.current ??= newToken());
    window.sessionStorage.setItem(COPIED, product.id);
    let made = false;
    try {
      const done = await run(
        'copy',
        'no copy was made',
        // With no answer to read, the page has moved on to the copy.
        async (data) => {
          const answer = await desk.copy(data);
          made = !answer || answer.status === 'saved';
          return answer;
        },
        { token },
        {
          noAnswer: 'No answer came. Try again here: it will not make a second copy.',
          refused: () => void (copyToken.current = null),
        },
      );
      if (done) {
        copyToken.current = null;
        setCopying(false);
      }
    } catch (error) {
      // Gone to the copy.
      made = true;
      copyToken.current = null;
      throw error;
    } finally {
      sending.current = false;
      // Nothing to announce later.
      if (!made) forgetCopy();
    }
  }

  const does: Record<Ask, () => void> = {
    publish: () => void publish(),
    copy: () => {
      setSaid(null);
      setCopying(true);
    },
    archive: () => void archive(),
  };
  const working = busy !== null || saving;
  function start(what: Ask) {
    if (working) return;
    if (drafts.count().any) setAsking(what);
    else does[what]();
  }
  /** The sheet's Save: the bar shows it, and nothing goes on once it is given up or the page left. */
  async function saveThen(what: Ask) {
    setAsking(null);
    setTold(null);
    setSaid(null);
    setSaving(true);
    focusTitle();
    let stop = () => {};
    const saved = await Promise.race([
      drafts.saveAll().catch(() => false),
      new Promise<null>((resolve) => {
        stop = clock.wait(ACTION_WAIT_MS, () => resolve(null));
      }),
    ]);
    stop();
    if (!alive.current) return;
    setSaving(false);
    if (saved === null) setSaid({ words: `Your changes are still being saved, so ${NOTHING[what]}. Try again in a moment.` });
    else if (saved) does[what]();
    // Only what no Save button saves is left: asked again without one. Anything else says why at
    // its row, and nothing goes on.
    else if (!drafts.savable()) setAsking(what);
  }
  const choose = (choice: MenuChoice) => {
    if (choice !== 'unpublish') start(choice);
    else if (!working) void unpublish();
  };

  const archived = product.state === 'archived';
  const live = product.state === 'published';
  const manage = can(desk.role, 'products.manage');
  const ready = product.state === 'draft' && product.missing.length === 0;
  // Nothing missing, and the server would still say no.
  const blockers = ready ? product.blockers : [];
  const publishable = ready && !blockers.length;
  const waiting = live ? waitingWords(product) : null;
  const off = page.offline || page.gone !== null;

  return (
    <section
      id={sectionId('publish')}
      className={own.ready}
      data-state={product.state}
      aria-labelledby={`${sectionId('publish')}-title`}
    >
      <h2 ref={title} id={`${sectionId('publish')}-title`} tabIndex={-1} className="argiva-visually-hidden">
        Publishing
      </h2>
      <div className={own.over}>
        {above}
        <UndoToast
          told={told}
          busy={working}
          clock={clock}
          onClose={() => {
            // The toast goes with whatever in it had the focus.
            if (document.activeElement?.closest('[data-testid="undo-toast"]')) focusTitle();
            setTold(null);
          }}
        />
      </div>
      <div className={own.words}>
        {archived ? <p>Archived. Customers cannot see it.</p> : null}
        {live ? (
          <p>{product.publishedAt ? `Live since ${changedWhen(new Date(product.publishedAt), new Date()).replace('Yesterday', 'yesterday')}` : 'Live'}</p>
        ) : null}
        {waiting ? <p className={styles.waiting}>{waiting}</p> : null}
        {publishable ? <p>{manage ? 'Ready to publish' : 'Ready to publish. The Owner or a Manager publishes it.'}</p> : null}
        {blockers.map((blocker) => (
          <p key={blocker}>{BLOCKERS[blocker]}</p>
        ))}
        {saving && !(publishable && manage) ? <p role="status">Saving…</p> : null}
        {product.state === 'draft' && !ready ? <MissingWords product={product} role={desk.role} /> : null}
        {/* Beside Publish where that is shown. */}
        {page.offline && manage && !publishable ? <p>{OFFLINE}</p> : null}
        {said && !copying ? (
          <p role="alert" className={styles.problem}>
            {said.words}{' '}
            {said.signIn ? (
              <a href="/admin/sign-in" target="_blank" rel="noopener">
                Sign in
              </a>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className={own.buttons}>
        <span className={own.preview} inert={saving}>
          <PreviewButton href={desk.previewHref(product.id)} />
        </span>
        {publishable && manage ? (
          <MainButton why={page.offline ? OFFLINE : null} blocked={page.gone !== null} busy={working} onPress={() => start('publish')}>
            {saving ? 'Saving…' : busy === 'publish' ? 'Publishing…' : 'Publish'}
          </MainButton>
        ) : null}
        {archived && manage ? (
          <button type="button" className={styles.button} disabled={off} aria-disabled={working || undefined} onClick={() => !working && void restore()}>
            Bring back as a draft
          </button>
        ) : null}
        <ProductMenu product={product} role={desk.role} disabled={working || off} choose={choose} />
      </div>
      {asking ? (
        <TypedSheet
          count={drafts.count()}
          lead={
            asking === 'copy'
              ? 'What you typed is not copied, and is lost when the copy opens.'
              : drafts.savable()
                ? 'What you typed is saved only with its Save button.'
                : 'It is still being sent, or can no longer be saved. The page shows which.'
          }
          save={drafts.savable() ? () => void saveThen(asking) : undefined}
          goOn={{
            words: asking === 'publish' ? 'Publish without saving' : asking === 'copy' ? 'Copy without saving' : 'Archive without saving',
            run: () => {
              setAsking(null);
              does[asking]();
            },
          }}
          onStay={() => setAsking(null)}
        />
      ) : null}
      {copying ? (
        <CopySheet
          name={name}
          busy={busy === 'copy'}
          said={said?.words ?? null}
          make={() => void copy()}
          onClose={() => {
            setCopying(false);
            setSaid(null);
          }}
        />
      ) : null}
    </section>
  );
}
