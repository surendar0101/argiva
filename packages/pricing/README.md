# @argiva/pricing

Works out what an item should cost, explains each part of the answer, and shows what would change if a rate or setting changed.

## Purpose

The owner sets up silver rates, charges, rounding and GST. This package turns those settings into a price. It adds no rule of its own: if a charge was not configured, it is not in the price. If something needed is missing, it says so and gives no price. It never guesses.

It is "pure" code: no database, no screens, no clock and no stored settings. Everything it needs is passed in, nothing passed in is altered, and the same inputs always give the same answer.

## Units

All numbers are whole numbers, so no money is lost to fraction errors.

| What | Unit | Example |
| --- | --- | --- |
| Money | paise (100 paise = ₹1) | ₹3,192 is `319200` |
| Weight | hundredths of a gram | 24.1 g is `2410` |
| Silver rate | paise per gram | ₹100 per gram is `10000` |
| Percentages | basis points (100 = 1%) | 3% is `300` |

"Rounded half up" means that exactly half a paisa goes up: 0.5 paisa becomes 1 paisa.

## Public API

Import everything from `@argiva/pricing`.

| Export | What it does |
| --- | --- |
| `calculatePrice(input)` | Prices one item |
| `comparePrices(items)` | Prices items before and after a change |
| `roundPaise(paise, rule)` | Rounds an amount to a rounding rule. Throws `RangeError` if the amount is not a whole number of zero or more, or the result is too large |
| Types | `PriceInput` (`CalculatorInput` or `PieceRateInput`), `ChargeLine`, `ChargeBasis`, `PercentBase`, `ChargeOverride`, `RoundingRule`, `GstSetting`, `PricedLine`, `PriceResult`, `ComparisonItem`, `ComparisonRow` |

There are two pricing methods:

- `calculator`: the price comes from weight, silver rate and charges. A typed price may replace the suggestion.
- `piece_rate`: the price is typed. Weight, rate and charges play no part.

### Example

```ts
import { calculatePrice, type CalculatorInput } from '@argiva/pricing';

const kada: CalculatorInput = {
  method: 'calculator',
  weightCentigrams: 2410, // 24.1 g
  ratePaisePerGram: 10000, // ₹100 per gram
  lines: [
    { id: 'design', name: 'Design charge', basis: 'fixed', value: 30000, customerVisible: true },
    { id: 'making', name: 'Making charge', basis: 'per_gram', value: 2000, customerVisible: false },
  ],
  rounding: { stepPaise: 100, mode: 'nearest' },
  gst: { enabled: false, rateBasisPoints: 300 },
};

const result = calculatePrice(kada);
if (result.ok) {
  result.finalPaise; // 319200, which is ₹3,192
}
```

### What comes back

A priced result (`ok: true`):

| Field | Meaning |
| --- | --- |
| `lines` | Each charge with `id`, `name`, `amountPaise`, a plain-English `explanation` and `customerVisible`. Silver is not a line |
| `silverValuePaise` | Value of the silver. `null` for piece rate |
| `subtotalPaise` | Silver plus charges, before rounding. `null` for piece rate |
| `suggestedPaise` | Subtotal after rounding. `null` for piece rate |
| `chosenPaise` | The price before GST: the typed price if there is one, otherwise the suggestion |
| `handSet` | `true` when a calculator item's typed price differs from the suggestion |
| `gstPaise` | GST added |
| `roundOffPaise` | Difference made by rounding after GST. Can be negative |
| `finalPaise` | What is charged. Always `chosenPaise + gstPaise + roundOffPaise` |

`customerVisible` is only a label passed through. The package does not hide anything; screens shown to customers must do that.

No price (`ok: false`) has a `reason` and a `detail` sentence:

| `reason` | When |
| --- | --- |
| `missing_weight` | A calculator item has no weight, or a weight of 0. Reported first if the rate is missing too |
| `missing_rate` | A calculator item has no silver rate, or a rate of 0 |
| `missing_price` | A piece rate item has no typed price, or a price of 0 |
| `invalid_input` | A value is negative, not a whole number, unknown or too large; two charges share an id; a change names a charge that does not exist; a typed price of 0 on a calculator item; or the price comes to nothing |

Invalid values are reported before missing ones. A calculator item needs its weight and rate even when a price was typed.

## The rules

The examples use the kada above: 24.1 g at ₹100 per gram, a ₹300 design charge and a ₹20 per gram making charge, rounded to the nearest ₹1.

### 1. Silver value

Weight × rate, rounded half up to a paisa.

- `2410 × 10000 ÷ 100 = 241000` (₹2,410).
- Half a paisa: 0.01 g at 50 paise per gram is 0.5 paisa, which becomes `1`.

### 2. Charge lines

Charges are worked out one at a time, in the order given. Each is rounded half up to a paisa.

| Basis | `value` means | Example | Result |
| --- | --- | --- | --- |
| `fixed` | paise | design charge `30000` | `30000` |
| `per_gram` | paise per gram | `2410 × 2000 ÷ 100` | `48200` |
| `percent` of `silver_value` | basis points | 10% of `241000` | `24100` |
| `percent` of `running_total` | basis points | 10% of silver plus the design charge above it, `271000` | `27100` |

`running_total` is the silver value plus the lines above, so moving such a line changes its amount. A `percent` line must say which of the two it uses.

Half a paisa: on 0.01 g, a charge of 50 paise per gram is 0.5 paisa, which becomes `1`.

### 3. Changes for one item

A product or piece can alter its category's charges with `overrides`, applied in order before any amounts are worked out.

| Change | Effect on the kada's subtotal of `319200` |
| --- | --- |
| `change` the design charge to `40000` | `329200` |
| `remove` the design charge | `289200` |
| `add` a fixed polish charge of `5000` (goes to the end) | `324200` |

`change` alters only the value, not the basis or name.

### 4. Subtotal

Silver value plus all charges: `241000 + 30000 + 48200 = 319200`.

### 5. Rounding

A rule has a step of ₹1 (`100`), ₹10 (`1000`) or ₹50 (`5000`) and a mode:

- `nearest`: to the closest step; exactly half a step goes up.
- `up`: to the next step, unless already on one.

| Amount | Step | `nearest` | `up` |
| --- | --- | --- | --- |
| `319200` | `100` | `319200` | `319200` |
| `319201` | `100` | `319200` | `319300` |
| `319250` | `100` | `319300` | `319300` |
| `319200` | `1000` | `319000` | `320000` |
| `319200` | `5000` | `320000` | `320000` |
| `2000` | `5000` | `5000` | `5000` |

The last row shows that an amount above zero never rounds to zero; it becomes one step.

The subtotal rounded this way is the **suggested price**. For example, with a design charge of `30001` and `up` to ₹1, a subtotal of `319201` suggests `319300`.

### 6. Typed price

A typed price replaces the suggestion. It is used exactly as typed and is not rounded before GST.

- Typed `320000` against a suggestion of `319200`: charged `320000`, marked hand-set.
- Typed `319200`: the same as the suggestion, so not hand-set.

Piece rate items are never marked hand-set.

### 7. GST off

The customer pays exactly the chosen price. No rounding is applied at this step: a typed `50500` stays `50500` even with a ₹50 step.

### 8. GST on

GST is the chosen price × the GST rate, rounded half up to a paisa. Price plus GST is then rounded by the same rounding rule. The GST rate here (3%) is an example; the real one is a setting.

| Chosen | GST | Price plus GST | Rule | Final | Round-off |
| --- | --- | --- | --- | --- | --- |
| `319200` | `9576` | `328776` | ₹1 nearest | `328800` | `24` |
| `50100` | `1503` | `51603` | ₹1 nearest | `51600` | `-3` |
| `50` | `2` (from 1.5) | `52` | ₹1 nearest | `100` | `48` |

### Warning: large rounding steps with GST

With GST on, a ₹10 or ₹50 step can move the final amount a long way.

| Chosen | GST | Price plus GST | Rule | Final | What happened |
| --- | --- | --- | --- | --- | --- |
| `10100` (₹101) | `303` | `10403` | ₹10 nearest | `10000` | Below the price **before** GST |
| `12100` (₹121) | `363` | `12463` | ₹50 nearest | `10000` | Below the price **before** GST by ₹21 |
| `1000` (₹10) | `30` | `1030` | ₹50 nearest | `5000` | Five times the price |

In `nearest` mode the final can be below price plus GST by up to half a step (₹5 or ₹25), and so below the price before GST. `up` mode never goes below price plus GST, but can add almost a whole step. `gstPaise` is always worked out on the chosen price, whatever the final amount is. This is how the rule is currently defined; check it suits the business before choosing a large step.

## Comparing before and after

`comparePrices` takes a list of `{ id, before, after }`, where `before` and `after` are complete price inputs for the same item: `before` as its price is saved now, `after` with the new settings. It returns one row per item, in the same order, including items that did not change. It saves nothing.

Customers see saved prices only, and nothing changes until it is published. **A row left unticked keeps its saved price (`before`)**, whatever the row shows. A row with no new price keeps the last published price.

| Field | Meaning |
| --- | --- |
| `before` | The saved price |
| `after` | Your typed price under the new settings |
| `proposed` | The new price if the row is ticked. Calculator items: the new settings with the typed price removed. Piece rate items: the same as `after` |
| `handSet` | A calculator item's typed price differs from the new suggestion, or cannot be checked because `after` has no price |
| `changed` | Ticking would change the price: the final amount of `proposed` differs from that of `before`, or only one of them has a price |
| `typedPriceAffected` | Hand-set rows only: the final amount of `after` differs from that of `before`, or only one of them has a price. Always `false` for other rows |
| `selectedByDefault` | `changed`, not hand-set, and `proposed` has a price |

A screen lists a row when `changed` or `typedPriceAffected` is `true`.

A hand-set price is shown flagged and unticked, and is replaced only if someone ticks it. The package only reports this: the code that publishes a ticked row must save `proposed` and remove the item's typed price, and must leave unticked rows as they are. A row whose `proposed` has no price has nothing to publish.

### Examples

The rate rises from ₹100 to ₹110 per gram. The new silver value is `265100`, so the new suggestion is `265100 + 30000 + 48200 = 343300`.

| Item | `before` | `after` | `proposed` | `handSet` | `changed` | `typedPriceAffected` | Ticked at first |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Kada, no typed price | `319200` | `343300` | `343300` | no | yes | no | yes |
| Kada, typed `320000` | `320000` | `320000` | `343300` | yes | yes | no | no |
| Kada, rate removed | `319200` | no price | no price | no | yes | no | no |
| Piece rate, ₹500 | `50000` | `50000` | `50000` | no | no | no | no |

GST is switched on at 3%, with the rate unchanged:

| Item | `before` | `after` | `proposed` | `handSet` | `changed` | `typedPriceAffected` | Ticked at first |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Kada, typed `320000` | `320000` | `329600` | `328800` | yes | yes | yes | no |
| Kada, typed `328800` | `328800` | `338700` | `328800` | yes | no | yes | no |
| Piece rate, ₹500 | `50000` | `51500` | `51500` | no | yes | no | yes |

In the first row, leaving it unticked keeps `320000`. Ticking it publishes `328800` and drops the typed price. The second row is listed only because of `typedPriceAffected`: ticking it would not change the amount, though it would drop the typed price.

## How to add a charge basis

For example, a charge per stone.

1. Write the rule down first, with a worked example in paise, and have the owner agree it.
2. Add failing tests in `src/calculate.test.ts`: the amount, half-paisa rounding, the explanation, bad values and a result too large to hold.
3. In `src/types.ts`, add the name to `ChargeBasis` and say what `value` means. If it needs a new fact about the item (such as a stone count), add it to `CalculatorInput`.
4. In `src/calculate.ts`:
   - allow the name in `checkLine`;
   - add a case to `priceLine` returning the amount and a plain-English explanation. Use `BigInt` and `divideHalfUp`; never decimals. The type check fails until this case exists;
   - for a new item fact, check it in `suggestPrice`, pass it through `LineContext`, and decide what happens when it is missing.
5. Update everything outside this package that stores or edits charges (database, forms), so the new basis can be saved and chosen.
6. Add the rule and its example to this README, then run the checks below.

## Tests and checks

From the repository root, with the pnpm version named in the root `package.json`:

```bash
pnpm --filter @argiva/pricing test       # this package's tests
pnpm --filter @argiva/pricing typecheck  # this package's types
pnpm typecheck                           # the whole repository
pnpm lint                                # style and hard-coded value checks
```

The tests need no database or network.

## Files

| File | Contents |
| --- | --- |
| `src/types.ts` | Inputs and results |
| `src/rounding.ts` | Rounding rule |
| `src/calculate.ts` | Price calculation |
| `src/compare.ts` | Before and after comparison |
| `src/*.test.ts` | Tests |

## How it fits in

- The admin in `apps/web` uses this package to check saved charges, in the playground (including `comparePrices` for the practice publish list) and for the Help page examples. It also uses it to suggest and save the prices of products, sizes and pieces ([ADR 0018](../../docs/adr/0018-product-and-stock-model.md)). Publishing real price changes with the comparison is a later stage.
- Why it works this way: [ADR 0016](../../docs/adr/0016-pricing-module-and-approval.md) and the [stage 1 design](../../docs/superpowers/specs/2026-11-27-stage1-pricing-signin-design.md).
- The caller loads rates and settings, passes them in, and saves anything that needs saving. Permissions and approvals are the caller's job.
- The shop does not use this package yet. Its older pricing code in [`@argiva/domain`](../domain/README.md) follows different rules and stays until stage 4.
