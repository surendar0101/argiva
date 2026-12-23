# Round 4 spec: the Products list and bulk prices

Date: 2026-12-22. Author: senior UX review. Status: **spec for the mock build; nothing built yet.** No product code is touched by this round.

Inputs read: [brainstorm plan](../../brainstorm-plan.md) (section 8 loopholes, section 9 RFID), [audit](../../audit/README.md), [design brief](../round-1-2/design-brief.md) (1.3, 1.4), [look spec](../round-1-2/look-spec.md), [Round 3 spec](../round-3/spec.md) and its owner decisions, [Round 3 review](../round-3/review-round3.md), [build notes](../round-1-2/src/NOTES.md), and `sdd/state.json` decisions (pricingRound1 to 4, pricingApproved, pricingCorrection, stage3, managerClearingPrice, dashboardRateChange, admin roles). Real code read: `app/admin/products/page.tsx`, `server/admin/product-reads.ts` (`listProducts`), `app/admin/prices/*`, `components/admin/prices/*`, `server/admin/price-review.ts`, `server/admin/offers.ts`, `server/admin/categories.ts`, `packages/pricing/src/compare.ts`, `packages/domain/src/offers.ts`, `permissions.ts`.

The look is **Hallmark**, light and dark (`data-look="h"`, `data-mode`), with Round 1-2 tokens and components only. No new colours.

One layout per screen. There is no A/B option in this round: the trade-offs are small and are left to the owner decisions in section 14.

---

## 0. Rules from the code that the mocks must respect

| Rule | Source |
|---|---|
| **Roles.** Owner and Manager have `products.price`. The Owner's prices apply at once. A Manager's prices, offers and silver-rate changes become requests that wait for the Owner. A Catalog Editor cannot reach Prices and cannot change prices or offers. | `permissions.ts`, `changeMode()`, `categories.ts:135` |
| **Only the Owner clears a saved price.** No bulk action may clear one. | `managerClearingPrice`, `mayClearPrice` |
| **Saving a rate, charge, rounding or GST never changes a price.** Prices that no longer match are listed for review, then published. | `prices/page.tsx:73`, pricingRound1 |
| **Hand-set ("I typed it") prices are flagged and unticked** in the review. Rows with a waiting request are also unticked. A price that cannot be worked out can never be ticked. | `compare.ts:49`, `price-review.ts:188`, `review-table.tsx:55` |
| A hand-set row offers **Keep my price** (default) or **Use worked-out price**. | `review-table.tsx:21` |
| A missing rate or weight **keeps the last published price**. | pricingApproved |
| **Change many** covers "I type the price" products only. The silver rate never applies to them. | `bulk-table.tsx`, pricingCorrection |
| A percentage change follows the owner's rounding rule. Rounding happens before GST; after GST only the nearest rupee. | `bulk-table.tsx:183`, stage3 |
| **Every published row carries `expectedVersion` and `expectedFinalPaise`.** A price changed meanwhile is skipped, not overwritten. The server works every price out again. | `prices/actions.ts`, `types.ts` |
| **At most 200 prices per publish.** | `MAX_PUBLISH`, `MAX_ROWS` |
| **Offers.** A product offer is a percentage off (0.01% to 99.99%) of every size and piece. A size or piece offer is a typed price. Optional start and end dates (India date) apply by themselves when prices are read. One offer per item; saving replaces it. States: upcoming, running, ended. | `domain/offers.ts`, `server/admin/offers.ts:51`, stage3 |
| Search: up to 80 characters, matched literally against name and code. Archived products are left out unless the Archived filter is on. | `product-reads.ts:330-355` |

### 0.1 Where the code does not match the plan (to fix in the build)

1. **The Products list is unpaged.** `listProducts` loads every product, with all its sizes, pieces, offers and photos, then filters "low stock" and "needs a price" in memory. It needs server paging and counts (S1, S2).
2. **Word clash.** The code's filter `waiting_price` ("Waiting for a price") means *no price yet*. In the redesign that is **NEEDS PRICE**, and **WAITING** means *waiting for approval*. There is no filter for waiting approvals today (S3).
3. **The rate change is not one flow.** The rate is typed on the silver category page (Categories), and the review is on Prices. For a Manager the rate becomes a request, so the review cannot show prices at the proposed rate. A Manager's rate change then needs **two** Owner approvals: one for the rate, then one for the prices (D2).
4. **No "why?" per item.** `dashboardRateChange` chose a guided 3-step flow with a "why?" per item. The review table shows only Now, New and Difference. The data exists (`PriceResult.lines`, silver value, rounding), so this is UI work (S6).
5. **The list shows banned words.** `TRACKING_LABELS` prints "By piece" / "By count" on every card, and the filter says "Published" against the LIVE stamp.
6. **Practice is a separate page** (`/admin/playground?tab=products&view=prices`). The plan makes it a mode of the same screens (design brief 1.5).
7. `state.json` `decisions.admin.priceApproval` still says "approval by a different Owner/Manager; Owner may self-approve with a reason". That was replaced by pricingRound1 ("Owner changes go live at once with history"). This spec follows pricingRound1. The old line should be marked superseded.

---

## 1. Goals and shared wording

**Goals.** Find any product in 1 tap and 1 entry, or scan. The list is usable within 1 s with 1,000 products. A rate change takes 3 steps and every new price can explain itself. Bulk changes are always review-then-publish. Nothing changes for customers by itself. Every action works in Practice.

| Today (code) | Mocks say |
|---|---|
| Published / Draft / Waiting for a price / Archived | Stamps **LIVE**, **DRAFT**, **NEEDS PRICE**, **WAITING**, **PROBLEM** (Round 2). Archived is plain text, not a stamp |
| By piece / By count | Not shown in the list |
| Review (tab) | **Rate change** |
| Change many | **Change many** (kept) |
| Typed price (badge) | **Typed by hand** |
| Keep my price / Use calculated price | **Keep my price** / **Use worked-out price** |
| Calculated price | **Worked out** |
| Publish N ticked prices | **Publish 38 prices** (Owner) / **Send 38 for approval** (Manager) |
| Waiting for the Owner | `.pend` line: "₹2,050 waiting for Asha" |

The words "Calculator", "Piece rate", "Composition", "By piece" and "By count" never appear. The walk checks this, as in Round 3.

---

## 2. Products list

### 2.1 Layout

- **Phone (390).** Sticky top: the search field (full width, 44 px) with a **Scan** button slot (hidden, section 7), then one scrolling chip row, then a line "142 live · Name A–Z ▾" (count plus the sort button). Rows are 64 px. The bottom bar stays. There is no second header button: **+ Add** is in the bottom bar.
- **Computer (1280).** The top-bar search is the list search (design brief 1.4). Under the page title: the chip row, then a tool line with **Filters** (opens a 360 px right sheet), **Sort** (menu) and **Select**. A real table, 40 px cells with 44 px hit areas, a sticky header with the 1.5 px ink rule.

| Computer column | Content |
|---|---|
| Tick | Only in select mode (2.6) |
| Photo | 40 × 40 thumbnail, or a dashed tile "No photo" |
| Product | Name (one line) and, under it, the code in mono plus the category |
| State | Stamp. A `.pend` line under it when a price waits |
| Price | "₹1,240". Several sizes: "₹450 to ₹620". On offer: the offer price, the old price struck through, and "10% off till 31 Dec" |
| Stock | A number only (L3). Low: the number in `--needs` plus the word "low" (not colour alone). Pieces: "4 pieces" |
| Changed | "10:42", "Yesterday", "3 Dec", with the person's initials |

**Phone row:** 48 px thumbnail; name on line 1 (truncated); code and category on line 2; price and stock on the right ("₹1,240" over "6 pcs" / "2 left"); the stamp after the name, or on line 2 when the name is long. Tap anywhere opens the product. The tick is a 44 px box on the left in select mode only.

### 2.2 Search and find by code

- One field: "Search name or code". Results update 250 ms after typing stops. The earlier request is cancelled. A spinner shows in the field end after 400 ms.
- **Order:** an exact code first, then codes that start with it, then name matches. Piece codes count: "KADA-3" finds the Kada product and opens it with that piece row marked.
- **Enter on an exact code opens the product at once.** A scanner types the code and Enter, so a scan needs no extra tap (section 7).
- **Unknown code:** "No product with code ANK-9999." For the Owner, a Manager or an Editor, there is an **Add it** button that opens Quick add with the code filled in.
- **Only archived matches:** "1 archived product matches. Show it." This stops someone adding the same piece twice.
- The search stays in the URL (`?q=`), with the filters and sort. Today's "Needs you" rows link here with a filter.

### 2.3 Filters and sort

**Chips** (one at a time, each with a count): **All 151 · Drafts 9 · Needs price 4 · Waiting 2 · Low stock 5 · On offer 6 · Live 142 · Archived 3**. Chips with a count of 0 are hidden, except All. An Editor does not see Waiting.

**Filters sheet** (computer: right sheet; phone: the last chip, **More ▾**, opens a bottom sheet):
- Category (multi-tick)
- Silver (multi-tick: "92.5% plain" …)
- Price: **I type the price** / **Work it out from the weight** / Both
- Has no photo

The sheet foot has **Show 37** (a live count) and **Clear**. Active filters show as removable chips above the list ("Toe rings ✕"). A filter that leaves nothing gives "Nothing matches. Clear filters".

**Sort** (menu, 4 choices): **Recently changed** (default, D4), Name A–Z, Price low to high, Stock low first.

### 2.4 Paging

- The server sends **50 rows at a time** (keyset paging, S1). At the end of the list there is a **Show 50 more** button with "50 of 142 shown". It is a button, not an endless scroll, so the bottom bar and the footer stay reachable and the count is honest.
- **Going back** from a product returns to the same scroll place, with the same rows loaded and the row just opened marked as selected (the existing `f.screen.hl` behaviour).
- No virtual list. At 50 rows a page the browser has no trouble, and a virtual list breaks find-in-page, screen readers and printing. Revisit only if one page ever holds more than 500 rows.

### 2.5 Row states

| State | What shows |
|---|---|
| Draft, nothing missing | DRAFT, plus "Ready to publish" in `--ink-soft` |
| Draft, missing | DRAFT, plus "Missing: photo, care" (the first two only) |
| Live | LIVE |
| Live, new price waiting | LIVE plus `.pend` "₹2,050 waiting for Asha" |
| Needs price | NEEDS PRICE. The price cell says "No price" |
| Waiting (Manager's own request) | WAITING. For a Manager whose request was sent back: PROBLEM plus "Sent back" |
| Low stock | The stock number in `--needs` plus "low" ("2 left" on a phone) |
| On offer | The offer price, the old price struck through, "10% off till 31 Dec". An upcoming offer: "10% off from 25 Dec" |
| Archived | No stamp. The row in `--ink-soft`, "Archived 12 Dec by Asha". Tap opens it read only with "Bring back as a draft" |
| Practice | The page hatch and the band; rows are practice data only |

### 2.6 Selection and the bulk bar

- **Who can select:** the Owner and a Manager. An Editor has no Select button (there is no bulk job for an Editor yet).
- **Enter select mode:** **Select** (computer tool line, phone "…" in the header). There is no long press, because hidden gestures are not found.
- **Computer:** the tick column appears; Shift-click ticks a range; the header tick ticks **all shown** (the loaded rows). After that a line offers "**All 50 shown are ticked. Tick all 142 that match**".
- **Phone:** ticks on the left of each row; the header shows "3 ticked" with **Tick all shown** and **Done**.
- **Ticks are kept** when the filter or search changes. A line says "2 ticked are hidden by the filters" (the rule today's tables already follow).
- **Bulk bar** (sticky bottom; on a phone above the bottom bar, at most 2 buttons plus "…"): "6 ticked" · **Change prices** · **Put on offer** · "…" (End offers, Clear ticks).
  - **Change prices** opens Prices › Change many with just those products ticked. Products with "Work it out from the weight" are left out, with the line "2 work out their price from the weight. Change their rate in Rate change."
  - **Put on offer** opens the offer sheet (3.5).
- Leaving select mode with ticks asks nothing; ticks are not work. They are kept until **Clear ticks** or sign-out.

### 2.7 Empty, loading, error, offline

| State | Screen |
|---|---|
| First visit | Skeleton: 8 rows of 14 px bars plus stamp-shaped placeholders (look spec 4.8). The chip counts load separately and show "–" until they arrive |
| Brand-new shop | "No products yet." with **Add product** (Owner, Manager, Editor) |
| No matches | "Nothing matches “ANK-9”." with **Clear search** and, for a code, **Add it** |
| Could not load | "Could not load products. Try again" (a button). The search and filters are kept |
| Counts failed | Chips show without numbers. The list still works |
| Show more failed | Under the last row: "Could not load more. Try again" |
| Offline | Band: "Offline. Showing the list from 10:42." The last list is kept in memory. Search filters only the loaded rows and says so. Select and the bulk bar are disabled with "Needs a connection" |
| Slow | The search spinner after 400 ms. After 8 s: "Still loading…" under the chips |

---

## 3. Prices

One screen (`/admin/prices`) with a three-part switch at the top: **Rate change · Change many · Offers**. Each part has a sticky action bar. The Prices badge counts prices out of date.

### 3.1 Rate change: guided, 3 steps

The step bar is the Round 3 one: 3 numbered segments with words (**1 Rate · 2 Check · 3 Publish**), done ones ticked, the current one with the `--mark` bar.

**Step 1, Rate.** One row per active silver type:

| Silver | Rate now | New rate (₹ per gram) | Uses |
|---|---|---|---|
| 92.5% plain | ₹86 (since 2 Dec) | [ 92 ] "+₹6, 7% more" | 38 prices |
| 92.5% oxidised | ₹86 | [ ] | 21 prices |
| 80% plain | ₹71 | [ ] | 9 prices |

- Type only the ones that changed. Empty means no change. The read-back appears under each typed field at once.
- A change over 15% shows "Big change. Check it." under the field. It is not blocked.
- **Next: check 38 prices** (Owner). The label counts the prices affected. For a Manager see D2.
- Silver types with no products show at the end in `--ink-soft`, "Not used yet".
- **If prices are already out of date** (rounding, GST or charges changed, or a rate saved elsewhere), the screen opens on step 2 with the line "12 prices no longer match your settings."
- The Owner's rate is saved when they tap Next. The toast says "Rate saved. No price has changed yet." Nothing reaches customers until step 3.

**Step 2, Check.** The review list.
- Filters: Category, Silver, search, and the chips **All 40 · Going up 38 · Typed by hand 2 · Can't work out 1**.
- **Computer row:** tick | product, code, size or piece | Now | New | Difference ("₹30 more") | **why?** link.
- **Phone row (72 px):** tick on the left; name and size on line 1; "₹590 → ₹620" plus "₹30 more" on line 2; **why?** at the right, 44 px.
- **Typed by hand** rows are flagged ("Typed by hand" in `--needs`) and **unticked**. Their row shows the choice **Keep my price** (default) / **Use worked-out price**. If ticked with Keep my price, only rounding and GST are applied again.
- **Waiting** rows (a request already waits) are unticked and show "₹600 waiting for Asha". Ticking one replaces that request, and step 3 says so.
- **Can't work out** rows (no weight, no rate) can't be ticked: "No weight. The price stays ₹1,240."
- The foot: "38 ticked · ₹30 to ₹55 more" and **Next: publish**.

**Step 3, Publish.** A bottom sheet (phone) or a centred dialog (computer), not a new page:

> **Publish 38 prices?**
> 38 prices go up. Customers see them at once.
> 2 typed by hand are left as they are.
> 1 waiting request will be replaced.
> [**Publish 38 prices**] [Go back]

The Manager's text: "**Send 38 prices for approval?** Nothing changes until Asha approves them." with **Send 38 for approval**.

**Result:** the sheet closes and the toast says "Published 38 prices" (Manager: "Sent 38 for approval"). If rows were skipped: "Published 36. 2 changed meanwhile and were left out. Check them." with **Show**, which filters the list to those 2. There is no Undo: prices are money, and the confirm is the deliberate tap. A wrong price is fixed by another review.

### 3.2 The "why?" sheet

It opens from any row in Rate change, Change many or Offers. Computer: a popover under the row. Phone: a bottom sheet. The text is plain sums, one line each:

```
Silver   5.2 g × ₹92 a gram       ₹478.40
Making   ₹15 a gram                ₹78.00
Design                             ₹60.00
Total                              ₹616.40
Rounded  to the nearest ₹10        ₹620
Was ₹590 when silver was ₹86 a gram.
```

- With GST on, two more lines: "GST 3%   ₹18.60" and "Customer pays   ₹639". The rounding line comes before GST (stage3).
- Typed by hand: "You typed ₹750 on 3 Dec (Asha). Worked out now: ₹620. Keep my price leaves ₹750."
- On offer: "10% off is taken from the new price, so the offer price becomes ₹558."
- Can't work out: "There is no weight for size 9. Add it on the product page." with **Open product**.
- Numbers use `.price` (lining figures); the sum column uses `.num-r` (tabular). No colour carries meaning.

### 3.3 Change many ("I type the price" products)

- Filters as step 2. Rows: tick | product and size | Now | New | Difference | why? (why? shows "You typed ₹450 on 3 Dec" plus rounding and GST).
- **Change the ticked prices by:** a segment **Raise / Lower**, an amount field, a segment **₹ / %**. Read-back: "Raise 12 prices by 5%: ₹450 → ₹475 (rounded to nearest ₹5)".
- **Type in the table:** a typed price in a row wins over the amount for that row. The row says "Typed".
- A price that would be ₹0 or less, or over the limit, is refused in the row and left out: "2 are left out: price would be ₹0 or less."
- Foot: "12 ticked · 3 typed" and **Review 12 prices**, which opens the same step 3 sheet.
- Products from the list's bulk bar arrive ticked, with the line "From Products: 6 products, 12 prices".

### 3.4 Offers (third part of Prices)

A list of products with an offer: name, "10% off", the dates, a state word (**Running**, **Starts 25 Dec**, **Ended 1 Dec**) and **End offer** in the row "…". A filter chip row: Running · Upcoming · Ended. **Ended** offers drop off this list after 30 days (they stay in History).

### 3.5 Put on offer (sheet; from the list's bulk bar, or a product's "…")

> **Offer on 6 products**
> Percent off [ 10 ] %
> Starts [ Today ▾ ]   Ends [ 31 Dec ▾ ] (optional)
> Preview: 6 rows, "₹620 → ₹558", the old price struck through
> 2 already have an offer. Theirs is replaced.
> [**Start offer on 6 products**] (Manager: **Send offer for approval**)

- A start date in the future makes the button "**Schedule offer for 25 Dec**".
- An end date before the start is refused: "Ends before it starts."
- The sheet is the review. One deliberate tap publishes it. The toast: "Offer started on 6 products" or "Scheduled for 25 Dec".
- **End offer** (row "…", or the bulk bar "…"): a small sheet "End the offer on 6 products now? Customers see the full price at once." with **End offer**. For a Manager, ending is a request too.
- Size and piece offers (a typed price) stay on the product page (Round 3, More details). The bulk sheet only makes product offers (percent).

---

## 4. Roles

| Thing | Owner (Asha) | Manager (Ravi) | Catalog Editor (Meena) |
|---|---|---|---|
| Products list, search, filters, sort | Yes | Yes | Yes. No Waiting chip |
| Price column in the list | Yes | Yes | Read only (D5) |
| Select and bulk bar | Yes | Yes | No Select button |
| Prices screen | Yes | Yes | Not in the menu. A direct link shows the Refused page |
| Rate change step 1 | Saves the rate (it applies to the review at once) | Sends the rate for approval (D2) | No |
| Rate change and Change many, publish | Publishes, applies at once | **Send for approval** | No |
| Typed-by-hand rows: Use worked-out price | Yes | Yes, as a request | No |
| Offers: start, schedule, end | Applies at once | Sent for approval | No |
| Clear a price | Not in any bulk screen (product page only, Owner only) | Never | Never |
| Approve a batch | On Approvals: one row "Ravi: 12 prices, 5% more" with **Approve all 12**, **Look at each**, **Send back** | Sees "Sent for approval" | No |

Hiding a control never replaces the server check. The mock's role switch shows each screen three ways.

---

## 5. Data-loss and double-action guards

1. **Publish, Send, Start offer, End offer** turn into "Publishing…" and are disabled at the first tap. Each carries a one-time token made when the confirm sheet opens. The server acts once per token, and a repeat returns the first answer (S5).
2. **Stale rows.** Every row carries its version and the final price the person saw. A row changed meanwhile is skipped and named in the result. Nothing is overwritten.
3. **Two people on Rate change.** Step 1 carries the rate's version. If Ravi's request was approved or Asha saved a rate meanwhile: "The rate for 92.5% plain changed to ₹90 at 10:41 (Asha). Look again." with **Use ₹90** and **Keep my ₹92**.
4. **Unsaved work guard.** Leaving Change many with typed rows or an amount, or Rate change between steps 1 and 3 with ticks changed, opens: "12 prices not published." with **Publish now** (opens the confirm), **Leave without publishing** and **Stay**. The guard covers back, the nav, the switch and tab close (`beforeunload`). Ticks alone on the Products list are not guarded.
5. **More than 200 rows.** See D3. Today: the first 200 are sent and the rest stay ticked, with "Publish 200 now. 38 stay ticked for next time."
6. **Offline.** Publish buttons are disabled: "Needs a connection". Typed rows and ticks are kept in the browser (sessionStorage), tied to the person's id.
7. **Sign-in ended.** "Sign in to publish. Your 12 prices are kept." After sign-in the rows are checked again against their versions, and the stale ones are named before anything is sent. Kept work is never restored for a different person, and is wiped on sign-out.
8. **Big changes.** A rise or fall over 15% on any row shows a line in step 3: "3 prices change by more than 15%." with **Show**. It warns, it does not block.
9. **Rate change while an offer runs.** The percent comes off the new price; step 3 says "4 are on offer. Their offer price moves too."

---

## 6. Practice

- The same screens with the band "Practice. Nothing here reaches customers." and the hatch.
- The practice list has its own made-up products (about 40), silver types and offers. Search, filters, paging, select and bulk work on them.
- Rate change, Change many and offers write to the practice store. Toasts start with "Practice:" ("Practice: published 38 prices").
- Role switch in practice: a practice Manager's batch shows up in practice Approvals, so the Owner can try approving it.
- Practice ticks, typed rows and kept work are separate from real ones and are cleared on leaving practice, on sign-out and on idle timeout.
- Nothing in practice calls the real publish action. The walk checks that no real-store write happens with Practice on.

---

## 7. Room for RFID scan (hidden; plan section 9)

- A **Scan** button beside the list search (`data-future="scan"`, hidden). It focuses the field; a reader types the code and Enter, and the product opens (2.2).
- All lookups go through the one `findPiece(codeOrTag)`: a tag id first, then a piece code, then a product code, then names.
- "Find many" later: scanning several codes in a row ticks each found product (select mode), so a tray of pieces can be put on offer. Hidden slot: "Scan to tick", in the select-mode "…".
- A **Count stock** entry in the list "…", hidden. Matched, missing and unknown lists come later.
- Nothing shows unless "Show future: Scan slot" is on. The walk asserts the slots are hidden by default.

---

## 8. Screens and states to mock

Every screen at **phone 390 × 844** and **computer 1280 × 800**, **light and dark**: shots `r4-<mode>-<frame>-<id>.png`.

### Products list (prefix `p`)

| id | Screen / state |
|---|---|
| p-01 | List, Owner, Recently changed, 50 of 142, every row state present |
| p-02 | Search "ANK": code first; then "ANK-0142" + Enter opens the product |
| p-03 | Piece code "KADA-3" opens Kada with the piece row marked |
| p-04 | Unknown code with **Add it**; only-archived match line |
| p-05 | Chips with counts; Needs price chip on |
| p-06 | Filters sheet (Category, Silver, Price, Has no photo) with "Show 37"; active filter chips |
| p-07 | Sort menu |
| p-08 | Show 50 more; back from a product keeps the place and marks the row |
| p-09 | Select mode: ticks, range (computer), "Tick all 142 that match", bulk bar |
| p-10 | Ticks hidden by the filters line |
| p-11 | Manager view: WAITING, Sent back as PROBLEM |
| p-12 | Editor view: no Select, no Waiting chip, price read only |
| p-13 | Skeleton; counts loading "–" |
| p-14 | Brand-new shop; no matches; could not load; show more failed |
| p-15 | Offline band with the kept list |
| p-16 | Practice list |
| p-17 | Scan slot shown (future toggle) |

### Prices (prefix `b`)

| id | Screen / state |
|---|---|
| b-01 | Rate change step 1, three silver types, one typed, read-back, "Big change" line |
| b-02 | Step 2, 40 rows: 38 ticked, 2 typed by hand unticked with Keep / Use, 1 can't work out |
| b-03 | why? sheet: worked out; typed by hand; on offer; GST on |
| b-04 | Step 3 confirm sheet (Owner) and the Manager wording |
| b-05 | Result toast; "2 changed meanwhile" with Show |
| b-06 | Opens on step 2: "12 prices no longer match your settings" |
| b-07 | Rate clash (section 5.3) |
| b-08 | Change many: Raise 5%, read-back, one row typed, one refused |
| b-09 | Change many arriving from the list's bulk bar (6 products, 12 prices) |
| b-10 | Unsaved guard "12 prices not published" |
| b-11 | Put on offer sheet: now; scheduled; 2 replaced; end before start error |
| b-12 | Offers part: Running, Upcoming, Ended; End offer sheet |
| b-13 | Manager: rate step 1 (per D2), Send for approval everywhere, "waiting for Asha" lines |
| b-14 | Approvals: one batch row with Approve all 12 / Look at each / Send back |
| b-15 | More than 200 rows (per D3) |
| b-16 | Offline (disabled publish); sign-in ended with kept rows |
| b-17 | Practice on: rate change and offer, "Practice:" toasts |
| b-18 | Skeleton; could not load the review (the other parts still work); no silver types yet (link to Categories) |

---

## 9. Taps and entries (Owner)

| Task | Today | **Round 4** |
|---|---|---|
| (a) Silver goes from ₹86 to ₹92; publish all but the 2 typed by hand | About 9 taps + 1 entry, 4 loads (Categories, category, edit rate, save, Prices, check typed rows, Publish, confirm) | **4 taps + 1 entry**, 1 load: Prices (opens on Rate change), (type 92), Next, Next: publish, Publish 38 prices. Checking one why? adds 2 taps (open, close) |
| (b) Raise all toe-ring prices by 5% | About 6 taps + 3 entries | **6 taps + 2 entries**: Prices, Change many, (Category: Toe rings), Tick all shown, %, (5), Review 12, Publish |
| (c) 10% off 6 chosen products till 31 Dec | Not possible in bulk (6 × about 5 taps on product pages) | **10 taps + 2 entries** (computer; 11 on a phone, where Select is in "…"): Products, Select, tick 6, Put on offer, (10), (end date), Start offer |
| (d) Find a piece by its tag code | 3 taps + 1 entry, 2 loads | **1 tap + 1 entry** (search, type or scan the code + Enter) |

A Manager taps the same, but ends with "Sent for approval". The Owner adds 2 taps on Approvals (open, Approve all).

---

## 10. Owner test script

All data is made up, with the ribbon. Do it on the phone frame first, then the computer.

1. As **Asha**, open **Products**. Find the low-stock row and the row with a waiting price. (1 tap)
2. Type "ANK-0142" in search and press Enter: the product opens. Go back: you are in the same place. (2 taps + 1 entry)
3. Tap **Needs price**, then **More ▾**, tick Category "Toe rings", then **Show**. Remove the filter chip. (4 taps)
4. Change the sort to **Name A–Z**, scroll down and tap **Show 50 more**. (3 taps)
5. Tap **Select**, tick 6 products, then **Put on offer**: 10%, ending 31 Dec. **Start offer on 6 products**. Find them under the **On offer** chip. (10 taps on a phone + 2 entries)
6. Open **Prices › Rate change**. Type 92 for "92.5% plain". **Next**. Find the 2 "Typed by hand" rows: they are unticked. Tap **why?** on one ticked row and read it. (4 taps + 1 entry)
7. Tap **Next: publish**, read the sheet, and **Publish 38 prices**. (2 taps)
8. Tap "Ravi changed a price meanwhile" in the control strip, then repeat steps 6 to 7 with a new rate: read the "2 changed meanwhile" result and tap **Show**. (6 taps + 1 entry)
9. **Change many**: Category "Toe rings", Tick all shown, Raise 5%, type one price into a row, then try to leave: read the guard and tap **Stay**. Publish. (8 taps + 2 entries)
10. Switch Role to **Ravi**: do step 6 again and see "Send for approval". Switch to **Asha** and approve the batch on Approvals. Switch to **Meena**: there is no Select and no Prices. (8 taps + 1 entry)
11. Set Network to **Offline** on Change many: Publish is disabled and your rows stay. Back Online: publish. (3 taps)
12. Turn **Practice** on and repeat steps 5 and 7. Then do it all in dark mode on the computer.

Note the time taken, anything you had to look for, and anything that surprised you.

---

## 11. Loophole checklist per screen (plan section 8)

| Screen | Checks |
|---|---|
| Products list | Access: every role may view; Select hidden for an Editor and the bulk actions refused on the server. Guessed product id in a link: the Refused or not-found page. Search: 80 characters, control characters dropped, `%` and `_` matched literally (as today). A double-tap on a row opens one page. Paging: no row lost or doubled between pages when a product changes meanwhile (keyset on changed time plus id). Counts and list from the same filters. Drafts never shown to the shop. Archived excluded unless asked. Offline: kept list says its time. Loading, empty and error states. |
| Find by code | Exact code opens one product. A piece code opens its product. An unknown code offers Add only to roles that may add. An archived match is named, so no duplicate is made. |
| Selection, bulk bar | Ticks kept across filters and named when hidden. "Tick all that match" is resolved on the server, capped and re-checked at publish. The Editor cannot reach it. |
| Rate change | Saving a rate changes no price (toast says so). Manager rate is a request (D2). Hand-set and waiting rows unticked. Can't-work-out rows unticked and keep the last price. Rate clash shows both values. Rounding before GST. GST switched on later: the out-of-date count appears (A12). |
| why? | Sums match the server's `PriceResult` (the walk compares the total with the New column). No colour-only meaning. |
| Change many | Only "I type the price" rows. A typed row wins and is labelled. ₹0 or less refused. % follows rounding. Never clears a price. |
| Publish (all three parts) | One deliberate tap after the confirm; one-time token; disabled at first tap. Versions and seen prices sent; stale rows skipped and named. 200 limit (D3). Manager: always requests, never applied. Audit: one History entry per price plus a batch id, with who and when. |
| Offers | 0.01% to 99.99%. End before start refused. India date. Replacing an existing offer is said before the tap. Manager start and end are requests. Ended offers still in History. |
| Approvals batch | A deactivated Manager's batch is marked (A13). Approve all re-checks every row's version; stale rows are left waiting and named. |
| Practice | No real write. Separate store and kept work. "Practice:" toasts. |
| All | Keyboard only (range select with Shift+Space too), screen reader names ("Tick Toe ring pair, size 7"), 44 px targets, focus visible in both modes, reduced motion, 390 px with no sideways scroll, a one-line error per failed part, `role=status` only on the one result line (B7). |

---

## 12. Mock build notes

- **Files:** `src/r4.js` (list, Prices, sheets), `src/r4.css` (tokens only, no hex), `src/walk-r4.mjs` (the click path, called from `walk.mjs` like `walk-r3.mjs`). `build.mjs` inlines `r4.js` after `r3b.js` at `/*__R3__*/` and `r4.css` after `r3b.css`. Reuse, do not copy: the step bar (`r3b`), `.sheet`, `.pend`, `.stamp`, guard stash and replay, offline/sign-in sheets, Practice snapshot and restore, toasts with `--bar-h`.
- **Replace** the Products list in `app.js` (`productsHTML`, `FILTERS`) and the `prices` STUB, so there is one list, not two.
- **Sample data:** a generator in `r4.js` that makes made-up products from the existing ones (codes `ANK-`, `TOE-`, `RNG-`, `KADA-`, `GFT-`; 5 silver types; weights 2 to 60 g), keeping the existing ones first. 2 typed-by-hand rows, 1 with no weight, 2 waiting, 6 on offer (one upcoming, one ended).
- **Pricing in the mock:** one small `worked(row)` function giving silver, charge lines, total, rounding and GST lines, used by both the New column and why?, so they cannot disagree.
- **Control strip, new entries:** List size (12 / 240 / 1,200), GST on/off, "Ravi changed a price meanwhile" (stales 2 ticked rows), "Asha changed the rate meanwhile", "Approve Ravi's rate" (for the Manager flow), "List fails to load", "Show more fails", and a date jump (Today / 25 Dec / 2 Jan) to show offers starting and ending. Existing: Role, Mode, Practice, Network, Show loading, "Sign-in ends now", "Show future: Scan slot".
- **Walk checks:** banned words; Enter on an exact code opens it; paging keeps place on back; hand-set rows unticked; the why? total equals New; Manager never sees "Publish"; Editor has no Select and no Prices; Publish disabled offline; double-tap makes one publish; Practice writes nothing real; Scan slots hidden by default; 44 px targets; no sideways scroll at 390.
- `ONLY=light/phone node src/walk.mjs` for one pass, as before. Add a "Round 4" entry to NOTES.md when built.

---

## 13. Server build notes (the mock cannot prove these)

- **S1. Paged list.** `listProducts` takes `{ q, chip, filters, sort, after, limit: 50 }` and uses keyset paging on the sort key plus id. Sizes, pieces, offers and photos are read only for the 50 rows on the page.
- **S2. Counts.** One grouped query for the chip counts. Low stock and needs price become SQL conditions (or stored flags kept up to date on write), not in-memory filters. The counts load in their own Suspense boundary (design brief 1.6).
- **S3. Words and filters.** Rename the code's `waiting_price` filter to `needs_price`; add `waiting` (a request is waiting) and `on_offer`.
- **S4. Search speed.** Free on Neon: `pg_trgm` indexes on lower(name) and code, and a unique index on code. Exact code and piece code first. One `findPiece(codeOrTag)` on the server, used by search, Quick add and the later scan.
- **S5. One-time tokens** for price publish, offer start and end, and batch approval, the same idea as Round 3 B3.
- **S6. why? data.** Expose `PriceResult.lines`, the silver value, the rounding step and GST per row. Send it lazily (on tap) for long lists, so the review stays small.
- **S7. Manager rate change** per D2.
- **S8. Batches over 200** per D3.
- **S9. Bulk product offers.** A `saveOffers` action for up to 200 products, with each offer's version, one audit batch id, and the Manager request path.
- **S10. Select all that match.** The server resolves the filter at publish time, caps it at the publish limit, and re-checks each row's version.
- **S11. Practice parity.** Every new action has a practice store version in the same release (owner rule).

---

## 14. What the owner must decide

At most five. Each has a recommendation, so the owner can say "go with yours".

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **Bulk offers from the list** (new: today offers are set one product at a time) | (a) Select products, then **Put on offer** (percent, dates), plus an Offers part on Prices. (b) Offers only from each product page, as today | **(a).** Festival offers cover many pieces. 10 taps for 6 products against about 30. Uses today's offer rules, no new pricing logic |
| D2 | **A Manager's rate change** | (a) **One request**: the rate and the prices it changes go to Asha together, and she approves once (she sees the rate and the price list). (b) As today: the rate is approved first, then the Manager reviews and sends the prices for a second approval | **(a).** One approval instead of two, and Asha sees the money effect before she agrees to the rate. Needs server work (S7) |
| D3 | **More than 200 prices at once** | (a) The screen sends them in batches of 200 by itself, showing "Publishing 200 of 238…", and reports the result once. (b) As today: the first 200 are sent and the rest stay ticked for another tap | **(a).** One silver type can easily cover more than 200 sizes and pieces. Each batch keeps its own token and versions, so a failure is named, not hidden |
| D4 | **The list's default order** | (a) Recently changed first. (b) Name A–Z (as today) | **(a).** Staff mostly go back to what they just added or changed. Name A–Z is one tap away in Sort, and the choice is remembered per device |
| D5 | **Prices in the list for a Catalog Editor** | (a) Shown read only (customers see them anyway, and it helps answer calls). (b) Hidden, like the product page's Price section in Round 3 | **(a).** Read only, with no actions. The product page keeps "Price is set by Asha or Ravi" for editing |

Decided by the agent (changeable on request): one layout per screen; "Show 50 more" button paging, no virtual list; no Undo for published prices (the confirm sheet is the deliberate tap); a 15% "big change" warning that does not block; Prices as one screen with three parts (Rate change, Change many, Offers); hand-set and waiting rows unticked (the owner's pricingRound4 rule).

## Owner decisions, 2026-12-23

Owner said "go with yours": D1 to D5 are taken as recommended in this spec (D1 bulk offers from the list: yes; D2 Manager rate change is one request with its prices; D3 batches of 200 automatically; D4 default order Recently changed; D5 Editors see prices read-only).
