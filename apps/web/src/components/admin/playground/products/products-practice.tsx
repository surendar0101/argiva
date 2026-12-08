'use client';

/**
 * The practice area for products. It follows the real screens and rules, keeps everything on this
 * device and sends nothing to the server.
 */
import { can, type AdminRole } from '@argiva/domain';
import { Button } from '@argiva/ui';
import { useEffect, useRef, useState } from 'react';
import styles from '../../admin.module.css';
import { ApprovalList } from '../../pricing/approval-list';
import { approvalView } from '../../pricing/approval-view';
import { LowStockForm } from '../../products/list-forms';
import { ListsPanel } from '../../products/lists-panel';
import { useHydrated } from '../../use-hydrated';
import own from '../playground.module.css';
import { practiceAnswers } from './practice-answers';
import { ProductListView } from './product-list-view';
import { NewProduct, ProductScreen, type Step } from './product-screens';
import { RolePanel } from './role-panel';
import type { TryAs } from './types';
import { usePractice } from './use-practice';
import { ValuesView } from './values-view';
import { practiceChoices, practiceRequests, practiceView } from './views';

type View =
  | { at: 'list' | 'new' | 'lists' | 'values' | 'approvals' }
  | { at: 'product'; id: string; step: Step };

const TITLES = {
  list: 'Practice products',
  new: 'New practice product',
  lists: 'Practice lists',
  values: 'Practice silver and settings',
  approvals: 'Practice approvals',
} as const;

export function ProductsPractice({ userId, role }: { userId: string; role: AdminRole }) {
  // The device is only read once the page is running, so the server's page and the first one match.
  const hydrated = useHydrated();
  return hydrated ? <Board userId={userId} role={role} /> : <p>Getting your practice ready…</p>;
}

function Board({ userId, role }: { userId: string; role: AdminRole }) {
  const { state, warning, apply, reset } = usePractice(userId);
  const [tryAs, setTryAs] = useState<TryAs>(role);
  const [view, setView] = useState<View>({ at: 'list' });
  const [added, setAdded] = useState('');
  const [resets, setResets] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const resetMessage = useRef<HTMLParagraphElement>(null);
  /** Goes up when the person moves to another screen, so its heading is given focus. */
  const [moves, setMoves] = useState(0);
  const where = view.at === 'product' ? `${view.id} ${view.step}` : view.at;

  useEffect(() => {
    if (moves) heading.current?.focus();
  }, [moves]);
  useEffect(() => {
    if (resets) resetMessage.current?.focus();
  }, [resets]);

  const go = (next: View) => {
    setMoves((count) => count + 1);
    setAdded('');
    setView(next);
  };
  const answers = practiceAnswers({
    tryAs,
    apply,
    openProduct: (id, step) => go({ at: 'product', id, step }),
    added: setAdded,
  });
  const product = view.at === 'product' ? practiceView(state, view.id) : null;
  const shown: View = view.at === 'product' && !product ? { at: 'list' } : view;
  const waiting = practiceRequests(state);

  const nav = (at: 'list' | 'lists' | 'values' | 'approvals', label: string) => {
    const current = shown.at === at || (at === 'list' && (shown.at === 'new' || shown.at === 'product'));
    return (
      <Button variant={current ? 'primary' : 'outline'} aria-current={current ? 'true' : undefined} onClick={() => go({ at })}>
        {label}
      </Button>
    );
  };

  return (
    <div className={styles.form}>
      <p>
        Everything about products can be tried here by the same rules as the real screens. It is kept only on this device, and nothing is sent
        to the shop. Photos and publishing come later.
      </p>
      <p>To practise on one of your real products, open its Price step and press Try in playground.</p>
      {warning ? (
        <p className={styles.warning} role="alert">
          {warning}
        </p>
      ) : null}
      <RolePanel role={tryAs} onChange={setTryAs} />
      <div className={own.start}>
        <Button
          variant="outline"
          onClick={() => {
            reset();
            setView({ at: 'list' });
            setAdded('');
            setResets((count) => count + 1);
          }}
        >
          Reset practice products
        </Button>
      </div>
      <p ref={resetMessage} className={resets ? styles.success : styles.quiet} role="status" tabIndex={-1}>
        {resets ? 'Practice products are back to the samples.' : ''}
      </p>
      <nav aria-label="Practice products" className={styles.actions}>
        {nav('list', 'Products')}
        {nav('lists', 'Lists')}
        {nav('values', 'Silver and settings')}
        {nav('approvals', can(tryAs, 'pricing.edit') ? `Approvals (${waiting.length})` : 'Approvals')}
      </nav>

      <h2 ref={heading} tabIndex={-1}>
        {shown.at === 'product' ? product!.name : TITLES[shown.at]}
      </h2>
      {/* Boxes start afresh for another role, another screen or after a reset. */}
      <div key={`${resets} ${tryAs} ${where}`} className={styles.form}>
        {shown.at === 'list' ? (
          <ProductListView
            state={state}
            tryAs={tryAs}
            onNew={() => go({ at: 'new' })}
            onOpen={(id) => go({ at: 'product', id, step: 'details' })}
          />
        ) : null}
        {shown.at === 'new' ? (
          can(tryAs, 'products.edit') ? (
            <NewProduct state={state} answers={answers} />
          ) : (
            <p>This role cannot add products.</p>
          )
        ) : null}
        {shown.at === 'product' ? (
          <ProductScreen
            state={state}
            tryAs={tryAs}
            product={product!}
            step={shown.step}
            answers={answers}
            onStep={(step) => go({ at: 'product', id: shown.id, step })}
            onBack={() => go({ at: 'list' })}
            onApprovals={() => go({ at: 'approvals' })}
          />
        ) : null}
        {shown.at === 'lists' ? (
          can(tryAs, 'lists.manage') ? (
            <>
              <h2>Low stock</h2>
              <LowStockForm action={answers.saveLimit} limit={state.lowStockLimit} />
              <ListsPanel lists={practiceChoices(state)} saveSizeList={answers.saveSizeList} saveTag={answers.saveTag} />
            </>
          ) : (
            <p>Only the Owner and Managers change size lists, occasions, styles and the low-stock limit.</p>
          )
        ) : null}
        {shown.at === 'values' ? <ValuesView state={state} tryAs={tryAs} answers={answers} said={added} /> : null}
        {shown.at === 'approvals' ? (
          can(tryAs, 'pricing.edit') ? (
            <ApprovalList
              requests={waiting.map(approvalView)}
              canDecide={can(tryAs, 'pricing.approve')}
              action={answers.decide}
              withoutNotes
            />
          ) : (
            <p>Waiting prices are decided by the Owner, and seen by Managers. This role does not see them.</p>
          )
        ) : null}
      </div>
    </div>
  );
}
