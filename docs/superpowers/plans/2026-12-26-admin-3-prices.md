# Admin Redesign Part 3, Prices: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Owner and a Manager change many prices in one short, checked flow (silver rate, typed prices, offers), can ask why any price is what it is, and see it as the shop will show it.

**Architecture:** New screens in `modules/prices` are written against one typed `PriceDesk`, filled by server actions on the real page and by the practice store in Practice. The price rules stay where they are: a Manager's rate change is priced by giving the existing calculation a proposed rate, and is stored as ordinary change requests tied together by one batch id.

**Tech Stack:** Next.js 16, React 19, Drizzle and Postgres, CSS modules, Vitest, Playwright. No new packages.

**Spec:** [design](../specs/2026-12-23-admin-redesign-design.md) section 4 (Part 3); [Round 4](../../../sdd/redesign/admin/mocks/round-4/spec.md) sections 2.6, 3 to 6, 13, with owner decisions D1 to D5; [Round 6](../../../sdd/redesign/admin/mocks/round-6/spec.md) 3.3 and review items C1, C2, C4; [Round 4 review](../../../sdd/redesign/admin/mocks/round-4/review-round4.md) B1 to B6. Working reference: `sdd/redesign/admin/mocks/round-1-2/src/r4.js`, `r4.css`, `r6.js`.

## Global Constraints

- Branch `admin-3-bulk`. Local commits are allowed; never push, merge or deploy.
- Commands: `npx --loglevel=error pnpm@12.16.1` (written `pnpm`). Database tests: `E2E_POSTGRES_URL=postgres://argiva:argiva_ci_only@127.0.0.1:55441`, never port 5432. Ports 3000 and 3200 to 3207 belong to others: build and serve from a scratchpad copy.
- Read the guide in `node_modules/next/dist/docs/` before using a Next feature (`apps/web/AGENTS.md`).
- Subagents: `sonnet` builds and reviews; `opus` reviews Tasks 1, 2 and 4 (price code) and does the one final review. About 60 steps per task.
- Every page starts with `openAdminPage(action)`; every action with a gate from `open-admin.ts`. Hiding a control never replaces the server check.
- Only `products.price` (Owner, Manager) reaches Prices, select mode and the bulk bar. The Owner's changes apply at once; a Manager's are requests; only the Owner approves. No bulk action clears a price.
- Migrations only add. The pricing and offer formulas in `packages/pricing` and `packages/domain` do not change.
- At most 200 prices or offers per call. The screen sends more in batches by itself: "Publishing 200 of 238…".
- Every publish, send, offer and batch decision carries a one-time token (`once`), made when its confirm sheet opens.
- Every published row carries `expectedVersion` and `expectedFinalPaise`; a changed one is skipped and named.
- Nothing is published without a confirm sheet with one deliberate tap. No Undo for published prices.
- Words: **Rate change**, **Change many**, **Offers**, **Typed by hand**, **Keep my price**, **Use worked-out price**, **why?**, **Publish 38 prices** (Owner), **Send 38 for approval** (Manager). Banned on screen: "By piece", "By count", "Calculator", "Piece rate", "Composition".
- A change over 15% shows "Big change. Check it." and never blocks.
- WCAG 2.2 AA in light and dark, targets at least 44 px, 390 px and 1280 px wide, reduced motion respected. Hex colours only in `packages/design-tokens`.
- Every new action has its practice version in this part. Free tier only.
- Every task ends with lint, typecheck and its tests passing, and `sdd/state.json` and `sdd/redesign.md` updated.

## Review Focus

1. **The Owner changes a rate while a Manager's batch waits:** no price is approved at a rate nobody saw. (Task 2)
2. **The connection drops after the first 200:** the screen says what was published, keeps the rest ticked, and a retry publishes nothing twice. (Task 6)
3. **A product offer over a size that has its own offer:** the preview says the size keeps its own price, as the shop will. (Task 4)
4. **GST on:** the offer price in the sheet, the shop tile and the shop after publishing are the same number. (Tasks 3, 4)
5. **A later single price replaces one row of a waiting batch:** the batch count drops and approving it skips that row cleanly. (Task 2)

## Rulings

| Choice | Why | If wrong |
|---|---|---|
| A batch is a `batch_id` on change requests, with no new table | Approving, rejecting and History already work per request | Add a table |
| Approving a batch applies its rate first; if the rate cannot be applied, nothing in the batch is | Prices at a rate that was refused would be wrong | Approve prices singly |
| A single price from a batch with a waiting rate cannot be approved on its own | It would be judged against the old rate | Allow and show it as out of date |
| The offer and "why?" sheets live in `components/admin`, so Products and Prices both use them | Modules may not import each other | Open offers on the Prices screen |
| Approvals stays where it is today and gains the batch card | Part 4 rebuilds it | Move |
| The rate can still be edited on the silver category screen | Part 4 rebuilds Set-up | Make it read only there |
| Size and piece offers are still made on the product page; Offers lists and ends them | Round 4 3.5 | Add to the sheet |

## Files

| Path | Holds |
|---|---|
| `packages/db/src/schema.ts`, `packages/db/drizzle/0012_*.sql` | `change_requests.batch_id` and its index |
| `apps/web/src/server/admin/rate-change.ts` | Proposed rates, clashes, the Owner's save |
| `apps/web/src/server/admin/price-batches.ts` | Deciding a batch |
| `apps/web/src/server/admin/why-price.ts` | The sums and the shop tile facts for one row |
| `apps/web/src/server/admin/bulk-offers.ts` | Offer preview, bulk save, all offers |
| `apps/web/src/modules/prices/` | `desk.ts`, `rate/`, `many/`, `offers/`, the switch, CSS |
| `apps/web/src/components/admin/price-sheets/` | Confirm, "why?" with tile, offer, leave guard |
| `apps/web/src/modules/products/list/` | Select mode and the bulk bar |

---

### Task 1: Proposed rates, tokens and batch ids

**Files:** Create migration `0012`, `server/admin/rate-change.ts`, `rate-change.integration.test.ts`. Modify `packages/db/src/schema.ts`, `server/admin/price-review.ts`, `server/admin/prices.ts`, `price-target.ts`, the Prices page and actions that call them.

**Interfaces, produced:**
- `change_requests.batch_id uuid null`, index on `(batch_id)` where pending.
- `interface ProposedRate { silverCategoryId: string; expectedVersion: number; ratePaisePerGram: number }`
- `interface RateClash { silverCategoryId: string; name: string; ratePaisePerGram: number; by: string; at: Date }`
- `saveRates(viewer, { token, rates: ProposedRate[] }, deps?): Promise<PricingResult<{ saved: number }> | { ok: false; reason: 'stale'; message: string; clashes: RateClash[] }>`: Owner only, all or none.
- `listPriceReview(viewer, input: { proposed?: ProposedRate[] } = {}, deps?)`: rows as today, worked out at the proposed rates.
- `publishPrices(viewer, { token, rows, proposed?, batchId? }, deps?)`: result `{ mode, done, skipped }`. `proposed` is for a Manager only; `batchId` is a UUID the screen makes once for all its chunks.
- `savePriceIn` takes `rates?: ReadonlyMap<string, number>` and `batchId?: string` on `PriceSaver`.

- [ ] **Step 1: Failing tests:**
  - `a Manager's proposed rate prices the review`: rows show the price at ₹92 while the stored rate stays ₹86.
  - `publishing with a proposed rate stores one batch`: one `silver_category` request and one request per price, all with the batch id; no stored price or rate changed.
  - `a second chunk joins the same batch`: no second rate request.
  - `a rate changed meanwhile refuses the whole call`: reason `stale`, message "The rate for 92.5% plain changed to ₹90 at 10:41 (Asha). Look again." (name, rate, time and person from the data), nothing stored.
  - `the same token twice publishes once`.
  - `saveRates is all or none`: one clash of two leaves both rates as they were and returns the clash.
  - `saveRates changes no price`.
  - `an Owner cannot send proposed rates`, `a Catalog Editor is refused` (both calls).
- [ ] **Step 2:** `pnpm --filter @argiva/web test:integration rate-change price-review`. Expected: fail. Implement (`once` is called after the pricing lock). Expected: pass, with the older price-review tests updated to the new signature and still passing.
- [ ] **Step 3:** Run the migration on an empty and a filled database. Expected: no error, no row changed. Commit.

### Task 2: Deciding a batch

**Files:** Create `server/admin/price-batches.ts`, `price-batches.integration.test.ts`. Modify `server/admin/change-requests.ts`, `app/admin/approvals/actions.ts`.

**Interfaces:** consumes `batch_id`, `once`. Produces:
- `PendingRequest` gains `batchId: string | null`.
- `decideBatch(viewer, { token, batchId, decision, note? }, deps?): Promise<PricingResult<{ done: number; remaining: number; skipped: { id: string; name: string; message: string }[] }>>`: at most 200 per call, rate requests first.

- [ ] **Step 1: Failing tests:**
  - `approving applies the rate, then the prices`: stored rate ₹92 and each price as the Manager saw it.
  - `a rate that moved on approves nothing`: every request stays pending, the result names the rate.
  - `a price of a batch with a waiting rate cannot be approved alone`: refused with "Approve these together: they use a new silver rate."
  - `a price replaced since is left out`: `remaining` and `done` count only pending rows.
  - `201 prices take two calls`: first `remaining: 2` (rate counted in the first 200), second `remaining: 0`.
  - `rejecting rejects all`; `the same token twice decides once`; `a Manager cannot decide`.
- [ ] **Step 2:** Run (`test:integration price-batches change-requests`). Fail, implement, pass. Commit.

### Task 3: Why this price

**Files:** Create `server/admin/why-price.ts`, `why-price.integration.test.ts`.

**Interfaces, produced:**
- `whyPrice(viewer, { target, typedPricePaise?, proposed? }, deps?): Promise<PricingResult<{ why: WhyPrice }>>`
- `interface WhyPrice { lines: { label: string; detail: string; paise: number }[]; totalPaise: number; roundedPaise: number; gstPaise: number | null; finalPaise: number | null; problem: string | null; was: { finalPaise: number; ratePaisePerGram: number | null } | null; typed: { paise: number; at: Date; by: string } | null; offer: { finalPaise: number; percentBasisPoints: number | null; startsOn: string | null; running: boolean } | null; tile: TileFacts | null }` where `TileFacts` is what `ProductTile` (`components/shop/product-tile`) takes.

- [ ] **Step 1: Failing tests:** `the sums end at the review's price` for a worked-out size, a typed one and a piece; `with GST on, rounding comes before GST`; `the offer price equals offerPrice` (10% off ₹480 before GST, rounding up to ₹10, gives ₹453 with 3% GST); `a missing weight gives a problem and no tile`; `an offer not yet started is marked and the tile keeps the full price`; `a Catalog Editor is refused`.
- [ ] **Step 2:** Run (`test:integration why-price`). Fail, implement from `PriceResult.lines`, `offerPrice` and `shopPrice` only, pass. Commit.

### Task 4: Bulk offers

**Files:** Create `server/admin/bulk-offers.ts`, `bulk-offers.integration.test.ts`. Modify `server/admin/offers.ts` (export the pieces it needs).

**Interfaces, produced:**
- `previewOffers(viewer, { productIds, percentBasisPoints }, deps?)`: rows `{ productId, name, code, expectedVersion, fromPaise, offerFromPaise, replaces: boolean, ownOffers: number, refusal: string | null }`.
- `saveOffers(viewer, { token, items: { productId, expectedVersion }[], offer: Offer | null }, deps?)`: `{ mode, done, skipped }`, at most 200.
- `listAllOffers(viewer, deps?)`: rows `{ target, productId, code, name, label, offer, state, version, waiting: boolean }`, without offers ended more than 30 days ago.
- `matchingProductIds(viewer, query: ListQuery, deps?)`: `{ ids: string[]; total: number }`, ids capped at 200, archived only for the Archived chip.

- [ ] **Step 1: Failing tests:** `an Owner's offer starts on every product`; `a Manager's becomes one request each and changes nothing`; `end before start is refused` ("Ends before it starts."); `a product with no price is skipped and named`; `a stale offer version is skipped`; `ownOffers counts sizes that keep their own price`; `null ends offers`; `the same token twice saves once`; `ended offers leave the list after 30 days`; `matchingProductIds follows the chip and search, and says the total`.
- [ ] **Step 2:** Run (`test:integration bulk-offers offers product-list`). Fail, implement, pass. Commit.

### Task 5: Shared sheets

**Files:** Create `components/admin/price-sheets/` (`confirm-sheet.tsx`, `why-sheet.tsx`, `offer-sheet.tsx`, `leave-guard.tsx` moved from `modules/products/page/`, CSS, tests).

**Interfaces, produced:**
- `<ConfirmSheet title lines action onConfirm(token) onClose />`: makes the token on open; the button reads "Publishing…" and is disabled from the first tap.
- `<WhySheet load={() => Promise<PricingResult<{ why: WhyPrice }>>} />`: the sums, then **How customers will see it** with `ProductTile` in the shop's colours, no link and no +; "Not published yet." or "Offer from 25 Dec."
- `<OfferSheet count preview save onDone />`: percent, start, end; button "Start offer on 6 products" / "Schedule offer for 25 Dec" / "Send offer for approval"; "2 already have an offer. Their offers are replaced."

- [ ] **Step 1: Failing component tests:** one for each sentence above, plus `a second tap does not call twice` and `the tile has no link or button`.
- [ ] **Step 2:** Run (`vitest price-sheets modules/products`). Fail, implement, pass. Commit.

### Task 6: Prices screen and Rate change

**Files:** Create `modules/prices/desk.ts`, `screen.tsx`, `rate/`, actions in `app/admin/(signed-in)/prices/actions.ts`. Modify `prices/page.tsx`.

**Interfaces, produced:** `interface PriceDesk { space: 'real' | 'practice'; role; person: string; saveRates; review; publish; why; pieceRate; previewOffers; saveOffers; offers }`, each with its server signature without `viewer` and `deps`; `realDesk(viewer)`.

- [ ] **Step 1: Failing tests:** three parts in the switch; step bar **1 Rate · 2 Check · 3 Publish**; "+₹6, 7% more" under a typed rate; "Big change. Check it." over 15%; typed-by-hand, waiting and can't-work-out rows start unticked; ticked **Keep my price** applies rounding and GST again (B3); opens on step 2 with "12 prices no longer match your settings."; 238 rows go as 200 then 38 with "Publishing 200 of 238…"; the second call failing shows "Published 200. 38 were not sent." and keeps them ticked; a retry reuses the token of the failed chunk; Manager sees "Send 38 for approval", never "Publish"; offline disables with "Needs a connection"; leaving with ticks changed or a proposed rate asks first; kept rows survive a sign-in for the same person only; the Prices badge counts prices out of date; after a publish, skipped rows are named with **Show**.
- [ ] **Step 2:** Run (`vitest modules/prices`). Fail, implement, pass. Commit.

### Task 7: Change many

**Files:** Create `modules/prices/many/`.

**Interfaces:** consumes `PriceDesk`, the sheets.

- [ ] **Step 1: Failing tests:** **Raise / Lower**, **₹ / %** with the read-back "Raise 12 prices by 5%: ₹450 → ₹475 (rounded to nearest ₹5)"; a typed row wins and says "Typed"; "2 are left out: price would be ₹0 or less."; arriving from Products ticks only those and says "From Products: 6 products, 12 prices" and "2 work out their price from the weight. Change their rate in Rate change."; one status line on the screen (B4).
- [ ] **Step 2:** Fail, implement, pass. Remove `components/admin/prices/bulk-table.tsx` and `review-table.tsx` once nothing imports them. Commit.

### Task 8: Offers part

**Files:** Create `modules/prices/offers/`.

- [ ] **Step 1: Failing tests:** chips Running, Upcoming, Ended; "Starts 25 Dec" and "Ended 1 Dec"; a size's offer is named with its size; **End offer** asks "End the offer on 6 products now? Customers see the full price at once."; a Manager's end is sent for approval.
- [ ] **Step 2:** Fail, implement, pass. Commit.

### Task 9: Select mode and the bulk bar

**Files:** Modify `modules/products/list/`, `products/page.tsx` and its actions.

**Interfaces:** consumes `matchingProductIds`, `OfferSheet`. Hands ticked ids to Change many through `sessionStorage['argiva.admin.picked.<person>']`.

- [ ] **Step 1: Failing tests:** an Editor has no **Select**; Shift-click ticks a range; "All 50 shown are ticked. Tick all 142 that match"; over 200 says "The first 200 are ticked."; ticks survive a filter change and "2 ticked are hidden by the filters"; the bar reads "6 ticked · Change prices · Put on offer · …" and on a phone sits above the bottom bar; offline disables it.
- [ ] **Step 2:** Fail, implement, pass. Commit.

### Task 10: Batch card in Approvals

**Files:** Modify `components/admin/waiting-changes.tsx`, the Today page's request list.

- [ ] **Step 1: Failing tests:** one card "Ravi: 38 prices, 6% more" with the rate line "92.5% plain: ₹86 → ₹92", **Approve all 38**, **Look at each**, **Send back**; Approve opens a confirm (B1); more than 200 goes in steps with the progress line (B2); a batch counts as 1 in the badge.
- [ ] **Step 2:** Fail, implement, pass. Commit.

### Task 11: Practice

**Files:** Modify `components/admin/playground/products/` (practice price desk, store, batches). Delete `prices-practice.tsx` once replaced.

- [ ] **Step 1: Failing tests:** the practice desk answers each `PriceDesk` call as the server does (rate, review at a proposed rate, publish in batches, offers, batch approval); toasts start "Practice:"; no real action is imported by the practice desk.
- [ ] **Step 2:** Fail, implement, pass. Commit.

### Task 12: Browser tests, documents and the whole suite

- [ ] **Step 1:** `apps/web/e2e/admin-prices-*.spec.ts`: Owner rate change to published shop price; offer on 6 to the shop tile; Manager batch to Owner approval; Editor has no way in; phone and desktop, light and dark, with `accessible`.
- [ ] **Step 2:** Documents: `README.md`, `docs/README.md`, `docs/setup.md` (only if a setting is added), `docs/runbook.md` (staging check for Part 3, rollback note for `0012`), `modules/prices/README.md`, ADR 0027 (batches), Help screen text, `sdd/redesign/admin/handover.md`, the `.ua/` code map.
- [ ] **Step 3:** Whole suite, image and smoke in a clean Linux copy. Expected: all pass.
- [ ] **Step 4:** One Opus review of the branch, one fix round, then the owner's push steps. Commit.
