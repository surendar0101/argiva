# Stage 2a handover (8 December 2026)

Products, stock, prices and approval, with the practice area. Nothing is committed since `8eedea8` (branch `stage-2a-products`). Stage log: [stage-2-products-stock.md](stage-2-products-stock.md). Plan: [2a plan](../docs/superpowers/plans/2026-12-08-stage2a-products-stock-prices.md). Operations: [runbook](../docs/runbook.md).

## Before merging

- Confirm the Neon database runs **Postgres 15 or later** (migration 0004 needs it).
- No other owner setup. Migration 0004 only adds tables.
- Once price requests exist, rolling back to the stage 1 app breaks its waiting-requests list: see the rollback note in the runbook (its recovery SQL was checked against a scratch database, not a cloud one).

## Verification

- Final code, controlling session: type check, lint, unit tests (web 1044, domain 167, pricing 83, config 80, database 69, screens 47), script tests 102, integration 654.
- Final code, last fix agent: build and browser tests 161 of 161.
- Clean copy before the last fixes: install, build, all tests, and a Docker image migrate, seed and smoke check on an empty database.
- Not proven: a real deploy; the screens judged by a person (layout was checked by automated tests only).

## For the owner to decide

1. May a Manager clear a saved price at once (by changing a weight or removing a priced size or piece) when their new price needs approval? Today: yes.
2. Clear practice copies of real products and categories at sign-out? Recommended: yes.

## How it behaves where the plan did not say

- Catalog Editors never change or remove a saved price, and cannot change charges. On a priced draft they can still change the silver type or "per pair"; check these before publishing.
- Changing the weight of a calculator item clears its price.
- A deactivated silver category still prices products already using it; a product using one cannot be copied.
- A draft with no stock can show under low stock as well as under drafts.

## Not done in 2a

Photos, publishing and their guide steps (2b). Shop changes (stage 4). The code map (.ua/) waits for your commit.

## Deferred minor items

Listed in the build ledger (`.superpowers/sdd/2026-12-08-stage2a-products-stock-prices/progress.md`, local only). The ones worth doing early: the price step is slow with very many pieces; some focus and screen-reader announcements; no screen to manage shop categories.

## Every ruling made on the owner's behalf

In the order made, each with its cost if wrong.

- Ruling R1: moves allowed: available->sold and available|waiting_price->withdrawn for all three roles; sold|withdrawn->available or waiting_price (by whether it has a price) owner and manager only; nothing else; waiting_price->available only by pricing — spec names only sold/undo — cost if wrong: small table change.
- Ruling R2: Task 3 returns pending price requests as an empty list; Task 5 fills it — cost if wrong: none.
- Ruling R3: Task 3 implements all filters; Task 4 tests waiting_price and low_stock once data can be made — cost if wrong: none.
- Ruling R4: playground may `import type` ProductView; no runtime server import — cost if wrong: move the type.
- Ruling R5: the overall low-stock limit lives on the Lists page, not Settings — Managers may change it — cost if wrong: move one control.
- Ruling R6: Task 9 adds the "Try in playground" button, not Task 6 — cost if wrong: none.
- Ruling: archived products are not editable by anyone (restore first) — deny by default — cost if wrong: one rule.
- Ruling: piece-rate typed prices keep handSet false (stage 1 meaning: typed over a calculated price) — cost if wrong: flag wording.
- Carry T4: refuse weights above 100000 g (1e7 centigrams) with a plain message — Ruling: limit chosen to fit a 32-bit column — cost if wrong: raise it.
- Ruling: stock and pieces of an archived product cannot change (restore first) — T4 — cost if wrong: one check.
- Ruling: sizeLists.version and ShownFields {weight, perPair, breakdownLineIds} accepted — needed by Task 3 / spec — cost if wrong: small schema change.
- Ruling: add `priceVersion` (default 1) to sizes and pieces. `version` guards stock and details; `priceVersion` goes up only when the saved price changes. savePrice's expectedVersion and a price request's baseVersion are priceVersion — one column would let restocking or selling cancel a waiting price, against Review Focus 4 — cost if wrong: one column unused.
- Ruling: take minor 1 now (composite foreign key pieces(size_id, product_id) -> sizes(id, product_id)) while 0004 is unreleased — cost if wrong: none.
- Ruling (to fix): changing tracking or method is refused while any size has stock or a price (as for sizeListId), not only when pieces exist — otherwise a price worked out one way or a meaningless quantity survives — cost if wrong: owner clears values before switching.
- Ruling (to fix): low stock applies to non-archived products that have stock to run low: by count a product with sizes; by piece one that has had at least one piece — brand new products are not "low" — cost if wrong: filter tweak.
- Ruling: occasions and styles have no version; last save wins (two fields, rare) — cost if wrong: add a column.
- Ruling: split products.ts into product-draft.ts, product-reads.ts, products.ts (pure move) although the plan lists one file — Tasks 4-5 build on it — cost if wrong: file layout only.
- Ruling: editors may copy an archived product into a new draft — it restores nothing, copies no prices or stock — cost if wrong: one check.
- Task 3 fix round 1: implementer done. Ruling: structureLocked gains sizesInUse; hasLowStock added to domain (plan updated). Carry T5: a pending price request on a size must be superseded (audited) or made stale when tracking or method changes, and when a product is archived. Note: one auth integration test timed out once, passed on rerun (cause unconfirmed).
- Ruling (to fix): changing the weight of a size on a calculator product clears that size's price, bumps priceVersion and supersedes its pending request, as for pieces — the saved price was worked out from the old weight — cost if wrong: owner re-enters a price. TELL OWNER at handover.
- Ruling (to fix): removing a priced size records the removed price in the audit row — cost if wrong: none.
- Ruling: parseWeights returns tooMany; pieces.ts and product-writes.ts splits accepted — cost if wrong: file layout.
- Ruling: overall low-stock limit has no version, last save wins (one number) — cost if wrong: add a column.
- Ruling: minors 1-4 of the Task 5 review are added to Task 6 — cheap, and 1 protects "every saved price is one the Owner approved" — cost if wrong: slightly larger Task 6.
- Ruling (to fix): only owner and manager may change charge lines (product or piece); editors see them read-only — charges decide the price and editors may not set prices — cost if wrong: relax one check. TELL OWNER.
- Ruling: a Catalog Editor can never change or remove a saved price, directly or indirectly: no charge-line changes at all; may change a piece or size weight only where there is no saved price; may not remove a priced size — spec says editors do not set prices — cost if wrong: relax one rule. TELL OWNER.
- Ruling: on a priced DRAFT an editor may still change silver category or "per pair", and their draft edits may make a waiting request out of date — saved amounts unchanged, editing drafts is their job, and Owner/Manager publish — cost if wrong: lock those fields once priced. TELL OWNER (silver type can change under an existing price on a draft).
- Ruling: a draft with 0 stock or only waiting pieces may appear under low stock as well as drafts/waiting — follows the spec rule — cost if wrong: filter drafts out. OWNER note.
- Ruling: add minors 1 (say in practice how to copy a real product) and 3 (editor sees plain "Approvals") to Task 10 — tiny, user-facing — cost if wrong: none.
- Ruling: final whole-change review runs on opus (not the largest model), as in stage 1 — the owner has already hit a usage limit — cost if wrong: a less capable last pass.
- Ruling: one fix wave for final minors 1-5 and the archived-product charge sentence, before handover — minor 1 blocks pricing during real data entry — cost if wrong: one extra cycle of usage.
- Ruling: for minor 1, refuse a silver category or method change for every role while any piece has its own charges (owner clears them first) rather than clearing silently; same for removing a product charge a piece's charges refer to; map a missing-charge pricing failure to plain words — cost if wrong: an extra step for the owner.
- Ruling: for minor 2, copy refuses nothing but clears nothing: a copy of a product whose silver or shop category is deactivated is refused with the reason — cost if wrong: reactivate to copy.
