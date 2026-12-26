'use client';

/**
 * The practice area for products. The list, Quick add and the product page are the real screens, run
 * on practice's own desk; prices, lists, silver and approvals have their practice views. Everything is
 * kept on this device until sign-out and nothing is sent to the server.
 */
import { defaultThemeId, type ThemeId } from '@argiva/design-tokens';
import { can, type AdminRole } from '@argiva/domain';
import { Button } from '@argiva/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import listStyles from '../../../../modules/products/list/list.module.css';
import { ListScreen } from '../../../../modules/products/list/list-screen';
import { toQuery } from '../../../../modules/products/list/query';
import { readView } from '../../../../modules/products/list/read-view';
import { ProductLink, ProductNavProvider, type ProductNav } from '../../../../modules/products/nav';
import { unlessTyped } from '../../price-sheets/leave-guard';
import { ProductPage } from '../../../../modules/products/page/product-page';
import { QuickAdd } from '../../../../modules/products/quick-add/quick-add';
import { SavedToast } from '../../../../modules/products/quick-add/saved-toast';
import styles from '../../admin.module.css';
import { ApprovalList } from '../../pricing/approval-list';
import { approvalView } from '../../pricing/approval-view';
import { LowStockForm } from '../../products/list-forms';
import { ListsPanel } from '../../products/lists-panel';
import { useHydrated } from '../../use-hydrated';
import own from '../playground.module.css';
import { Gone } from './gone';
import { PhotoUrls } from './photo-urls';
import { PracticePrice } from './practice-price';
import { practiceAnswers } from './practice-answers';
import { practiceBulkDesk } from './practice-bulk-desk';
import { practiceDesk, practiceQuickAddDesk } from './practice-desk';
import { practiceFind, practiceList } from './practice-list';
import { addressOfHash, hrefOf, routeOf, shownUrls } from './practice-nav';
import { practicePage } from './practice-page';
import { PracticePrices } from './practice-prices';
import { RolePanel } from './role-panel';
import type { PracticeProducts, TryAs } from './types';
import { usePractice } from './use-practice';
import { ValuesView } from './values-view';
import { practiceChoices, practiceRequests } from './views';

export function ProductsPractice({
  userId,
  role,
  view,
  lookId = defaultThemeId,
}: {
  userId: string;
  role: AdminRole;
  view?: 'prices' | undefined;
  /** The shop's look, for the tiles shown beside prices. */
  lookId?: ThemeId | undefined;
}) {
  // The device is only read once the page is running, so the server's page and the first one match.
  const hydrated = useHydrated();
  return hydrated ? <Board userId={userId} role={role} start={view} lookId={lookId} /> : <p>Getting your practice ready…</p>;
}

function Board({ userId, role, start, lookId }: { userId: string; role: AdminRole; start: 'prices' | undefined; lookId: ThemeId }) {
  const { state, warning, apply, read, reset } = usePractice(userId);
  const [tryAs, setTryAs] = useState<TryAs>(role);
  const [address, setAddress] = useState(() => addressOfHash(window.location.hash) ?? (start === 'prices' ? '/admin/prices' : '/admin/products'));
  const [added, setAdded] = useState('');
  const [resets, setResets] = useState(0);
  // Where this page's practice photos are shown from. Given up when the page is left.
  const [urls] = useState(() => new PhotoUrls());
  const content = useRef<HTMLDivElement>(null);
  const resetMessage = useRef<HTMLParagraphElement>(null);
  /** Goes up when the person moves to another screen, so it is given focus. */
  const [moves, setMoves] = useState(0);

  const nav = useMemo<ProductNav>(
    () => ({
      href: hrefOf,
      go: (to, options) => {
        window.history[options?.replace ? 'replaceState' : 'pushState'](null, '', hrefOf(to));
        setAddress(to);
        setAdded('');
        // A chip or a search changes the list in place.
        if (!options?.replace) setMoves((count) => count + 1);
      },
    }),
    [],
  );
  useEffect(() => {
    const back = () => {
      const to = addressOfHash(window.location.hash);
      if (to !== null) setAddress(to);
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => shownUrls(urls), [urls]);
  useEffect(() => () => urls.clear(), [urls]);
  // A photo that is gone from practice (removed, replaced, or practice was reset) loses its picture.
  useEffect(() => {
    urls.keepOnly(new Set(state.products.flatMap((one) => one.photos.map((photo) => photo.id))));
  }, [state, urls]);
  const route = routeOf(address);
  useEffect(() => {
    // The list puts its own place back.
    if (!moves || route.at === 'list') return;
    content.current?.focus({ preventScroll: true });
    content.current?.scrollIntoView?.({ block: 'start' });
    // Once for each move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves]);
  useEffect(() => {
    if (resets) resetMessage.current?.focus();
  }, [resets]);

  const answers = practiceAnswers({
    tryAs,
    apply,
    added: setAdded,
  });
  const waiting = practiceRequests(state);
  const onProduct = route.at === 'product' || route.at === 'price';

  const tab = (to: string, label: string, at: readonly string[]) => (
    <ProductLink className={own.tab} href={to} aria-current={at.includes(route.at) ? 'page' : undefined}>
      {label}
    </ProductLink>
  );

  return (
    <ProductNavProvider value={nav}>
      <div className={styles.form}>
        {onProduct ? null : (
          <>
            <p>
              Everything about products can be tried here on the real screens, by the same rules. It is kept only on this device and cleared
              at sign-out, and nothing is sent to the shop. Photos you add here are shown from your device, are never uploaded and are gone
              when you leave the page.
            </p>
            <p>To practise on one of your real products, open it, then More details, then Offers and charges, and press Try in Practice.</p>
          </>
        )}
        {warning ? (
          <p className={styles.warning} role="alert">
            {warning}
          </p>
        ) : null}
        <RolePanel role={tryAs} onChange={(next) => unlessTyped(() => setTryAs(next))} />
        <div className={own.start}>
          <Button
            variant="outline"
            onClick={() =>
              unlessTyped(() => {
                reset();
                nav.go('/admin/products');
                setResets((count) => count + 1);
              })
            }
          >
            Reset practice products
          </Button>
        </div>
        <p ref={resetMessage} className={resets ? styles.success : styles.quiet} role="status" tabIndex={-1}>
          {resets ? 'Practice products are back to the samples.' : ''}
        </p>
        <nav aria-label="Practice products" className={styles.actions}>
          {tab('/admin/products', 'Products', ['list', 'add', 'product', 'price'])}
          {tab('/admin/prices', 'Prices', ['prices'])}
          {tab('/admin/lists', 'Size lists and tags', ['lists'])}
          {tab('/admin/categories', 'Silver and settings', ['values'])}
          {tab('/admin/approvals', can(tryAs, 'pricing.edit') ? `Approvals (${waiting.length})` : 'Approvals', ['approvals'])}
        </nav>

        {/* Screens start afresh for another role or after a reset. */}
        <div key={`${resets} ${tryAs}`} ref={content} tabIndex={-1} className={styles.form}>
          {route.at === 'list' || route.at === 'add' ? (
            <ListAndAdd
              state={state}
              userId={userId}
              role={tryAs}
              route={route}
              apply={apply}
              read={read}
              urls={urls}
              nav={nav}
              lookId={lookId}
            />
          ) : null}
          {route.at === 'product' ? (
            <OneProduct state={state} userId={userId} role={tryAs} route={route} apply={apply} read={read} urls={urls} nav={nav} />
          ) : null}
          {route.at === 'price' ? (
            <PracticePrice state={state} productId={route.id} host={{ userId, role: tryAs, apply, read }} urls={urls} />
          ) : null}
          {route.at === 'prices' ? (
            <>
              <h2>Practice prices</h2>
              <PracticePrices
                state={state}
                part={route.part}
                host={{ userId, role: tryAs, apply, read }}
                urls={urls}
                lookId={lookId}
                onSilver={() => nav.go('/admin/categories')}
                onBack={() => nav.go('/admin/products')}
              />
            </>
          ) : null}
          {route.at === 'lists' ? (
            <>
              <h2>Practice size lists and tags</h2>
              {can(tryAs, 'lists.manage') ? (
                <>
                  <h2>Low stock</h2>
                  <LowStockForm action={answers.saveLimit} limit={state.lowStockLimit} />
                  <ListsPanel lists={practiceChoices(state)} saveSizeList={answers.saveSizeList} saveTag={answers.saveTag} />
                </>
              ) : (
                <p>Only the Owner and Managers change size lists, occasions, styles and the low-stock limit.</p>
              )}
            </>
          ) : null}
          {route.at === 'values' ? (
            <>
              <h2>Practice silver and settings</h2>
              <ValuesView state={state} tryAs={tryAs} answers={answers} said={added} />
            </>
          ) : null}
          {route.at === 'approvals' ? (
            <>
              <h2>Practice approvals</h2>
              {can(tryAs, 'pricing.edit') ? (
                <ApprovalList
                  requests={waiting.map(approvalView)}
                  canDecide={can(tryAs, 'pricing.approve')}
                  action={answers.decide}
                  batchAction={answers.decideMany}
                  wholeBatchAction={answers.decideBatch}
                  withoutNotes
                  practice
                />
              ) : (
                <p>Waiting prices are decided by the Owner, and seen by Managers. This role does not see them.</p>
              )}
            </>
          ) : null}
        </div>
      </div>
    </ProductNavProvider>
  );
}

interface ScreenProps {
  state: PracticeProducts;
  userId: string;
  role: TryAs;
  apply: ReturnType<typeof usePractice>['apply'];
  read: ReturnType<typeof usePractice>['read'];
  urls: PhotoUrls;
  nav: ProductNav;
}

function ListAndAdd({
  state,
  userId,
  role,
  route,
  apply,
  read,
  urls,
  nav,
  lookId,
}: ScreenProps & { route: { at: 'list' | 'add'; params: Record<string, string[]> }; lookId: ThemeId }) {
  const canPrice = can(role, 'products.price');
  // The list's address stays as it was under Quick add.
  const query = route.at === 'add' ? '' : JSON.stringify(route.params);
  const view = useMemo(() => readView(query ? (JSON.parse(query) as Record<string, string[]>) : {}, undefined, canPrice), [query, canPrice]);
  const listed = useMemo(() => {
    const { rows, counts } = practiceList(state, toQuery(view), role, urls);
    return { result: { rows, next: null, total: rows.length }, counts: Promise.resolve(counts), now: new Date().toISOString() };
  }, [state, view, role, urls]);
  const desk = useMemo(() => practiceQuickAddDesk({ userId, role, apply, read, urls }), [userId, role, apply, read, urls]);
  const choices = useMemo(() => practiceChoices(state), [state]);
  const bulk = useMemo(
    () => practiceBulkDesk({ userId, role, apply, read, urls, lookId, open: nav.go }),
    [userId, role, apply, read, urls, lookId, nav],
  );

  return (
    <>
      <h2>Practice products</h2>
      {can(role, 'products.edit') ? (
        <p>
          <ProductLink className={listStyles.primary} href="/admin/products/new">
            Add product
          </ProductLink>
        </p>
      ) : null}
      <ListScreen
        bulk={bulk}
        view={view}
        result={listed.result}
        counts={listed.counts}
        categories={state.categories.map(({ id, name }) => ({ id, name }))}
        // Its own owner, so that the real list and this one never show each other's kept rows.
        viewer={{ id: `practice ${userId}`, role, canEdit: can(role, 'products.edit'), canPrice }}
        now={listed.now}
        loadMore={(next) => {
          const current = read();
          if (!current) return Promise.resolve({ ok: false });
          const { rows } = practiceList(current, next, role, urls);
          return Promise.resolve({ ok: true, rows, next: null, total: rows.length });
        }}
        find={(code) => {
          const current = read();
          return Promise.resolve(current ? { ok: true, found: practiceFind(current, code) } : { ok: false });
        }}
        count={(next) => {
          const current = read();
          return Promise.resolve(current ? practiceList(current, next, role, urls).counts : null);
        }}
      />
      {route.at === 'add' ? (
        can(role, 'products.edit') ? (
          <QuickAdd
            desk={desk}
            choices={choices}
            pricing={canPrice ? { rounding: state.rounding, gst: state.gst } : null}
            uploadsOn
            code={route.params.code?.[0]}
            leave={(to) => nav.go(to, { replace: to === '/admin/products' })}
          />
        ) : (
          <p>This role cannot add products.</p>
        )
      ) : null}
      <SavedToast space="practice" />
    </>
  );
}

function OneProduct({ state, userId, role, route, apply, read, urls, nav }: ScreenProps & { route: { at: 'product'; id: string; piece: string | undefined } }) {
  const desk = useMemo(
    () => practiceDesk({ userId, role, apply, read, urls, openProduct: (id) => nav.go(`/admin/products/${id}`) }),
    [userId, role, apply, read, urls, nav],
  );
  const page = useMemo(() => practicePage(state, route.id, role, urls), [state, route.id, role, urls]);
  const choices = useMemo(() => practiceChoices(state), [state]);

  if (!page) return <Gone />;
  return (
    <ProductPage
      desk={desk}
      product={page.product}
      values={page.values}
      choices={choices}
      suggested={page.suggested}
      openedPiece={route.piece}
      uploadsOn
    />
  );
}
