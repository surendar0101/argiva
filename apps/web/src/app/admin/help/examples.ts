/** The Help page's worked examples. Every number comes from the pricing module. */
import { calculatePrice, comparePrices, roundPaise, type CalculatorInput, type PriceInput } from '@argiva/pricing';
import { practiceInput, samplePractice } from '../../../components/admin/playground/practice-store';
import { ROUNDING_STEPS } from '../../../lib/pricing-labels';

function priced(input: PriceInput) {
  const result = calculatePrice(input);
  if (!result.ok) throw new Error(`A Help example has no price: ${result.reason}`);
  return result;
}

/** The made-up samples of the playground, so the two agree. */
export function helpExamples() {
  const data = samplePractice();
  const [ringItem, kadaItem] = data.items;
  const kada = practiceInput(data, kadaItem!) as CalculatorInput;
  const ring = practiceInput(data, ringItem!);
  const dearer: CalculatorInput = { ...kada, ratePaisePerGram: 11000 };
  const typed: CalculatorInput = { ...kada, typedPricePaise: 320000 };
  const withGst: CalculatorInput = { ...kada, gst: { ...kada.gst, enabled: true } };
  const [rise] = comparePrices([{ id: 'rise', before: kada, after: dearer }]);
  const [handSet] = comparePrices([{ id: 'own', before: typed, after: { ...typed, ratePaisePerGram: 11000 } }]);
  const risen = priced(dearer);
  return {
    kada,
    price: priced(kada),
    rise: { ...rise!, inputs: { before: kada, after: dearer } },
    risen,
    rounding: ROUNDING_STEPS.map((stepPaise) => ({
      stepPaise,
      nearest: roundPaise(risen.subtotalPaise!, { stepPaise, mode: 'nearest' }),
      up: roundPaise(risen.subtotalPaise!, { stepPaise, mode: 'up' }),
    })),
    gst: priced(withGst),
    gstRate: withGst.gst.rateBasisPoints,
    handSet: handSet!,
    ring: priced(ring),
  };
}
