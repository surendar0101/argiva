/**
 * The bar at the foot of the product page (spec 2.8): what is missing, Publish, or that it is live,
 * with Preview and the "…" menu. The missing list is the server's `missingForPublishing`.
 */
import { can, type PublishItem } from '@argiva/domain';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { LinkPending } from '../../../components/admin/frame/waiting';
import { formatRupees } from '../../../lib/rupees';
import type { ProductDesk } from '../desk';
import { changedWhen, MISSING } from '../list/words';
import { PreviewButton } from '../preview/preview-button';
import { useSavePage, useSaves } from '../saves/use-field';
import { useDrafts } from './drafts';
import { filled } from './jump-strip';
import { FIELD_OF, jumpTo, targetId } from './missing';
import type { PageProduct } from './page-product';
import styles from './page.module.css';
import { useProductActions, type ActionDone } from './product-actions';
import { CopySheet, ProductMenu, type MenuChoice } from './product-menu';
import own from './ready-bar.module.css';
import { sectionId } from './section';
import { TypedSheet } from './typed-sheet';
import { UndoToast, type Told } from './undo-toast';

/** Set while a copy is being made, so that the copy's page can say its code. */
export const COPIED = 'argiva.admin.copied';
const forgetCopy = () => window.sessionStorage.removeItem(COPIED);

/** Autosave does not redraw the page: once a needed field and the missing list differ, it is read again. */
function useFreshMissing(product: PageProduct) {
  const engine = useSaves();
  const router = useRouter();
  const read = () => {
    const page = engine.page();
    if (page.unsaved || page.offline || page.signedOut || page.moved || page.outOfDate) return '';
    return FIELD_OF.filter(([item, field]) => filled(engine.field(field).value) === product.missing.includes(item)).join(';');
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
  const link = (item: PublishItem) => (
    <a
      href={`#${targetId(item)}`}
      className={own.missing}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        jumpTo(item);
      }}
    >
      {MISSING[item]}
    </a>
  );
  return (
    <>
      {items.length ? (
        <p className={own.list}>
          Missing:{' '}
          {items.map((item, at) => (
            <span key={item}>
              {item === 'priced_stock' && !mayPrice ? MISSING[item] : link(item)}
              {at < items.length - 1 ? ', ' : ''}
            </span>
          ))}
        </p>
      ) : null}
      {approval ? (
        <p>
          {role === 'owner' ? 'A price is waiting for your approval.' : 'Waiting for the Owner to approve the price.'}{' '}
          <Link href="/admin" className={own.missing}>
            Sent for approval
            <LinkPending />
          </Link>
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

export function ReadyBar({ desk, product }: { desk: ProductDesk; product: PageProduct }) {
  const page = useSavePage();
  const { drafts } = useDrafts();
  const [clock] = useState(() => desk.saves());
  const { run, busy, said, setSaid } = useProductActions(desk, product.id);
  const [told, setTold] = useState<Told | null>(null);
  const [asking, setAsking] = useState<Ask | null>(null);
  const [copying, setCopying] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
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

  async function publish() {
    setTold(null);
    if (await run('publish', 'nothing was published', desk.publish)) tell(after(`Published ${name}.`, () => void undoPublish()));
  }
  async function undoPublish() {
    const done = await run('unpublish', 'nothing was undone', desk.unpublish);
    if (done) tell(after(`${name} is a draft again.`));
    else setTold(null);
  }
  async function unpublish() {
    setTold(null);
    if (await run('unpublish', 'nothing was unpublished', desk.unpublish)) tell(after(`Unpublished ${name}. It is a draft again.`));
  }
  async function archive() {
    setTold(null);
    const done: ActionDone | null = await run('archive', 'nothing was archived', desk.archive);
    if (!done) return;
    const aside = done.setAside ?? { prices: 0, offers: 0 };
    tell(after(`Archived ${name}.${setAsideWords(aside)}`, () => void undoArchive(aside.prices + aside.offers)));
  }
  async function undoArchive(aside: number) {
    const done = await run('restore', 'nothing was undone', desk.undoArchive);
    if (!done) return setTold(null);
    const again = aside ? ` What was set aside needs sending again.` : '';
    tell(after(`${done.message}${again}`));
  }
  async function restore() {
    setTold(null);
    // The version on screen: an engine that heard of the archiving from a refused save holds an older one.
    const done = await run('restore', 'nothing was brought back', desk.restore, { expectedVersion: String(product.version) }, { past: true });
    if (done) tell(after(`${name} is a draft again.`));
  }
  async function copy(token: string) {
    window.sessionStorage.setItem(COPIED, product.id);
    const done = await run('copy', 'no copy was made', desk.copy, { token });
    // With no answer the page has moved on to the copy.
    if (done) setCopying(false);
  }
  // A refused copy leaves nothing to announce later.
  useEffect(() => {
    if (copying && said) forgetCopy();
  }, [copying, said]);

  const does: Record<Ask, () => void> = {
    publish: () => void publish(),
    copy: () => {
      setSaid(null);
      setCopying(true);
    },
    archive: () => void archive(),
  };
  function start(what: Ask) {
    if (busy) return;
    if (drafts.count().any) setAsking(what);
    else does[what]();
  }
  const choose = (choice: MenuChoice) => (choice === 'unpublish' ? void unpublish() : start(choice));

  const archived = product.state === 'archived';
  const live = product.state === 'published';
  const manage = can(desk.role, 'products.manage');
  const ready = product.state === 'draft' && product.missing.length === 0;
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
      <UndoToast told={told} busy={busy !== null} clock={clock} onClose={() => setTold(null)} />
      <div className={own.words}>
        {archived ? <p>Archived. Customers cannot see it.</p> : null}
        {live ? (
          <p>{product.publishedAt ? `Live since ${changedWhen(new Date(product.publishedAt), new Date()).replace('Yesterday', 'yesterday')}` : 'Live'}</p>
        ) : null}
        {waiting ? <p className={styles.waiting}>{waiting}</p> : null}
        {ready ? <p>{manage ? 'Ready to publish' : 'Ready to publish. The Owner or a Manager publishes it.'}</p> : null}
        {product.state === 'draft' && !ready ? <MissingWords product={product} role={desk.role} /> : null}
        {page.offline && manage ? <p>Needs a connection</p> : null}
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
        <PreviewButton href={desk.previewHref(product.id)} inBar />
        {ready && manage ? (
          <button type="button" className={styles.primary} disabled={busy !== null || off} onClick={() => start('publish')}>
            {busy === 'publish' ? 'Publishing…' : 'Publish'}
          </button>
        ) : null}
        {archived && manage ? (
          <button type="button" className={styles.button} disabled={busy !== null || off} onClick={() => void restore()}>
            Bring back as a draft
          </button>
        ) : null}
        <ProductMenu product={product} role={desk.role} disabled={busy !== null || off} choose={choose} />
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
          save={
            drafts.savable()
              ? () => {
                  setAsking(null);
                  void drafts.saveAll().then((saved) => {
                    if (saved) does[asking]();
                    // Only what no Save button saves is left: asked again without one. Anything else
                    // says why at its row, and nothing goes on.
                    else if (!drafts.savable()) setAsking(asking);
                  });
                }
              : undefined
          }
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
          make={(token) => void copy(token)}
          onClose={() => {
            setCopying(false);
            setSaid(null);
          }}
        />
      ) : null}
    </section>
  );
}
