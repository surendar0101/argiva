# Stage 3: price changes — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (the owner's default). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner can review and publish price changes together, change many prices at once, run offers and see who changed what.

**Architecture:** Nothing is stored for a "pending rate change": a review lists saved prices whose inputs have changed and publishes ticked ones through the existing price-saving code. Offers are a new table read with the date. History reads the existing audit log.

**Tech Stack:** existing only (Next.js 16, Drizzle, Postgres, zod, vitest, Playwright). No new dependency.

**Spec:** [Stage 3 design](../specs/2026-12-10-stage3-price-changes-design.md).

## Global Constraints

- **No `git commit`, `git push`, `git add` or branch changes.** Additive migrations only. Shop code (`apps/web/src/app/(shop)`, `lib/catalog.ts`, `products`, `product_variants`) untouched. No new dependency, service or cost.
- Every service re-checks the person's current role in the database (`requireActor`), holds the pricing lock (`takePricingLock`) for changes, refuses stale saves and audits in the same transaction, like `server/admin/prices.ts`.
- The Owner's changes apply at once; a Manager's become change requests; a Catalog Editor has neither (`changeMode`).
- Money is integer paise, weights integer centigrams, percentages basis points. Only ids, typed values and the versions seen come from the browser; every price is worked out on the server.
- Follow existing patterns: server actions and form helpers in `app/admin/products/actions.ts`, refusals in `lib/refusal-messages.ts`, screens in `AdminShell`. Reuse before adding.
- `--argiva-*` styling only, phone (360 px) to desktop, WCAG 2.2 AA, plain English, dates and times in India time.
- Test first. Commands: `npx --loglevel=error pnpm@12.16.1` (written `pnpm`). Integration and browser tests use `E2E_POSTGRES_URL=postgres://argiva:argiva_ci_only@127.0.0.1:55441`, never port 5432, and leave any server on port 3000 alone.

## Decisions made in this plan

1. A calculated price is out of date when today's price differs from the saved one. A hand-set price is listed only when its inputs (rate, charges, rounding or GST) changed since it was saved, or every hand-set price would be listed for ever.
2. The rounding rule applies to suggested prices and percentage changes. A typed price is never rounded to ₹10 or ₹50.
3. At most 200 rows are published at once.
4. Each item has at most one offer; saving a new one replaces it.

## Review Focus

1. The rate changes again, or a piece sells, between opening the review and publishing: that row is skipped and named, the rest publish (Task 2).
2. An offer ending today still applies at 23:59 India time and not at 00:00, whatever the server's time zone (Task 4).
3. The same form is submitted twice: the second changes nothing and says so (Task 2).
4. A Manager publishes rows while another person's request waits for one of them: the older request is superseded and audited as today, never lost silently (Task 2).
5. A percentage cut takes a small price to zero, or a huge rise past the limit: that row alone is refused (Tasks 1 and 2).

## File structure

| Path | Responsibility |
|---|---|
| `packages/pricing/src/calculate.ts` | Rounding after GST |
| `packages/domain/src/price-changes.ts`, `offers.ts` | Pure rules: adjust a price, is a price out of date, which offer applies |
| `apps/web/src/server/admin/price-review.ts` | List and publish |
| `apps/web/src/server/admin/offers.ts`, `history.ts` | Services |
| `apps/web/src/app/admin/{prices,history}/` | Pages and actions |
| `apps/web/src/components/admin/{prices,history}/` | Screens |
| `apps/web/src/components/admin/playground/prices/` | Practice |

---

### Task 1: Price rules

**Files:** Modify `packages/pricing/src/calculate.ts`, `packages/pricing/README.md`, and every test or help example whose numbers change. Create `packages/domain/src/price-changes.ts` with tests; export from `index.ts`.

**Interfaces — Produces:**
- `type PriceAdjustment = { kind: 'amount'; paise: number } | { kind: 'percent'; basisPoints: number }` (either sign)
- `adjustPrice(beforeGstPaise: number, adjustment: PriceAdjustment, rounding: RoundingRule): number | null` — percent: rounded half up to a paisa, then by `rounding`; amount: no rounding; null when the result is not a whole number from 1 to the existing maximum price.
- `reviewPrice(saved: SavedPrice, inputNow: PriceInput): PriceReview` where `inputNow` has no typed price for a calculator item and the saved `beforeGstPaise` as typed price for piece rate, and
  `type PriceReview = { listed: false } | { listed: true; handSet: boolean; calculated: PriceResult; kept: PriceResult | null; selected: boolean }`. `kept` is the hand-set price worked out with today's settings; null otherwise. `selected` is true only if not hand-set and `calculated.ok`.

- [ ] Tests for rounding: `₹121 + 3% GST, step ₹50 → 12463 paise before, final ₹125.00 (12500)`; same with GST off and a typed ₹121 → final ₹121; a suggestion of ₹121 with step ₹50 nearest → ₹100 before GST, with 3% → ₹103; step ₹10 up, suggestion ₹121 → ₹130; `finalPaise === chosenPaise + gstPaise + roundOffPaise` always; `finalPaise` is whole rupees when GST is on. With GST off the final price stays exactly the chosen price, paise included, as today. So the only change is the rounding used after GST: `{ stepPaise: 100, mode: 'nearest' }`.
- [ ] Tests for `adjustPrice`: 10000 +10% step ₹1 → 11000; 10050 −50% step ₹10 nearest → 5000; 10000 −100% → null; 500 −600 paise → null; over the maximum → null; −0.01% of 1 → no crash.
- [ ] Tests for `reviewPrice`: unchanged inputs → not listed; new rate → listed, selected; new rate but same final price → not listed; hand-set with unchanged inputs → not listed; hand-set with new rate → listed, not selected, `kept` equals the typed price; piece rate with GST switched on → listed, selected; rate missing → listed, `calculated.ok` false, not selected; a saved price whose typed value happens to equal the new suggestion stays `handSet` (deferred stage 1 note).
- [ ] Run to see them fail, implement, then run `pnpm --filter @argiva/pricing test`, `pnpm --filter @argiva/domain test`, `pnpm --filter @argiva/web test`.
- [ ] Update wording wherever rounding after GST is described (pricing README, settings form, Help, playground explanations).

### Task 2: Review, publish and batch approval (server)

**Files:** Create `apps/web/src/server/admin/price-review.ts` and `price-review.integration.test.ts`. Modify `prices.ts` (extract the inside of `savePrice` so one and many share it), `change-requests.ts`, `approvals/actions.ts`.

**Interfaces — Consumes:** `reviewPrice`, `adjustPrice` (Task 1). **Produces:**

```ts
interface ReviewRow {
  target: PriceTarget; expectedVersion: number;
  productId: string; productName: string; productCode: string; label: string;
  shopCategoryId: string | null; silverCategoryId: string | null;
  method: 'calculator' | 'piece_rate';
  now: SavedPrice; calculated: PriceResult; kept: PriceResult | null;
  handSet: boolean; selected: boolean; waitingRequest: boolean;
}
listPriceReview(viewer, deps?): PricingResult<{ rows: ReviewRow[] }>      // products.price
countPriceReview(viewer, deps?): PricingResult<{ count: number }>
listPieceRatePrices(viewer, deps?): PricingResult<{ rows: PieceRateRow[]; rounding: RoundingRule }>
  // PieceRateRow = target, expectedVersion, productId, productName, productCode, label, shopCategoryId, now
interface PublishRow { target: PriceTarget; expectedVersion: number; expectedFinalPaise: number; typedPricePaise?: number }
publishPrices(viewer, rows: PublishRow[], deps?): PricingResult<{
  mode: 'applied' | 'requested'; done: number;
  skipped: { target: PriceTarget; name: string; message: string }[];
}>
decideRequests(viewer, requestIds: string[], decision, note?, deps?): PricingResult<{ done: number; skipped: { id: string; name: string; message: string }[] }>
```

- `expectedFinalPaise` is the final price the person saw; a different result now skips the row with "This price changed while you were looking. Review it again."
- Included: sizes with a saved price and pieces `waiting_price` or `available` with a saved price, of products not archived. Read in a fixed number of queries, not one per row.
- Each row runs in its own savepoint, so one refusal does not undo the others. Duplicate targets, an empty list or over 200 rows refuse the whole call.
- `decideRequests` (Owner only) calls the same per-request code as `decideRequest`, each in a savepoint.

- [ ] Integration tests, at least: rate change lists the right calculator rows and no piece-rate rows; publishing ticked rows saves them, audits each as `price.saved`, leaves unticked ones; saving the rate alone changes no price; Manager's publish creates one request per row and changes no price; Catalog Editor and deactivated staff refused; a row that sold, was archived, repriced, or whose rate changed again is skipped and named while the rest publish; same submission twice → `done: 0`, all skipped as unchanged; another person's waiting request is superseded and audited; GST switched on lists piece-rate rows; hand-set kept and hand-set replaced; size price given to waiting pieces as today; 201 rows and duplicates refused; query count does not grow with rows; `decideRequests` approves good ones and skips stale ones, Manager refused.
- [ ] See them fail, implement, then run the new file plus `prices.integration.test.ts` and `pricing-admin.integration.test.ts`, web unit tests and typecheck.

### Task 3: Prices and approvals screens

**Files:** Create `app/admin/prices/{page.tsx,actions.ts,actions.test.ts}`, `components/admin/prices/{review-table,bulk-table,publish-result}.tsx` with tests. Modify `components/admin/sections.ts` (menu: Prices, for Owner and Manager), `app/admin/page.tsx`, `approval-list.tsx`, and the category and settings forms' saved messages.

**Interfaces — Consumes:** Task 2. The tables take rows and an action as props, so Task 6 can reuse them for practice.

- `/admin/prices` has two tabs as links: **Review** (default) and **Change many** (`?tab=many`). Filters: shop category, silver category (Review only), search by name or code. Filtering never unticks, and the Publish button states how many rows are ticked, including hidden ones.
- Review row: product and label, now, new, difference with sign in words ("₹120 more"), tick. Hand-set rows have the badge "Typed price" and radio buttons "Keep my price" / "Use calculated price". A row with no result shows why and has no tick. A waiting request is marked.
- Publish shows a confirmation step with counts and the number of hand-set prices replaced, then the result: how many were saved or sent for approval, and each skipped one with its reason.
- Change many: tick rows, then "Change by" rupees or percent, up or down, or type into a row; the new price shows before publishing; refused rows say why.
- Over 200 ticked: say "Publish up to 200 at a time" and publish the first 200 shown.
- Home: "12 prices are out of date" with a link, Owner and Manager only. After saving a category rate or settings, the same link.
- Approvals: the Owner can tick price requests and approve or reject the ticked ones together.

- [ ] Component tests for the above, page tests for each role, actions tests (untrusted input refused), axe in the existing browser-test style, and one browser test: change a rate, review, publish, check the product shows the new price; at 360 px and desktop.
- [ ] See them fail, implement, run web tests, the new browser test, lint and typecheck.

### Task 4: Offers

**Files:** Modify `packages/db/src/schema.ts`, new migration; `change-requests.ts`, `audit.ts`, `approval-list.tsx`, `app/admin/products/[id]/price/page.tsx`, `price-step.tsx`, `app/admin/products/page.tsx`. Create `packages/domain/src/offers.ts`, `apps/web/src/server/admin/offers.ts`, `components/admin/products/offer-form.tsx`, with tests.

**Interfaces — Produces:**

```ts
// table catalog_offers: id; exactly one of product_id, size_id, piece_id (check, and unique each);
//   percent_basis_points (product only, 1..9999) or price_before_gst_paise (size or piece, >0); both null = removed
//   starts_on date null; ends_on date null (check ends_on >= starts_on); version integer
type Offer = { percentBasisPoints?: number; priceBeforeGstPaise?: number; startsOn: string | null; endsOn: string | null } // 'YYYY-MM-DD'
indiaDate(now: Date): string
offerState(offer, today): 'upcoming' | 'running' | 'ended'
bestOffer({ product, size, piece }: { product?: Offer; size?: Offer; piece?: Offer }, today): Offer | null // most specific running one
offerPrice(saved: SavedPrice, offer: Offer): { finalPaise: number; beforeGstPaise: number } | { ignored: 'not_lower' }
saveOffer(viewer, { target: { type: 'product' | 'size' | 'piece'; id: string }; expectedVersion: number; offer: Offer | null }, deps?): SaveResult
listOffers(viewer, productId, deps?)
```

- An offer uses the rounding and GST stored in `saved.input`; a percentage result follows the rounding rule, a typed one does not. "Lower" compares final prices. If the most specific running offer is not lower it is ignored; a less specific one is not used in its place.
- New change target types `product_offer`, `size_offer`, `piece_offer`; `base_version` is the offer's version, 0 if none. Audit actions `offer.saved`, `offer.removed`.
- Refused on save: not lower than the current price for a size or piece; a product with no price; archived product; sold or withdrawn piece; end before start; end date already past.
- Price step: "Offer" section per product, size and piece; status in words ("Runs until 31 December 2026", "Starts 20 December 2026", "Ignored: not below the normal price"). Products list: "On offer" mark. State that shoppers see offers from stage 4.

- [ ] Domain tests incl. `indiaDate(new Date('2026-12-31T18:29:59Z')) === '2026-12-31'` and `('2026-12-31T18:30:00Z') === '2027-01-01'`; ends_on inclusive; piece beats size beats product; ignored when not lower; GST and rounding.
- [ ] Schema, migration and integration tests (roles, request and approval, stale, checks, replacing, removing, copying a product does not copy offers); component and page tests; axe.
- [ ] See them fail, implement, run db, domain, web, integration tests, lint, typecheck.

### Task 5: History

**Files:** Create `server/admin/history.ts`, `app/admin/history/page.tsx`, `components/admin/history/{history-list.tsx,describe.ts}` with tests. Modify `sections.ts`, `audit.ts` comment.

**Interfaces — Produces:** `listHistory(viewer, { kind?, userId?, from?, to?, before?: string }, deps?): PricingResult<{ entries: HistoryEntry[]; next: string | null; people: { id: string; name: string }[] }>`; 50 per page, newest first, keyset on `(created_at, id)`; `describe(entry): { sentence: string; changes: { label: string; from: string | null; to: string | null }[] }`.

- Kinds: prices (price, offer, category, template, settings, change requests), products, stock, staff, sign-in. The Owner sees all. A Manager sees prices, products and stock, enforced in the query. A Catalog Editor is refused; change `audit.view` use, not the matrix, if it already fits.
- Every `AuditAction` has a sentence; a compile-time exhaustive map. Unknown or malformed details never break the page. Names of products, sizes and pieces are looked up in bulk; a missing one shows its id. Never shows raw JSON, and never an address or email of a failed sign-in beyond what the audit stored.

- [ ] Tests: roles; every action described; malformed details; paging with equal timestamps; date filters in India time inclusive; filters by kind and person; axe and phone width.
- [ ] See them fail, implement, run web and integration tests, lint, typecheck.

### Task 6: Practice, help and guide

**Files:** `components/admin/playground/**`, `app/admin/help/page.tsx`, `guide/steps.ts`.

- A **Prices** part of the playground using the Task 3 tables and Task 4 offer form on practice products: change a practice rate, review, publish; change many; approve several as Owner after sending as Manager; set and remove an offer. Nothing is sent to the server; all of it is cleared at sign-out with the rest of practice.
- Existing practice data on a device must still load (missing offer fields read as no offer).
- Help explains the three steps, hand-set prices, change many, offers and history. The guide gains a step for changing prices.
- "Try it in the playground" links from the new screens, as elsewhere.

- [ ] Tests for each flow, for old stored data, for clearing at sign-out, and no network requests; axe.
- [ ] See them fail, implement, run web tests, browser tests, lint, typecheck.

### Task 7: Documentation and full check

- [ ] `README.md`, `docs/runbook.md` (new section 15, Changing prices and offers), `docs/setup.md` ("no new setup"), package READMEs, ADR 0021 (review of out-of-date prices, offers, rounding after GST), update ADR 0016, `docs/decisions.md`, `docs/README.md`, `docs/plans/README.md`, `sdd/*`.
- [ ] Full run: tests, integration, browser, lint, typecheck, build. Update the `.ua/` code map.
