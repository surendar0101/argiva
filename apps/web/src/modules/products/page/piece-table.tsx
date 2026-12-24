/**
 * The piece table (spec 2.5): adding one-off pieces, and each piece with what may be done to it. Its
 * prices are typed in the Price section.
 */
import { useProductRouter } from '../nav';
import { can, mayClearPrice, parseWeights } from '@argiva/domain';
import { useEffect, useRef, useState } from 'react';
import { isRedirect } from '../../../components/admin/products/photos-flow';
import { PieceMoves, PieceWeightForm } from '../../../components/admin/products/piece-forms';
import type { FormAction } from '../../../components/admin/products/step-form';
import { PIECE_STATE_LABELS, sizeName } from '../../../lib/product-labels';
import { readPiecesForm } from '../../../lib/product-form';
import { parseWeight, weightText } from '../../../lib/rupees';
import { weightsProblem } from '../../../lib/weights';
import type { ProductDesk } from '../desk';
import { useSavePage, useSaves } from '../saves/use-field';
import { useDrafts } from './drafts';
import type { PagePiece, PageProduct } from './page-product';
import { PiecePhotos } from './photos';
import styles from './page.module.css';
import { priceNow, Waiting } from './price-words';
import { UNREACHED } from './size-table';

/** A piece's weight as typed, and the version of the piece it was typed over. */
export interface TypedWeight {
  weight: string;
  version: number;
}

/** Only the Owner changes the weight of a priced piece a price was worked out from. */
export const weightLocked = (desk: ProductDesk, product: PageProduct, piece: PagePiece) =>
  piece.priced && !mayClearPrice(desk.role) && (product.method === 'calculator' || !can(desk.role, 'products.price'));

const counted = (number: number) => `${number} ${number === 1 ? 'piece' : 'pieces'}`;

/**
 * An ended sign-in would take these actions off the page, and what is typed with it: asked first, the
 * answer is said here instead. A page that is out of date is read again, so that the next try is not.
 */
const guarded =
  (desk: ProductDesk, productId: string, action: FormAction, then: { saved?: () => void; stale: () => void }): FormAction =>
  async (data) => {
    try {
      const refusal = await desk.mayStillSave(productId);
      if (refusal) return { status: 'error', message: refusal.message };
      const answer = await action(data);
      if (answer.status === 'saved') then.saved?.();
      if (answer.status === 'error' && answer.reload) then.stale();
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
  const router = useProductRouter();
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
        const answer = await guarded(desk, product.id, desk.addPieces, { stale: () => router.refresh() })(data);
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
  uploadsOn,
}: {
  uploadsOn: boolean;
  desk: ProductDesk;
  product: PageProduct;
  piece: PagePiece;
  editable: boolean;
  opened: boolean;
}) {
  const engine = useSaves();
  const router = useProductRouter();
  const { drafts, all } = useDrafts();
  const [problem, setProblem] = useState('');
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (opened) row.current?.scrollIntoView?.({ block: 'center' });
  }, [opened]);
  const archived = product.state === 'archived';
  const stock = !archived && can(desk.role, 'stock.edit');
  const calculator = product.method === 'calculator';
  const size = product.sizes.find((one) => one.id === piece.sizeId);
  const locked = weightLocked(desk, product, piece);
  const key = `weight:${piece.id}`;
  const typed = all.get(key)?.data as TypedWeight | undefined;
  const then = { stale: () => router.refresh() };
  const saveWeight = guarded(desk, product.id, desk.saveWeight, { ...then, saved: () => drafts.set(key, null) });

  /** Typed, unless it is the saved weight again. */
  function type(weight: string) {
    const parsed = weight.trim() ? parseWeight(weight.trim()) : null;
    const same = parsed ? parsed.ok && parsed.centigrams === piece.weightCentigrams : piece.weightCentigrams === null;
    drafts.set(key, same ? null : { rows: 1, prices: 0, data: { weight, version: piece.version } });
    setProblem('');
  }
  /** For the leaving sheet's own Save. */
  async function save(): Promise<boolean> {
    const now = drafts.all().get(key)?.data as TypedWeight | undefined;
    if (!now) return true;
    await engine.idle();
    const release = engine.hold();
    try {
      const data = new FormData();
      data.set('pieceId', piece.id);
      data.set('expectedVersion', String(now.version));
      data.set('weight', now.weight);
      const answer = await saveWeight(data);
      setProblem(answer.status === 'error' ? answer.message : '');
      return answer.status === 'saved';
    } finally {
      release();
    }
  }
  useEffect(() => {
    if (!editable || locked) return;
    drafts.savers.set(key, save);
    return () => void drafts.savers.delete(key);
  });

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
      {stock ? <PieceMoves action={guarded(desk, product.id, desk.movePiece, then)} piece={piece} role={desk.role} /> : null}
      {editable && locked ? (
        <p className={styles.hint}>
          {calculator
            ? 'This piece has a saved price, so only the Owner can change its weight.'
            : 'This piece has a saved price. Only the Owner or a Manager can change the weight.'}
        </p>
      ) : editable ? (
        <details>
          <summary className={styles.link}>Change the weight of {piece.code}</summary>
          <div onChange={(event) => type((event.target as HTMLInputElement).value)}>
            <PieceWeightForm action={saveWeight} piece={piece} calculator={calculator} typed={typed?.weight} />
          </div>
          {problem ? <p className={styles.rowProblem}>{problem}</p> : null}
        </details>
      ) : null}
      <PiecePhotos desk={desk} product={product} pieceId={piece.id} code={piece.code} editable={editable} uploadsOn={uploadsOn} />
    </li>
  );
}

export function PieceTable({
  desk,
  product,
  editable,
  openedPiece,
  uploadsOn,
}: {
  uploadsOn: boolean;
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
            <Piece key={piece.id} desk={desk} product={product} piece={piece} editable={editable} opened={piece.id === openedPiece} uploadsOn={uploadsOn} />
          ))}
        </ul>
      ) : (
        <p>No pieces yet.</p>
      )}
    </div>
  );
}
