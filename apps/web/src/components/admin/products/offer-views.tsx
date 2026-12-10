/** How offers are shown on the price step, as both the real screen and (later) practice show them. */
import { activeOffer, hasOffer, type Offer, type SavedPrice } from '@argiva/domain';
import type { ReactNode } from 'react';
import { offerStatus, offerSummary } from '../../../lib/offer-text';
import { formatRupees } from '../../../lib/rupees';
import { formatWhen } from '../../../lib/when';
import type { OfferView, WaitingOffer } from '../../../server/admin/offers';
import styles from '../admin.module.css';
import { OfferForm } from './offer-form';
import own from './products.module.css';
import { ActionButtons, type FormAction } from './step-form';

type OfferType = 'product' | 'size' | 'piece';

/** What the offer on this item comes to, with GST when it is switched on. */
const offerPriceText = (normal: SavedPrice, price: { finalPaise: number; beforeGstPaise: number }) =>
  normal.input.gst.enabled
    ? `${formatRupees(price.finalPaise)} with GST (${formatRupees(price.beforeGstPaise)} before GST)`
    : formatRupees(price.finalPaise);

/** An offer request waiting for the Owner. */
function WaitingOfferNotice({
  request,
  canDecide,
  decideLink,
}: {
  request: WaitingOffer;
  canDecide: boolean;
  decideLink: (label: string) => ReactNode;
}) {
  const asked = `asked by ${request.requestedBy.name} on ${formatWhen(request.createdAt)}`;
  return (
    <div className={styles.notice}>
      <p>
        {request.offer
          ? `An offer of ${offerSummary(request.offer)}, ${asked}, is waiting for the Owner.`
          : `A request to remove the offer, ${asked}, is waiting for the Owner.`}
      </p>
      {canDecide ? <p>{decideLink('Approve or reject it')}</p> : null}
    </div>
  );
}

/**
 * The offer of one product, size or piece: where it stands, the request waiting for it, and, when
 * the person may change it, a form opened from a small disclosure. `action` is left out to only show.
 */
export function OfferSection({
  type,
  id,
  name,
  view,
  normal,
  today,
  waiting,
  canDecide,
  decideLink,
  action,
  manager,
  blocked,
  always = false,
}: {
  type: OfferType;
  id: string;
  name: string;
  view: OfferView;
  /** The price in use of a size or piece. */
  normal: SavedPrice | null;
  today: string;
  waiting: WaitingOffer | undefined;
  canDecide: boolean;
  decideLink: (label: string) => ReactNode;
  action: FormAction | undefined;
  manager: boolean;
  /** Why no offer can be added now, in words. */
  blocked?: string | undefined;
  /** Say "No offer" when there is none (the whole-product part always does). */
  always?: boolean;
}) {
  const has = hasOffer(view.offer);
  // Taking an offer away is always allowed, so it is always offered. The buttons stay mounted (with
  // none left) so the answer to a removal is still announced once the offer is gone.
  const removeButtons = action ? (
    <ActionButtons
      buttons={
        has
          ? [
              {
                label: `Remove the offer on ${name}`,
                action,
                fields: { targetType: type, targetId: id, expectedVersion: view.version, remove: 'yes' },
              },
            ]
          : []
      }
    />
  ) : null;
  return (
    <>
      {has ? (
        <p>
          Offer: {offerSummary(view.offer)}. {offerStatus(view.offer, normal, today)}.
        </p>
      ) : always ? (
        <p>No offer.</p>
      ) : null}
      {waiting ? <WaitingOfferNotice request={waiting} canDecide={canDecide} decideLink={decideLink} /> : null}
      {action && blocked ? <p className={styles.hint}>{blocked}</p> : null}
      {action && !blocked ? (
        <details>
          <summary className={own.summary}>
            {has ? 'Change the offer' : 'Add an offer'} <span className="argiva-visually-hidden">for {name}</span>
          </summary>
          <OfferForm action={action} target={{ type, id, name, version: view.version }} manager={manager} current={view.offer} />
          {removeButtons}
        </details>
      ) : null}
      {action && blocked ? removeButtons : null}
    </>
  );
}

/** What customers would pay for this size or piece with the offer in effect today, and which offer it is. */
export function OfferPrice({
  normal,
  offers,
  today,
}: {
  normal: SavedPrice | null;
  offers: { product: Offer | null; size: Offer | null; piece: Offer | null };
  today: string;
}) {
  const active = activeOffer(normal, offers, today);
  if (!active || !normal) return null;
  const source = active.offer === offers.piece ? null : active.offer === offers.size ? 'size offer' : 'whole-product offer';
  const from = source ? ` (from the ${source})` : '';
  if ('ignored' in active) {
    // An offer of the item's own is already reported as ignored above.
    return source ? <p className={styles.hint}>The {source} is ignored here: it is not below the normal price.</p> : null;
  }
  return (
    <p>
      Customers will see: <strong>{offerPriceText(normal, active)}</strong>, instead of {formatRupees(normal.finalPaise)}
      {from}.
    </p>
  );
}
