/** All money is whole paise, weight is hundredths of a gram and percentages are basis points. */
export type ChargeBasis = 'fixed' | 'per_gram' | 'percent';

export type PercentBase = 'silver_value' | 'running_total';

export interface ChargeLine {
  id: string;
  name: string;
  basis: ChargeBasis;
  /** Paise, paise per gram or basis points, depending on `basis`. */
  value: number;
  /** Required when `basis` is `percent`. */
  percentOf?: PercentBase;
  customerVisible: boolean;
}

export type ChargeOverride =
  | { kind: 'change'; id: string; value: number }
  | { kind: 'remove'; id: string }
  | { kind: 'add'; line: ChargeLine };

export interface RoundingRule {
  stepPaise: 100 | 1000 | 5000;
  mode: 'nearest' | 'up';
}

export interface GstSetting {
  enabled: boolean;
  rateBasisPoints: number;
}

export interface CalculatorInput {
  method: 'calculator';
  weightCentigrams?: number | undefined;
  ratePaisePerGram?: number | undefined;
  lines: ChargeLine[];
  overrides?: ChargeOverride[];
  typedPricePaise?: number | undefined;
  rounding: RoundingRule;
  gst: GstSetting;
}

export interface PieceRateInput {
  method: 'piece_rate';
  typedPricePaise?: number | undefined;
  rounding: RoundingRule;
  gst: GstSetting;
}

export type PriceInput = CalculatorInput | PieceRateInput;

export interface PricedLine {
  id: string;
  name: string;
  amountPaise: number;
  explanation: string;
  customerVisible: boolean;
}

export type PriceResult =
  | {
      ok: true;
      lines: PricedLine[];
      silverValuePaise: number | null;
      suggestedPaise: number | null;
      subtotalPaise: number | null;
      chosenPaise: number;
      handSet: boolean;
      gstPaise: number;
      roundOffPaise: number;
      finalPaise: number;
    }
  | {
      ok: false;
      reason: 'missing_rate' | 'missing_weight' | 'missing_price' | 'invalid_input';
      detail: string;
    };
