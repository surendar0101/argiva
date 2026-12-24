/** Step 4, as both the real screen and the practice one show it. Nothing here reaches the server. */
import { can, changeMode, mayClearPrice, mayEditDetails } from '@argiva/domain';
import type { ChargeLine, PriceResult } from '@argiva/pricing';
import type { ReactNode } from 'react';
import { describeLine } from '../../../lib/change-view';
import { applyOverrides } from '../../../lib/product-charges';
import { PIECE_STATE_LABELS, sizeName } from '../../../lib/product-labels';
import type { CategoryView } from '../../../server/admin/categories';
import type { OfferView, ProductOffers } from '../../../server/admin/offers';
import type { ProductPieceView, ProductView } from '../../../server/admin/product-reads';
import styles from '../admin.module.css';
import { Unavailable } from '../pricing/unavailable';
import { ChargesForm } from './charges-form';
import { OfferPrice, OfferSection } from './offer-views';
import { PriceForm } from './price-form';
import { priceText, Suggestion, WaitingPrice } from './price-views';
import own from './products.module.css';
import type { FormAction } from './step-form';

export interface PriceActions {
  savePrice: FormAction;
  saveCharges: FormAction;
  savePieceCharges: FormAction;
  /** Left out where offers are not offered (practice, for now). */
  saveOffer?: FormAction | undefined;
}

interface Target {
  type: 'size' | 'piece';
  id: string;
  name: string;
  priceVersion: number;
  price: ProductView['sizes'][number]['price'];
  weightCentigrams: number | null;
  piece: ProductPieceView | null;
  /** A price can be set: not a sold or withdrawn piece, nor anything on an archived product. */
  open: boolean;
}

/** What is priced: sizes, except for a calculator product counted by piece, and each piece. */
export function targetsOf(product: ProductView): { sizes: Target[]; pieces: Target[] } {
  const live = product.state !== 'archived';
  const bySize = !(product.method === 'calculator' && product.tracking === 'piece');
  return {
    sizes: bySize
      ? product.sizes.map((size) => ({ ...size, type: 'size', name: sizeName(size.label), piece: null, open: live }))
      : [],
    pieces:
      product.tracking === 'piece'
        ? product.pieces.map((piece) => ({
            ...piece,
            type: 'piece',
            name: piece.code,
            piece,
            open: live && (piece.state === 'waiting_price' || piece.state === 'available'),
          }))
        : [],
  };
}

function Charges({ lines }: { lines: ChargeLine[] }) {
  if (!lines.length) return <p>No charges.</p>;
  return (
    <ol className={styles.charges}>
      {lines.map((line) => (
        <li key={line.id}>{describeLine(line)}</li>
      ))}
    </ol>
  );
}

export function PriceStep({
  product,
  role,
  silver,
  suggestions,
  stale,
  actions,
  offers,
  sizesLink,
  decideLink,
  problems,
  next,
}: {
  product: ProductView;
  role: string;
  /** The silver category of a calculator product, if it could be read. */
  silver: CategoryView | undefined;
  /** The calculator's suggestion for each size or piece id. */
  suggestions: Record<string, PriceResult>;
  /** The ids of waiting requests that can no longer be approved. */
  stale: ReadonlySet<string>;
  actions: PriceActions;
  /** The offers on the product and its sizes and pieces; left out when they could not be read. */
  offers?: ProductOffers | undefined;
  /** A way back to where sizes and pieces are added. */
  sizesLink: ReactNode;
  /** Where the Owner decides a waiting price; the argument is its words. */
  decideLink: (label: string) => ReactNode;
  /** What could not be read. */
  problems?: ReactNode;
  next: ReactNode;
}) {
  const calculator = product.method === 'calculator';
  const mayPrice = can(role, 'products.price');
  const manager = changeMode(role) === 'request';
  // Charges are changed by those who may set prices; others read them.
  const mayCharge = mayEditDetails(role, product.state) && mayPrice;
  const { sizes, pieces } = targetsOf(product);
  const none: OfferView = { version: 0, offer: null };
  const saveOffer = mayPrice && product.state !== 'archived' ? actions.saveOffer : undefined;
  const decideOffer = can(role, 'pricing.approve');
  // The reads already hold back waiting prices and offers from others; the screen does too.
  const waitingOffers = mayPrice ? (offers?.waiting ?? {}) : {};

  const card = (target: Target) => {
    // New charges would clear a calculator piece's saved price, which is the Owner's to do.
    const chargesKept = target.price !== null && !mayClearPrice(role);
    const waiting = mayPrice ? product.pendingPriceRequests.find((request) => request.targetId === target.id) : undefined;
    const suggestion = suggestions[target.id];
    return (
      <li key={target.id} className={styles.card} aria-labelledby={`target-${target.id}`}>
        <h3 id={`target-${target.id}`}>{target.name}</h3>
        <p className={styles.email}>
          Price in use: <strong>{priceText(target.price)}</strong>
        </p>
        {target.piece && !target.open ? <p>{PIECE_STATE_LABELS[target.piece.state]}.</p> : null}
        {waiting ? (
          <WaitingPrice request={waiting} stale={stale.has(waiting.id)} canDecide={can(role, 'pricing.approve')} decideLink={decideLink} />
        ) : null}
        {suggestion && silver ? (
          <Suggestion result={suggestion} weightCentigrams={target.weightCentigrams} ratePaisePerGram={silver.ratePaisePerGram} />
        ) : null}
        {mayPrice && target.open ? (
          <PriceForm action={actions.savePrice} target={target} calculator={calculator} manager={manager} />
        ) : null}
        {offers ? (
          <>
            <OfferPrice
              normal={target.price}
              today={offers.today}
              offers={{
                product: offers.product.offer,
                size: (target.piece ? offers.sizes[target.piece.sizeId] : offers.sizes[target.id])?.offer ?? null,
                piece: target.piece ? (offers.pieces[target.id]?.offer ?? null) : null,
              }}
            />
            <OfferSection
              type={target.type}
              id={target.id}
              name={target.name}
              view={(target.type === 'piece' ? offers.pieces : offers.sizes)[target.id] ?? none}
              normal={target.price}
              today={offers.today}
              waiting={waitingOffers[target.id]}
              canDecide={decideOffer}
              decideLink={decideLink}
              action={target.open ? saveOffer : undefined}
              manager={manager}
              blocked={target.price ? undefined : 'Set a price before adding an offer.'}
            />
          </>
        ) : null}
        {silver && (!mayCharge || chargesKept) && target.piece?.lineOverrides.length ? (
          <>
            <p>Charges for {target.name}, which has its own:</p>
            <Charges lines={applyOverrides(applyOverrides(silver.lines, product.lineOverrides), target.piece.lineOverrides)} />
          </>
        ) : null}
        {target.piece && target.open && mayCharge && silver && chargesKept ? (
          <p className={styles.hint}>
            This piece has a saved price, so only the Owner can change its charges. Ask the Owner to make this change.
          </p>
        ) : null}
        {target.piece && target.open && mayCharge && silver && !chargesKept ? (
          <details>
            <summary className={own.summary}>Charges for {target.name} only</summary>
            <p className={styles.hint}>Saving a change here removes this piece’s price until a new one is set.</p>
            <ChargesForm
              action={actions.savePieceCharges}
              hidden={{ pieceId: target.id, expectedVersion: target.piece.version }}
              base={applyOverrides(silver.lines, product.lineOverrides)}
              overrides={target.piece.lineOverrides}
              submitLabel={`Save charges for ${target.name}`}
              subject="piece"
            />
          </details>
        ) : null}
      </li>
    );
  };

  return (
    <>
      <p>
        {!mayPrice
          ? 'You can see the prices. The Owner and Managers set them.'
          : manager
            ? 'A price you send goes to the Owner for approval. The price in use stays until then.'
            : 'A price you save is used at once.'}
      </p>
      <p className={styles.hint}>A saved price stays as it is, even if the silver rate or a charge changes later.</p>
      {offers ? (
        <>
          <p className={styles.hint}>
            Shoppers see an offer while it runs, with the normal price struck through. Here you see the price in use and the offer price customers will see.
            {mayPrice ? ` ${manager ? 'An offer you send goes to the Owner for approval.' : 'An offer you save is used at once.'}` : ''}
          </p>
          <h2>Offer for the whole product</h2>
          <p>A percentage off every size and piece that has a price. A size or piece with an offer of its own uses that one instead.</p>
          <OfferSection
            type="product"
            id={product.id}
            name={product.name}
            view={offers.product}
            normal={null}
            today={offers.today}
            waiting={waitingOffers[product.id]}
            canDecide={decideOffer}
            decideLink={decideLink}
            action={saveOffer}
            manager={manager}
            blocked={[...sizes, ...pieces].some((target) => target.price) ? undefined : 'Set a price on a size or piece before adding an offer.'}
            always
          />
        </>
      ) : null}
      {calculator && !silver ? <Unavailable message="The silver category could not be loaded." /> : null}
      {problems}
      {!product.sizes.length ? <p>Choose sizes first, on {sizesLink}.</p> : null}
      {sizes.length ? (
        <>
          <h2>{product.tracking === 'piece' ? 'Price for each size' : 'Prices'}</h2>
          {product.tracking === 'piece' ? (
            <p>New and waiting pieces of a size take its price. A piece that already has a price keeps it.</p>
          ) : null}
          <ul className={styles.people}>{sizes.map(card)}</ul>
        </>
      ) : null}
      {product.tracking === 'piece' && product.sizes.length ? (
        <>
          <h2>Pieces</h2>
          {pieces.length ? <ul className={styles.people}>{pieces.map(card)}</ul> : <p>No pieces yet. Add them on {sizesLink}.</p>}
        </>
      ) : null}
      {calculator && !mayCharge && silver ? (
        <>
          <h2>Charges for this product</h2>
          <p>{mayPrice && product.state === 'archived' ? 'The charges of an archived product cannot be changed.' : 'Only the Owner and Managers change charges.'}</p>
          <Charges lines={applyOverrides(silver.lines, product.lineOverrides)} />
        </>
      ) : null}
      {calculator && mayCharge && silver ? (
        <>
          <h2>Charges for this product</h2>
          <p>The usual charges of “{silver.name}”. Change them here for this product only. Saved prices do not change by themselves.</p>
          <ChargesForm
            action={actions.saveCharges}
            hidden={{ productId: product.id, expectedVersion: product.version }}
            base={silver.lines}
            overrides={product.lineOverrides}
            submitLabel="Save charges"
          />
        </>
      ) : null}
      {next}
    </>
  );
}
