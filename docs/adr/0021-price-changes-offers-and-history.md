# 0021. Price changes, offers and history

- Status: Accepted
- Date: 2026-12-10
- Deciders: Owner (+ agent)
- Updates: the rounding after GST in [0016](0016-pricing-module-and-approval.md), and settles its open question about it.

## Context

Saved prices never move by themselves ([0018](0018-product-and-stock-model.md)). When a silver rate changes, many prices must follow, safely and only when someone publishes them. The owner also wanted bulk changes, offers and a record of who changed what. The design is in the [stage 3 design](../superpowers/specs/2026-12-10-stage3-price-changes-design.md).

## Options considered

For a rate change:

- **A. List saved prices that are out of date.** Saving a rate changes no price; a review lists the prices that differ from what they would be today. Chosen.
- **B. Hold the new rate as a draft until its prices are published.** Needs a second set of unpublished rates and separate handling for rates, charges, rounding and GST. Rejected.

For an offer on a whole product: one fixed price (does not suit sizes that cost different amounts, rejected) or a percentage off (chosen).

For offer dates: a scheduled job (needs a paid or extra service, and can fail) or working the dates out whenever a price is read (chosen).

## Decision

- **Review.** One screen covers changes to rates, charges, rounding and GST. A calculated price is listed when today's price differs from the saved one, and starts ticked. A typed (hand-set) price is listed only when what it was worked out from changed, and starts unticked, with a choice to keep it or use the calculated price.
- **Publish.** Every price is worked out again on the server. A row whose result differs from what the person saw is skipped and named; the rest go ahead. At most 200 at once. The Owner's apply at once; a Manager's become requests, and the Owner can decide several together.
- **Rounding and GST.** The owner's ₹1, ₹10 or ₹50 rule rounds the price before GST. After GST the total is rounded to the nearest rupee only. Without GST the customer pays exactly the price.
- **Offers.** A percentage off a product, or a price before GST for a size or piece. The most specific running offer wins. An offer that is not below the normal price is ignored; a less specific one is not used in its place. Dates are whole days in India, the last one included.
- **History.** Reads the existing audit log. The Owner sees everything; a Manager sees prices, products and stock only, enforced in the query.

## Consequences

- Between saving a rate and publishing, saved prices are out of date on purpose. Home says how many.
- There is no undo. The history shows the old price, which can be saved again.
- Shoppers see offers from stage 4.
- The database still does not prevent changes to the audit log ([0017](0017-admin-sign-in.md)).
