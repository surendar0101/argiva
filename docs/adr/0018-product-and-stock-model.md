# 0018. Products, stock and saved prices

- Status: Accepted
- Date: 2026-12-08
- Deciders: Owner (+ agent)
- Supersedes: in [0006](0006-catalog-variant-model.md), silver purity and finish on the **variant**, and weight and price on a variant. The rest of 0006 still stands.

## Context

The owner needs to enter the real catalogue with correct prices and stock before the shop switches to it (stage 4). Some things are tracked one by one, each with its own weight; others are alike and only counted. The full design is the [stage 2 design](../superpowers/specs/2026-12-08-stage2-products-stock-design.md). This record covers part 2a, which is built. Photos and publishing (part 2b) are in [ADR 0019](0019-photo-storage-and-publishing.md).

## Options considered

- Change the existing `products` and `product_variants` tables. One set of tables, but a row per variant does not fit single pieces, and the shop would change twice.
- New tables beside the old ones. Two sets until stage 4, and the shop is untouched. Chosen by the owner.

For a silver type and finish that differ between versions of a design:

- Keep them on the variant (0006). One product, but every price and label depends on which variant.
- One silver type and finish per product, with **Copy product** for another version. Chosen by the owner.

## Decision

### Shape

- A product has **one silver type and finish**. A calculator product takes them from its silver category; a piece-rate product stores its own, so it never needs a rate.
- A product is tracked **by piece** (each piece has a code, size, often a weight, a state and a price) or **by count** (each size has a quantity and a price).
- Its price method is **piece rate** (typed) or **calculator** ([ADR 0016](0016-pricing-module-and-approval.md)).
- Tracking and method can change only on a draft with no pieces, stock or prices. Nothing is deleted: products are archived, pieces are withdrawn, used list values are retired. Piece codes are never reused.
- The rules are pure functions in [`@argiva/domain`](../../packages/domain/README.md), used by the server and by the practice area.

### Saved prices

- A saved price holds the price before GST, the final amount, whether it was typed over a suggestion, and the inputs it was worked out from.
- A later change to a silver rate, a charge, rounding or GST changes **no saved price**.
- The Owner's price applies at once. A Manager's is a request the Owner approves; approval is refused if the price, or what it was worked out from, has changed. Restocking and selling do not cancel a waiting price (sizes and pieces have a separate price version).
- Changing the weight of a calculator piece or size clears its price and any price waiting for it, because the price was worked out from that weight. So does changing one piece's charges.
- **Only the Owner clears or removes a saved price** (owner decision, 8 December 2026): that change, or removing a priced size, is refused to a Manager and a Catalog Editor, who are told to ask the Owner. It is refused, not turned into a request. A price only waiting for approval is not a saved price, so it does not close an item. Where nothing is saved, each role does what it otherwise may.
- **A Catalog Editor never changes or removes a saved price**, directly or indirectly, and cannot change charges. They cannot change the weight of a piece or size that has a saved price (calculator or piece rate), and cannot remove a priced size. A Manager may reweigh a priced **piece-rate** piece, because its price stays.

### Pieces and size prices

- A piece-rate product tracked by piece may price a size. A new piece of that size **copies** the price and is available at once.
- Saving or approving a size price also gives it to that size's pieces that are waiting and have no price. Pieces that already have a price keep it.
- A piece put back from sold or withdrawn keeps its own price; with none, it takes its size's, if there is one.
- A calculator piece waits until it is priced itself.

### Stock

- Adding pieces, changing a quantity and marking a piece sold or withdrawn apply at once for all three roles. Only the Owner and Managers put a piece back.
- Low stock: by count, any size at or below the limit; by piece, the available pieces at or below it, once the product has had a piece. The limit is 1 unless changed, overall or per product.

## Consequences and accepted trade-offs

- A Manager cannot correct the weight or charges of a priced calculator item, or drop a priced size, without the Owner. This includes resetting a priced piece's own charge before a silver category or product charge can change, or before a new price can be worked out for it.
- On a priced draft, a Catalog Editor can still change the silver category (only if no charge changes would be lost) or the "per pair" setting. Saved amounts do not change.
- A silver category that has been deactivated still prices the products that already use it. It cannot be newly chosen, and a product using one (or a deactivated shop category) cannot be copied.
- A silver category or product charge change that would take away a charge which a piece for sale or waiting for a price changes itself is refused, so that piece can still be priced. A charge removed from the silver category itself is not blocked: pricing then says which charges to save again.
- A draft with no stock, or only pieces waiting for a price, can appear under low stock.
- A price request that can no longer be approved stays listed until the Owner rejects it.
- A calculator price is not capped at the largest amount allowed for a typed price; checkout must check.
- "Try in playground" copies a real product, with its real prices and charges, into that browser. It is removed, with all other practice, at sign-out or when the sign-in page is next reached on that device ([0016](0016-pricing-module-and-approval.md)).
- Photos and publishing are part 2b; shoppers see nothing until stage 4. The permission rules for published products are already enforced and tested with test data.
- Two sets of product tables exist until stage 4. Migration `0004` only adds tables.
- The older app cannot list price requests ([runbook](../runbook.md#rolling-back-after-prices-have-been-requested)).
