/**
 * The parts of "why?" that only arrange what the pricing and offer rules give, so that the server
 * (server/admin/why-price.ts) and Practice show the same sums and the same offer line.
 */
import { activeOffer, hasOffer, offerState, type Offer, type SavedPrice } from '@argiva/domain';
import type { PriceInput, PriceResult } from '@argiva/pricing';
import type { WhyPrice } from '../server/admin/why-price';
import { formatRupees } from './rupees';

export function sums(input: PriceInput, result: PriceResult) {
  if (!result.ok) return { lines: [], totalPaise: 0, roundedPaise: 0, gstPaise: null, finalPaise: null, problem: result.detail };
  const silver =
    input.method === 'calculator' && result.silverValuePaise !== null
      ? [
          {
            label: 'Silver',
            detail: `${input.weightCentigrams! / 100} g × ${formatRupees(input.ratePaisePerGram!)} a gram`,
            paise: result.silverValuePaise,
          },
        ]
      : [];
  return {
    lines: [...silver, ...result.lines.map((line) => ({ label: line.name, detail: line.explanation, paise: line.amountPaise }))],
    totalPaise: result.subtotalPaise ?? result.chosenPaise,
    roundedPaise: result.chosenPaise,
    gstPaise: input.gst.enabled ? result.gstPaise : null,
    finalPaise: result.finalPaise,
    problem: null,
  };
}

/**
 * What the shop's offer rule gives for this price today, or else on the first later day an offer
 * starts that does lower it.
 */
export function offerFor(
  price: SavedPrice,
  offers: Record<'product' | 'size' | 'piece', Offer | null>,
  today: string,
): WhyPrice['offer'] {
  const starts = Object.values(offers)
    .filter((offer) => hasOffer(offer) && offerState(offer, today) === 'upcoming')
    .map((offer) => offer!.startsOn!)
    .sort();
  for (const day of [today, ...starts]) {
    const active = activeOffer(price, offers, day);
    if (!active || !('finalPaise' in active)) continue;
    return {
      finalPaise: active.finalPaise,
      percentBasisPoints: active.offer.percentBasisPoints ?? null,
      startsOn: active.offer.startsOn,
      running: day === today,
    };
  }
  return null;
}
