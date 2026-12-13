# @argiva/domain

Pure business logic package for ARGIVA e-commerce operations. Has zero database dependencies and executes in any JavaScript/TypeScript runtime. Its one dependency is [`@argiva/pricing`](../pricing/README.md), itself pure.

## Modules

Sections 5 and 6 and the catalogue permissions are recorded in [ADR 0018](../../docs/adr/0018-product-and-stock-model.md).

### 1. Composition Labelling (`composition.ts`)
Implements strict silver jewellery naming rules from Brand Content §5:
- **92.5%:** Described as "925 sterling silver" only when purity is verified. Unverified silver is labelled "92.5% silver (unverified)".
- **80% and 60%:** States verified silver content and notes remainder is other metals; never labelled as 925 sterling silver.
- **Finishes:** Correctly qualifies finishes (e.g. "with rose-gold finish") without implying solid gold.
- **Purity Badges:** Issues hallmark badges (`925`, `800`, `600`) only with verified certification.

### 2. Pricing Engine (`pricing.ts`)
The shop's older pricing code. The admin does not use it: new pricing lives in [`@argiva/pricing`](../pricing/README.md) ([ADR 0016](../../docs/adr/0016-pricing-module-and-approval.md)), and the shop no longer uses this module either. It is removed, with the old product tables, before the shop opens. What a shopper sees (options, price, whether it can be added) is in `shop.ts`; its `quickAdd` says what a tile's "+" does: nothing, add the one choice, or ask which size. The product page adds these rules, each pure and tested ([ADR 0024](../../docs/adr/0024-product-page.md)): `onlyOneLikeThis(options)` (exactly one option can be added, and it is a single piece), `startingChoice(options)` (the option chosen before the shopper picks: the one choice `quickAdd` finds, else none), `buyBarState(options, chosen)` (the bar's `label` and `action`: Add to bag, Choose a size, Price unavailable or Sold out), `priceToShow(options, chosen)` (the chosen option's price, else the "from" price while something can be added, else none), `priceForDisplay(options, chosen)` (as `priceToShow`, but when nothing can be added it still gives the lowest known price, never "from") and `isPieceOption(option)` (whether an option is one individual piece rather than a size).

Implements flexible pricing rules (ADR 0007 & Brand Content §10):
- **Fixed Pricing:** Validates positive integer paise prices.
- **Silver-Rate-Based Pricing:** Computes spot metal cost from gram weight, current approved benchmark rate, and purity multiplier (0.925, 0.80, 0.60), combined with making charges in integer paise.
- **Order Pricing Snapshots:** Freezes full pricing inputs (mode, weight, purity, rate, charges, formula version, calculated price) onto order lines at purchase time. Ensures later spot rate revisions never alter historical order amounts.
- **Snapshot Recalculation:** Verifies invoice reproduction against original purchase inputs.

### 3. Inventory Reservations (`reservation.ts`)
Manages stock holds:
- **Reservation Creation:** Allocates stock with TTL (default 15 minutes).
- **Active Status Check:** Evaluates whether a hold is within its TTL.
- **Available Stock:** Computes available inventory by subtracting only active holds from total stock, releasing expired holds back to availability.

### 4. Admin Permissions (`permissions.ts`)
Role-to-action matrix guarding every admin action:
- **Roles:** `owner`, `manager`, `catalog_editor`.
- **Actions and who has them:**

| Action | Owner | Manager | Catalog Editor |
| --- | --- | --- | --- |
| `pricing.view` | Yes | Yes | Yes |
| `pricing.edit` | Yes | Yes | No |
| `pricing.approve` | Yes | No | No |
| `settings.edit` | Yes | No | No |
| `staff.manage` | Yes | No | No |
| `audit.view` | Yes | Yes | No |
| `products.view` | Yes | Yes | Yes |
| `products.edit` (narrowed by `mayEditDetails`) | Yes | Yes | Yes |
| `stock.edit` | Yes | Yes | Yes |
| `products.price` (a Manager's price is a request) | Yes | Yes | No |
| `products.manage` (publish, unpublish, archive) | Yes | Yes | No |
| `lists.manage` | Yes | Yes | No |

- **Access check:** `can(role, action)` allows only what the matrix grants. Unknown roles (including prototype names such as `toString` or `__proto__`), unknown actions and empty strings are refused.
- **Change mode:** `changeMode(role)` returns `apply` for owner, `request` for manager, and `none` for every other role.
- **Where it is enforced:** this module only answers questions. `apps/web` enforces them on the server, in its access guard and again in each admin service ([ADR 0017](../../docs/adr/0017-admin-sign-in.md)).

### 5. Product, Stock and Price Rules (`products.ts`)
Pure rules for the stage 2 catalogue ([design](../../docs/superpowers/specs/2026-12-08-stage2-products-stock-design.md)), written so the admin server and the practice area can both use them. Types: `Tracking` (`piece`, `count`), `PricingMethod` (`piece_rate`, `calculator`), `ProductState` (`draft`, `published`, `archived`), `PieceState` (`waiting_price`, `available`, `sold`, `withdrawn`) and `SavedPrice` (price before GST, final amount, hand-set mark and the inputs).

- **`savedPriceFrom(input)`:** the `SavedPrice` to store, worked out by `calculatePrice`; otherwise `reason` carries its plain-words detail. A calculator price typed over the suggestion is `handSet`. A piece-rate price has no suggestion, so it is not marked.
- **`priceBasisKey(input)`:** a text key of everything a price is worked out from, except the typed price. Property order and an empty list of charge changes do not affect it. Used to refuse approving a request after its basis changed.
- **`newPiece(method, sizePrice)`:** a piece-rate piece with an approved size price is `available` at that price. Any other new piece is `waiting_price` with no price.
- **`stateAfterPricing(state)`:** `waiting_price` becomes `available`; other states stay.
- **`mayMovePiece(role, from, to)`:** moves by hand. Anything not listed is refused.

| Move | Who |
| --- | --- |
| `available` to `sold` | Owner, Manager, Catalog Editor |
| `available` or `waiting_price` to `withdrawn` | Owner, Manager, Catalog Editor |
| `sold` or `withdrawn` to `available` or `waiting_price` | Owner, Manager |

  Only pricing takes a piece from `waiting_price` to `available`. When putting a piece back, the caller picks `available` or `waiting_price` by whether the piece has a price.
- **`mayClearPrice(role)`:** whether the role may make a change that clears or removes a saved price (a calculator piece's weight or charges, a calculator size's weight, removing a priced size). The Owner only.
- **`mayEditDetails(role, state)`:** drafts: all three roles; published: Owner and Manager; archived: nobody.
- **`structureLocked(state, pieceCount, sizesInUse)`:** the way of tracking and of pricing can change only on a draft with no pieces, whose sizes hold no stock and no price.
- **`parseWeights(text)`:** weights in grams to hundredths of a gram. Entries are separated by new lines, semicolons or a comma followed by a space; `24,6` is refused, never read as two weights. Blank entries are ignored. Each must be above zero with at most 2 decimals, and there may be at most 100. On failure, `entry` is the first one refused; for too many, it is the 101st and `tooMany` is set. A weight over `MAX_WEIGHT_CENTIGRAMS` (100000 g) is refused with `tooHeavy` set.
- **`nextPieceCode(productCode, from, taken)`:** the first free `CODE-n` at or after `from`, and the next number to try. Storing `next` keeps codes from being reused.
- **`isLowStock(available, limit)`:** low when `available` is at or below `limit`.
- **`hasLowStock({ state, tracking, limit, quantities, pieceStates })`:** whether a product shows as low. By count, any size is low; by piece, the available pieces are low and it has had at least one piece. Never for an archived product.

### 6. What Changes Do (`product-changes.ts`)
The rules for saving sizes, pieces, prices and details, which the admin services and the practice area both call:
- **Prices:** `priceInputFrom` (what a price is worked out from), `workOutPrice`, `isSamePrice`, `requestDiffers` (a waiting request is out of date), `priceProblem` (archived, or a size that is priced piece by piece), `givesSizePriceToPieces` and `waitsForSizePrice`.
- **Pieces:** `isPutBack`, `movedTo` (put back as available only with a price) and `stateAfterPieceChange`.
- **Sizes and lists:** `takesSizeWeights`, `invalidTicks`, `holdsStock`, `pricedSizeTouched`, `isSizeInUse`, `planSizeValues` (used values are retired, not deleted) and `isWaitingForPrice`.
- **Details:** `settleSilver` (keeps only what the way of pricing uses), `losesCharges`, `codeInitials`, `freeProductCode` and `copyName`.

### 7. Publishing (`publishing.ts`)
- **`missingForPublishing(product)`:** what is still needed, in order: `name`, `code`, `category`, `photo` (the product's own; a piece's does not count), `silver` (calculator: a silver category; piece rate: purity and finish), `description`, `care` and `priced_stock` (by count: a size with a saved price, quantity may be 0; by piece: an available piece).
- **`lostForPublishing(before, after)`:** what a change would take from a published product, which is refused until it is unpublished. A lost price or stock is not counted.

## Scripts

```bash
# Typecheck
pnpm --filter @argiva/domain typecheck

# Run unit tests
pnpm --filter @argiva/domain test
```

### Price changes and offers (`price-changes.ts`, `offers.ts`)
Shared by the admin server and the practice area ([ADR 0021](../../docs/adr/0021-price-changes-offers-and-history.md)).

- **`reviewPrice(saved, inputNow)`:** whether a saved price is out of date, what it would be today, and whether it starts ticked.
- **`adjustPrice(beforeGstPaise, adjustment, rounding)`:** a price changed by an amount or a percentage, or null when the result is not a usable price.
- **`indiaDate(now)`, `offerState(offer, today)`, `bestOffer(offers, today)`, `offerPrice(saved, offer)`:** which offer runs on a day in India, and what customers would pay.
