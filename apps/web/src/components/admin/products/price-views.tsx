/** How a saved price, a waiting one and the calculator's suggestion are shown. */
import type { SavedPrice } from '@argiva/domain';
import type { PriceResult } from '@argiva/pricing';
import type { ReactNode } from 'react';
import { formatRupees, weightText } from '../../../lib/rupees';
import { formatWhen } from '../../../lib/when';
import type { PendingPriceRequest } from '../../../server/admin/product-reads';
import styles from '../admin.module.css';

export function priceText(price: SavedPrice | null): string {
  if (!price) return 'No price yet';
  const typed = price.handSet ? ', typed by hand' : '';
  return price.input.gst.enabled
    ? `${formatRupees(price.finalPaise)} with GST (${formatRupees(price.beforeGstPaise)} before GST${typed})`
    : `${formatRupees(price.finalPaise)}${typed}`;
}

/** A request waiting for this size or piece. `stale` is true when it can no longer be approved. */
export function WaitingPrice({
  request,
  stale,
  canDecide,
  decideLink,
}: {
  request: PendingPriceRequest;
  stale: boolean;
  canDecide: boolean;
  /** Where it is decided: the real screens link to Today, practice to its own approvals. */
  decideLink: (label: string) => ReactNode;
}) {
  const asked = `asked by ${request.requestedBy.name} on ${formatWhen(request.createdAt)}`;
  const words = !request.price
    ? `A price request, ${asked}, cannot be read, so it is out of date.`
    : stale
      ? `The price of ${formatRupees(request.price.finalPaise)}, ${asked}, is out of date: the price, or what it was worked out from, has changed since. It cannot be approved.`
      : `A price of ${formatRupees(request.price.finalPaise)}, ${asked}, is waiting for the Owner.`;
  return (
    <div className={styles.notice}>
      <p>{words}</p>
      {canDecide ? (
        <p>{decideLink(stale || !request.price ? 'Reject it' : 'Approve or reject it')}</p>
      ) : null}
    </div>
  );
}

/** Every step of the suggested price, in the pricing module's own amounts. */
export function Suggestion({
  result,
  weightCentigrams,
  ratePaisePerGram,
}: {
  result: PriceResult;
  weightCentigrams: number | null;
  ratePaisePerGram: number;
}) {
  if (!result.ok) return <p className={styles.hint}>No suggested price: {result.detail}</p>;
  const steps = [
    `Silver: ${formatRupees(result.silverValuePaise!)}${
      weightCentigrams === null ? '' : ` (${weightText(weightCentigrams)} g × ${formatRupees(ratePaisePerGram)} per gram)`
    }`,
    ...result.lines.map((line) => `${line.name}: ${formatRupees(line.amountPaise)} (${line.explanation})`),
    `Total before rounding: ${formatRupees(result.subtotalPaise!)}`,
    `Suggested price before GST: ${formatRupees(result.suggestedPaise!)}`,
  ];
  // The final amount differs from the chosen price only when GST is added.
  if (result.finalPaise !== result.chosenPaise || result.gstPaise) {
    steps.push(`GST: ${formatRupees(result.gstPaise)}`);
    steps.push(`Customers would pay, after rounding: ${formatRupees(result.finalPaise)}`);
  }
  return (
    <ol className={styles.charges} aria-label="How the suggested price is worked out">
      {steps.map((step, index) => (
        <li key={index}>{step}</li>
      ))}
    </ol>
  );
}
