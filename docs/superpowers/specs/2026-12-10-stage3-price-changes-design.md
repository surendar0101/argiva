# Stage 3, price changes: design

Date: 2026-12-10. Status: approved by the owner, 10 December 2026. Requirements: [pricing and owner dashboard](2026-11-27-admin-pricing-overview.md).

## Why

Silver rates move, so many prices must change together without mistakes. Today a new rate leaves every saved price alone, and each must be repriced by hand. Nothing customers pay may change until someone publishes it.

## Approaches

| | Trade-off |
| --- | --- |
| **A. Review prices that are out of date (chosen)** | Saving a rate, charge, rounding or GST works as now and changes no price. One screen lists every saved price that differs from what it would be today. One mechanism covers all four kinds of change, and nothing is lost if the review is left half done |
| B. Hold the new rate as a draft until the prices are published | The rate and prices change together, but it needs a second set of unpublished rates, conflicts with prices saved meanwhile, and separate handling for each kind of change |

## Design

### 1. Review prices (`/admin/prices`)

Three steps: change the rate (existing screen) → review → publish. After saving a rate, charge, rounding or GST, the screen links to the review; Home shows how many prices are out of date.

- Each row: product, size or piece, price now, new price, difference. Filters by silver category, shop category and search.
- Covers sizes and pieces that have a price and are for sale; not archived products or sold or withdrawn pieces.
- Calculated prices start ticked. Hand-set prices are flagged and start unticked, with a choice: use the calculated price, or keep the typed price (still applying new GST or rounding).
- A price that can't be worked out is listed with the reason and can't be ticked; the saved price stays.
- Publishing re-reads everything. Rows that changed since the review are skipped and reported; the rest are published. The Owner publishes; a Manager's become approval requests as today.

### 2. Bulk changes (same screen, second tab)

For piece-rate prices: filter, tick, then add or subtract rupees or a percentage, or type new prices in the table. The result goes through the same review and publish. A change that would give zero or less is refused for that row.

### 3. Approvals

The Owner can tick several waiting price requests and approve or reject them together. Each is still checked on its own; out-of-date ones are skipped and reported.

### 4. Offers

- For a size or a piece: an offer price, typed before GST like other prices. For a whole product: a percentage off every size and piece. The most specific offer wins.
- Optional start and end dates, whole days in India time. They are worked out when the price is read, so no scheduled job is needed. No end date means until removed.
- An offer must be below the normal price. If the normal price later falls to or below it, the offer is ignored and flagged in the admin.
- The Owner's offers apply at once; a Manager's wait for approval. Shoppers see offers from stage 4, with the old price struck through; until then the admin shows them.

### 5. History (`/admin/history`)

A read-only list from the existing audit log in plain English: who, what, when, old and new. Filters: kind, person, date. The Owner sees everything; a Manager sees prices, products and stock; a Catalog Editor none.

### 6. GST rounding

The ₹1, ₹10 or ₹50 rule rounds the price **before** GST. After GST, the amount is rounded to the nearest rupee only. This replaces "the final amount follows the rounding rule", which could give a final price below the price before tax. GST stays off.

### Also

- Practice: the review, bulk changes, approvals and offers are in the playground; Help and the guide are updated.
- Works on phones; plain English; keyboard and screen-reader tested.
- No new service, account or cost.

## Not included

Anything shoppers see (stage 4), coupons, a scheduled price change, and undo (history shows the old price, which can be saved again).

## Left to the builder

Table layout, paging, how offers are stored, file names.
