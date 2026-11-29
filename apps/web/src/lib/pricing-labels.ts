/** The words shown for stored pricing values. Purity and finish are the shop's labelling values. */
import type { FinishType, PurityGrade, roundingModeEnum } from '@argiva/db';
import type { ChargeBasis, PercentBase, RoundingRule } from '@argiva/pricing';

export const PURITY_LABELS: Record<PurityGrade, string> = {
  '92.5': '92.5% silver',
  '80': '80% silver',
  '60': '60% silver',
  other: 'Other',
};

/** In order. (An object would list "60" and "80" first, because they look like list positions.) */
export const PURITY_OPTIONS: [PurityGrade, string][] = (['92.5', '80', '60', 'other'] as const).map((purity) => [
  purity,
  PURITY_LABELS[purity],
]);

export const FINISH_LABELS: Record<FinishType, string> = {
  plain: 'Plain',
  oxidised: 'Oxidised',
  rose_gold: 'Rose-gold finish',
};

export const BASIS_LABELS: Record<ChargeBasis, string> = {
  fixed: 'Fixed amount in rupees',
  per_gram: 'Rupees per gram',
  percent: 'Percentage',
};

export const PERCENT_OF_LABELS: Record<PercentBase, string> = {
  silver_value: 'The silver value',
  running_total: 'The silver value and the charges above',
};

export const ROUNDING_STEPS: readonly RoundingRule['stepPaise'][] = [100, 1000, 5000];

export const ROUNDING_MODE_LABELS: Record<(typeof roundingModeEnum)[number], string> = {
  nearest: 'To the nearest step (half a step goes up)',
  up: 'Always up to the next step',
};

/** The choices of a list, in order. */
export const options = <K extends string>(labels: Record<K, string>) => Object.entries(labels) as [K, string][];
