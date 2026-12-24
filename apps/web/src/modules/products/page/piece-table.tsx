/**
 * The piece table (spec 2.5): adding one-off pieces, and each piece with what may be done to it. Its
 * prices are typed in the Price section.
 */
import { can, mayClearPrice, parseWeights } from '@argiva/domain';
import { useEffect, useRef, useState } from 'react';
import { isRedirect } from '../../../components/admin/products/photos-flow';
import { PieceMoves, PieceWeightForm } from '../../../components/admin/products/piece-forms';
import type { FormAction } from '../../../components/admin/products/step-form';
import { PIECE_STATE_LABELS, sizeName } from '../../../lib/product-labels';
import { readPiecesForm } from '../../../lib/product-form';
import { weightText } from '../../../lib/rupees';
import { weightsProblem } from '../../../lib/weights';
import type { ProductDesk } from '../desk';
import { useSavePage, useSaves } from '../saves/use-field';
import { useDrafts } from './drafts';
import type { PagePiece, PageProduct } from './page-product';
import styles from './page.module.css';
import { priceNow, Waiting } from './price-words';
import { UNREACHED } from './size-table';

const counted = (number: number) => `${number} ${number === 1 ? 'piece' : 'pieces'}`;

/**
 * An ended sign-in would take these actions off the page, and what is typed with it: asked first, the
 * answer is said here instead.
 */
const guarded =
  (desk: ProductDesk, productId: string, action: FormAction, saved?: () => void): FormAction =>
  async (data) => {
    try {
      const refusal = await desk.mayStillSave(productId);
      if (refusal) return { status: 'error', message: refusal.message };
      const answer = await action(data);
      if (answer.status === 'saved') saved?.();
      return answer;
    } catch (error) {
      if (isRedirect(error)) throw error;
      return { status: 'error', message: UNREACHED };
    }
  };

interface Adding {
  sizeId: string;
  weights: string;
  count: string;
}
const NOTHING: Adding = { sizeId: '', weights: '', count: '' };

function AddPieces({ desk, product }: { desk: ProductDesk; product: PageProduct }) {
  const engine = useSaves();
  const page = useSavePage();
  const { drafts, all } = useDrafts();
  const typed = (all.get('add')?.data as Adding | undefined) ?? NOTHING;
  const [said, setSaid] = useState<{ words: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const calculator = product.method === 'calculator';
  const sizeId = typed.sizeId || (product.sizes.length === 1 ? product.sizes[0]!.id : '');

  const change = (patch: Partial<Adding>) => {
    const next = { ...typed, ...patch };
    drafts.set('add', next.weights.trim() || next.count.trim() ? { rows: 1, prices: 0, data: next } : null);
    setSaid(null);
  };

  const parsed = parseWeights(typed.weights);
  const number = parsed.ok ? parsed.centigrams.length || (/^\d+$/.test(typed.count.trim()) ? Number(typed.count) : 0) : 0;
  const readBack = !typed.weights.trim()
    ? ''
    : parsed.ok
      ? `${counted(parsed.centigrams.length)}: ${parsed.centigrams.map((weight) => `${weightText(weight)} g`).join(', ')}`
      : weightsProblem(parsed);
  const why = page.offline ? 'Needs a connection' : null;

  async function add(): Promise<boolean> {
    const now = drafts.all().get('add')?.data as Adding | undefined;
    if (!now) return true;
    if (busy || page.offline) return false;
    setBusy(true);
    try {
      await engine.idle();
      if (engine.page().unsaved) {
        setSaid({ words: 'Some changes are not saved yet. Save them first.', bad: true });
        return false;
      }
      const release = engine.hold();
      try {
        const data = new FormData();
        data.set('productId', product.id);
        data.set('expectedVersion', String(engine.page().actionVersion));
        data.set('sizeId', now.sizeId || sizeId);
        data.set('weights', now.weights);
        data.set('count', now.count);
        const read = readPiecesForm(data);
        if (!read.ok) {
          setSaid({ words: read.message, bad: true });
          return false;
        }
        const answer = await guarded(desk, product.id, desk.addPieces)(data);
        setSaid(answer.status === 'idle' ? null : { words: 'message' in answer ? answer.message : '', bad: answer.status !== 'saved' });
        if (answer.status !== 'saved') return false;
        drafts.set('add', null);
        return true;
      } finally {
        release();
      }
    } finally {
      setBusy(false);
    }
  }
  // As the page is now, on every drawing, for the guard's own Save.
  useEffect(() => {
    drafts.savers.set('add', add);
    return () => void drafts.savers.delete('add');
  });

  return (
    <div className={styles.addPieces} role="group" aria-label="Add pieces">
      <h3>Add pieces</h3>
      {product.sizes.length > 1 ? (
        <label className={styles.field}>
          <span className={styles.label}>Size of these pieces</span>
          <select className={styles.input} value={sizeId} onChange={(event) => change({ sizeId: event.target.value })}>
            <option value="">Choose…</option>
            {product.sizes.map((size) => (
              <option key={size.id} value={size.id}>
                {sizeName(size.label)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className={styles.field}>
        <span className={styles.label}>Weights in grams</span>
        <input
          className={styles.input}
          placeholder="4.2, 4.5, 3.9"
          autoComplete="off"
          spellCheck={false}
          value={typed.weights}
          onChange={(event) => change({ weights: event.target.value })}
        />
      </label>
      <p className={parsed.ok ? styles.hint : styles.problem} aria-live="polite" data-testid="weight-preview">
        {readBack}
      </p>
      {calculator ? null : (
        <label className={styles.field}>
          <span className={styles.label}>Or how many, without weights</span>
          <input
            className={styles.input}
            inputMode="numeric"
            autoComplete="off"
            value={typed.count}
            onChange={(event) => change({ count: event.target.value })}
          />
        </label>
      )}
      <button
        type="button"
        className={styles.primary}
        aria-disabled={!number || why !== null || busy || !page.ready ? true : undefined}
        onClick={() => {
          if (number && !why && !busy && page.ready) void add();
        }}
      >
        {number ? `Add ${counted(number)}` : 'Add pieces'}
      </button>
      {why ? <span className={styles.hint}> {why}</span> : null}
      {busy ? <span className={styles.hint}> Adding…</span> : null}
      <p className={said?.bad ? styles.problem : styles.result} aria-live="polite">
        {said?.words}
      </p>
    </div>
  );
}

function Piece({
  desk,
  product,
  piece,
  editable,
  opened,
}: {
  desk: ProductDesk;
  product: PageProduct;
  piece: PagePiece;
  editable: boolean;
  opened: boolean;
}) {
  const { drafts } = useDrafts();
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (opened) row.current?.scrollIntoView?.({ block: 'center' });
  }, [opened]);
  const archived = product.state === 'archived';
  const stock = !archived && can(desk.role, 'stock.edit');
  const calculator = product.method === 'calculator';
  const size = product.sizes.find((one) => one.id === piece.sizeId);
  const weightLocked = piece.priced && !mayClearPrice(desk.role) && (calculator || !can(desk.role, 'products.price'));
  const key = `weight:${piece.id}`;

  return (
    <li ref={row} className={styles.piece} data-opened={opened || undefined} aria-labelledby={`piece-${piece.id}`}>
      <h3 id={`piece-${piece.id}`} className={styles.mono}>
        {piece.state === 'sold' ? <s>{piece.code}</s> : piece.code}
      </h3>
      {opened ? <p className={styles.opened}>You opened piece {piece.code}.</p> : null}
      <p>
        {[
          sizeName(size?.label ?? null),
          piece.weightCentigrams === null ? 'No weight' : `${weightText(piece.weightCentigrams)} g`,
          PIECE_STATE_LABELS[piece.state],
        ].join(' · ')}
      </p>
      {can(desk.role, 'products.price') ? (
        <p>
          <span className={styles.now}>{priceNow(piece.price)}</span> <Waiting waiting={piece.waiting} />
        </p>
      ) : null}
      {stock ? <PieceMoves action={guarded(desk, product.id, desk.movePiece)} piece={piece} role={desk.role} /> : null}
      {editable && weightLocked ? (
        <p className={styles.hint}>
          {calculator
            ? 'This piece has a saved price, so only the Owner can change its weight.'
            : 'This piece has a saved price. Only the Owner or a Manager can change the weight.'}
        </p>
      ) : editable ? (
        <details>
          <summary className={styles.link}>Change the weight of {piece.code}</summary>
          <div onChange={() => drafts.set(key, { rows: 1, prices: 0, data: null })}>
            <PieceWeightForm
              action={guarded(desk, product.id, desk.saveWeight, () => drafts.set(key, null))}
              piece={piece}
              calculator={calculator}
            />
          </div>
        </details>
      ) : null}
    </li>
  );
}

export function PieceTable({
  desk,
  product,
  editable,
  openedPiece,
}: {
  desk: ProductDesk;
  product: PageProduct;
  editable: boolean;
  openedPiece: string | undefined;
}) {
  const stock = product.state !== 'archived' && can(desk.role, 'stock.edit');
  return (
    <div>
      {!stock ? null : product.sizes.length ? <AddPieces desk={desk} product={product} /> : <p>Save at least one size first.</p>}
      {product.pieces.length ? (
        <ul className={styles.pieces} aria-label="Pieces">
          {product.pieces.map((piece) => (
            <Piece key={piece.id} desk={desk} product={product} piece={piece} editable={editable} opened={piece.id === openedPiece} />
          ))}
        </ul>
      ) : (
        <p>No pieces yet.</p>
      )}
    </div>
  );
}
