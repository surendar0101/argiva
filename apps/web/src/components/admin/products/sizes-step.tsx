/** Step 3, as both the real screen and the practice one show it. Nothing here reaches the server. */
import { can, mayClearPrice, mayEditDetails } from '@argiva/domain';
import type { ReactNode } from 'react';
import { PIECE_STATE_LABELS, sizeName, PIECE_STATE_TONES } from '../../../lib/product-labels';
import { weightText } from '../../../lib/rupees';
import type { SizeListView } from '../../../server/admin/lists';
import type { ProductView } from '../../../server/admin/product-reads';
import styles from '../admin.module.css';
import { Unavailable } from '../pricing/unavailable';
import { AddPiecesForm, PieceMoves, PieceWeightForm } from './piece-forms';
import { priceText } from './price-views';
import own from './products.module.css';
import { QuantityForm, SizesForm } from './sizes-form';
import type { FormAction } from './step-form';

export interface SizeActions {
  saveSizes: FormAction;
  setQuantity: FormAction;
  addPieces: FormAction;
  movePiece: FormAction;
  saveWeight: FormAction;
}

function SizeFacts({ product }: { product: ProductView }) {
  if (!product.sizes.length) return <p>No sizes saved yet.</p>;
  return (
    <ul className={styles.facts}>
      {product.sizes.map((size) => (
        <li key={size.id}>
          {sizeName(size.label)}
          {size.weightCentigrams === null ? '' : `, ${weightText(size.weightCentigrams)} g`}
          {product.tracking === 'count' ? `, ${size.quantity} in stock` : ''}
        </li>
      ))}
    </ul>
  );
}

export function SizesStep({
  product,
  role,
  lists,
  actions,
  next,
}: {
  product: ProductView;
  role: string;
  lists: { ok: true; sizeLists: SizeListView[] } | { ok: false; message: string };
  actions: SizeActions;
  /** The way on to the price step. */
  next: ReactNode;
}) {
  const archived = product.state === 'archived';
  const editable = mayEditDetails(role, product.state);
  const stock = !archived && can(role, 'stock.edit');
  // For anyone but the Owner, whatever has a saved price keeps its weight and stays.
  const keepPriced = !mayClearPrice(role);
  // A piece-rate piece keeps its price when reweighed, so those who may set prices may do that.
  const clearsPiecePrice = product.method === 'calculator';
  const weightLocked = keepPriced && (clearsPiecePrice || !can(role, 'products.price'));
  const list = lists.ok ? (lists.sizeLists.find((one) => one.id === product.sizeListId) ?? null) : null;
  const sizeLabel = new Map(product.sizes.map((size) => [size.id, sizeName(size.label)]));

  return (
    <>
      <h2>Sizes</h2>
      {!lists.ok ? (
        <Unavailable message={lists.message} />
      ) : editable ? (
        <>
          <p>{list ? `From the size list “${list.name}”. Tick the sizes you make, then save.` : 'This product comes in one size. Save it to continue.'}</p>
          <SizesForm action={actions.saveSizes} product={product} list={list} keepPriced={keepPriced} />
        </>
      ) : (
        <SizeFacts product={product} />
      )}

      {product.tracking === 'count' ? (
        stock ? (
          <>
            <h2>Stock</h2>
            {product.sizes.length ? (
              product.sizes.map((size) => <QuantityForm key={size.id} action={actions.setQuantity} size={size} />)
            ) : (
              <p>Save at least one size first.</p>
            )}
          </>
        ) : null
      ) : (
        <>
          <h2>Pieces</h2>
          <p>Each piece gets its own code, which is never used again.</p>
          {!stock ? null : product.sizes.length ? (
            <AddPiecesForm action={actions.addPieces} product={product} />
          ) : (
            <p>Save at least one size first.</p>
          )}
          {product.pieces.length === 0 ? (
            <p>No pieces yet.</p>
          ) : (
            <ul className={styles.people}>
              {product.pieces.map((piece) => (
                <li key={piece.id} className={styles.card} aria-labelledby={`piece-${piece.id}`}>
                  <h3 id={`piece-${piece.id}`}>{piece.code}</h3>
                  <ul className={styles.facts}>
                    <li>{sizeLabel.get(piece.sizeId)}</li>
                    <li>{piece.weightCentigrams === null ? 'No weight' : `${weightText(piece.weightCentigrams)} g`}</li>
                    <li data-tone={PIECE_STATE_TONES[piece.state]}>{PIECE_STATE_LABELS[piece.state]}</li>
                    <li>{priceText(piece.price)}</li>
                  </ul>
                  {stock ? <PieceMoves action={actions.movePiece} piece={piece} role={role} /> : null}
                  {editable && weightLocked && piece.price ? (
                    <p className={styles.hint}>
                      {clearsPiecePrice
                        ? 'This piece has a saved price, so only the Owner can change its weight. Ask the Owner to make this change.'
                        : 'This piece has a saved price. Only the Owner or a Manager can change the weight.'}
                    </p>
                  ) : editable ? (
                    <details>
                      <summary className={own.summary}>Change the weight of {piece.code}</summary>
                      <PieceWeightForm action={actions.saveWeight} piece={piece} calculator={product.method === 'calculator'} />
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {next}
    </>
  );
}
