# Round 4 review: the Products list and bulk prices

Date: 2026-12-23. Reviewer: senior UX review (mock only; `apps/` and `packages/` untouched, nothing committed).

Read: [spec.md](spec.md) with the owner decisions of 2026-12-23 (D1 to D5 as recommended), `../round-1-2/src/NOTES.md` "Round 4 build (2026-12-23)", `src/r4.js`, `src/r4.css`, and the r4 shots in `src/shots/` (phone and computer, light and dark: list, search and unknown code, filters, select, rate change steps 1 to 3, why?, publish, Change many, offer sheet, Manager send, Approvals batch, rate clash, offline, Practice).

## Verdict

**Ready for the owner to try**, after the small fixes below (done in this pass, walk green). The money rules hold where the owner will look: nothing is published without a confirm sheet, a Manager's work always becomes one request, hand-set and waiting rows start unticked, stale rows are skipped and named, the Owner path sends batches of 200, and Practice writes nothing real.

Two gaps should be fixed before this goes to real code, not before the owner's test: **Approve all on a batch publishes prices and a new rate with one tap and no confirm** (B1), and **a Manager batch over 200 is approved in one go** (B2). Both are listed with proposals.

The look is Hallmark in both modes. The list and the 3-step rate change are short, plain and phone first. The new screens are the most readable bulk-price flow in the redesign so far.

## Spec questions

### Owner goals

| Goal | Met? | Notes |
|---|---|---|
| KISS, few words | Yes | One layout per screen. Step 1 has one line of help. The publish sheet has 3 to 5 short lines. "Missing: price" next to NEEDS PRICE repeated the stamp, so it was removed (fix 9) |
| Fast (spec section 9) | Yes | (a) rate change is 4 taps + 1 entry, (d) find by code is 1 entry + Enter. (c) on a phone is 1 tap fewer than the spec, because Select is a visible button and not under "…". That deviation is better |
| Distinctive Hallmark look | Yes | Stamps, ink rules, the brass step bar, mono codes, dashed "No photo" tile. It is the same in dark |
| Phone first | Yes | 390 px, no sideways scroll (walk), sticky search and chips, bulk bar above the bottom bar. "Change many" in the Prices switch sits close to its edge at 390 (B11) |

### Money rules

| Rule | Met? | Evidence |
|---|---|---|
| Nothing published without a confirm | Partly | Rate change, Change many, Put on offer and End offer all use a confirm sheet with one deliberate tap. **Approvals › Approve all N has no confirm** (B1) |
| Manager changes wait for the Owner as one request (D2) | Yes | The rate is not saved; the sheet says "Your new rate goes with them: 92.5% plain to ₹92." Approvals shows one row "Ravi: 38 prices, 6% more" with the rate line. Offers and End offer are requests too |
| Only the Owner clears a price | Yes | No bulk action clears. An empty typed row is ignored; ₹0 or less is refused and left out |
| Hand-set prices unticked in rate review | Yes | "Typed by hand" in `--needs` plus a word, unticked, Keep my price as default. Choosing "Use worked-out price" ticks it. Gap: ticked with Keep my price applies nothing, where the spec says rounding and GST are applied again (B3) |
| Waiting rows unticked | Yes | "₹600 waiting for Asha"; the sheet says the request will be replaced |
| Can't work out never ticked | Yes | Tick is a dimmed, inert box. "No weight. The price stays ₹X." why? has Open product |
| Stale rows skipped and named | Yes | Each row carries its version from step 2. Toast "Published 36. 2 changed meanwhile and were left out. Check them." with Show, which opens the "Changed meanwhile" chip. Approve all re-checks versions and leaves stale rows waiting |
| Batches of 200 (D3) | Owner yes, Manager no | Owner publish runs in chunks of 200 with "Publishing 200 of 238…". A Manager batch of 238 is one request and is approved in one go (B2) |
| Practice writes nothing real | Yes | Walk: no real write for rate publish or offer in Practice; "Practice:" toasts; rates and batches are restored on exit |
| Saving a rate changes no price | Yes | Owner toast "Rate saved. No price has changed yet." Step 1 says "No price changes until step 3" |

### Data-loss and double-action guards

| Guard (spec 5) | Met? | Notes |
|---|---|---|
| 1. Disabled at first tap, one-time token | Yes for publish and offer start | Walk double-taps Publish and Start offer: one write each. End offer has a busy flag but no token. Approve all had none; a once-only check was added (fix 7) |
| 2. Stale rows | Yes | See above |
| 3. Rate clash | Owner yes | "The rate for 92.5% plain changed to ₹90 at 10:41 (Asha). Look again." with Use ₹90 and Keep my ₹100. A Manager gets no clash notice (B5) |
| 4. Unsaved work guard | Yes, after fix | Change many with typed rows or an amount, and Rate change step 2 with ticks changed. **A Manager's proposed rate was lost without a warning** when leaving step 2 untouched; now guarded (fix 5). Typed rates on step 1 are not guarded (one entry; acceptable) |
| 5. More than 200 | See D3 | |
| 6. Offline | Yes | Publish, Review, Start offer and Select are disabled with "Needs a connection"; rows stay |
| 7. Sign-in ended | Yes | "Sign in to publish. Your 12 prices are kept." Rows are checked again by version at publish |
| 8. Big changes | Yes | "Big change. Check it." under the field (does not block); "3 prices change by more than 15%. Show" in the sheet |
| 9. Offer during a rate change | Yes | "6 are on offer. Their offer price moves too." |
| Step bar jump | Fixed | Tapping "3 Publish" on step 1 opened the publish sheet for the old rates. Now ignored on step 1 (fix 6) |

### Wording, dark parity, targets, accessibility

| Check | Met? | Notes |
|---|---|---|
| Plain words, sentence case | Yes, after fixes | Banned words absent (walk). Fixed: "1 already has an offer. Theirs is replaced." (fix 3), "Next: check 0 prices" (fix 11), the why? title for a hand-set row read "Why ₹2,000?" while the row shows ₹2,020 (fix 12), and Offers › why? on a worked-out product said "You typed" (fix 4) |
| Numbers right | Fixed | The step 2 foot always said "₹0 to ₹320 more" (the low end was always 0). Now the smallest real change (fix 1) |
| Dark parity | Yes | Walk parity test passes. Shots match in both modes; the dark Practice band and hatch read well |
| 44 px targets | Yes | Walk 44 px check. Ticks are 44 px buttons with a 24 px box; why? is 44 × 44 |
| Screen reader names | Yes | "Tick Classic ring, RNG-0013", "Why? Classic ring, size 7", "Remove filter Toe rings"; ticks are `role=checkbox` with `aria-checked` |
| One live region per screen (B7) | No | Several `role=status` lines can be on one screen (B4) |
| Keyboard | Partly | Everything is a button; Shift-click range works; Shift+Space range and a screen-reader pass are not built (NOTES) |
| Colour not alone | Yes | Low stock says "low" / "2 left"; offer states have words; typed-by-hand has a word |

### Screens (spec section 8)

All p-01 to p-17 and b-01 to b-17 have shots at both frames and modes. **b-18** (review skeleton, review could not load, no silver types) is built (`R4S.reviewFail`, `R3S.noSilver`) but not walked or shot. Add it to the walk in the fix pass.

### Deviations in NOTES.md

| Deviation | Acceptable? | Why |
|---|---|---|
| 41 review rows, not 40; "Uses N" counts only prices that change | Yes | Counts stay honest. The owner script says 38 and 2, which still hold |
| One rounding (worked ₹10, typed ₹5) | Yes for the mock | Real code uses the owner's rounding setting |
| why? is a dialog on computer, not a popover | Yes | Better focus handling and the same component as the phone |
| Phone rows show no category; line 3 shows waiting, missing or offer | Yes | Fewer words on the phone; category stays on the computer |
| Seed products are typed; no product-level percent offer on the product page | Yes for now | Spec 3.5 also opens the offer sheet from a product's "…". Note it for the product page round |
| Old `productsHTML`, `rowsHTML`, `FILTERS` left unused in app.js | Yes, but remove | Dead code; delete before the real build copies anything |
| Not built: 400 ms spinner, "Still loading" at 8 s | Yes | Markup is there; server timing belongs to the real build |
| Not built: "Approve Ravi's rate" | Yes | Moot under D2 (a) |
| Not built: batches in the Today and rail badges | No | Part of B1: the Owner must see that a batch waits |
| Not built: Shift+Space range, screen-reader audit | Yes for the mock | Must be in the real build's checklist |
| Full re-render while typing in search | Yes for the mock | Real list uses the 250 ms debounce and a cancelled request |

## Small fixes made in this pass

All in `../round-1-2/src/r4.js` and `r4.css`. Then `node build.mjs` and `node src/walk.mjs`.

1. Step 2 foot range: the low end was always ₹0 (`concat([0])` inside the min). Now "₹30 to ₹320 more".
2. Offer sheet: the % sign sat on the left over the number (a `.form .pre span` rule won). It is now on the right.
3. Offer sheet: "1 already has an offer. Its offer is replaced." / "2 already have an offer. Their offers are replaced."
4. Offers › why?: a worked-out product said "You typed ₹…". Now its own text: "Worked out from the weight: ₹X (lowest size). 10% off till 31 Dec, so customers pay ₹Y." (upcoming: "will pay", ended: "paid").
5. Unsaved guard: a Manager's proposed rate on step 2 is now guarded (it was lost silently, because the Manager's rate is never saved).
6. Step bar: "3 Publish" does nothing on step 1 (it opened a publish sheet for the old rates).
7. Approvals: Approve all acts only on a waiting batch (a repeat could mark it as all "changed meanwhile").
8. Computer table: the "Missing: …", "Ready to publish" and waiting lines sit under the stamp, not wrapped beside it.
9. NEEDS PRICE rows no longer add "Missing: price" (the stamp and "No price" already say it).
10. "Recently changed" order: generated rows said "10:10" below rows that said "Yesterday". Their times now follow the order.
11. Step 1 button with nothing affected says "Next: check prices", not "Next: check 0 prices".
12. why? title for a typed-by-hand row: "Worked out: ₹2,000" (the row itself shows the kept ₹2,020).

## Bigger issues for a later fix pass

| # | Issue | Proposal |
|---|---|---|
| B1 | **Approve all N** on a batch publishes up to 238 prices and a new silver rate in one tap, with no confirm and no token. Batches do not count in the Approvals badge or Today, so the Owner may not see them | Open the same publish sheet: "Approve 38 prices and the rate ₹92 for 92.5% plain? Customers see them at once." with **Approve 38** and Go back, a one-time token, and "Approving…". Count each batch as 1 in the badge and in Today's "Needs you" |
| B2 | A Manager batch over 200 is one request and is approved in one go, past the 200 limit | Approve in chunks of 200 with the D3 progress line, each with its own token; name skipped rows as today |
| B3 | Typed by hand, ticked with **Keep my price**: nothing is applied, but the spec says rounding and GST are applied again. The why? offer line uses the worked-out price even when Keep is chosen | Apply rounding and GST to the kept price, and show it in New. Make the why? lines use the price that will apply |
| B4 | Several `role=status` regions on one screen: each rate read-back on step 1, the select bar, and on Change many the read-back, "From Products" and "left out" lines | Keep one status line per screen (the read-back or the foot count). Make the others plain text |
| B5 | Rate clash is checked for the Owner only. A Manager can send a request built on a rate that changed meanwhile | Show the same clash sheet to the Manager before Send. The server re-checks the rate version at approval |
| B6 | Offer price ranges on the computer list wrap into "₹387 to ₹531 ₹430 to ₹590", and offer prices are not rounded (₹387) | For a range, show the offer range and "10% off till 31 Dec" without the struck range. Round offer prices by the owner's rule (confirm what the real code does) |
| B7 | A toast can sit over an open sheet (on the phone it hid the "typed by hand" line of a why? sheet) | Clear the toast when a sheet opens, or place toasts above the sheet's foot |
| B8 | Generated data repeats names ("Bead chain with pendant" twice in the offer preview) | Make the generator's names unique; the owner will check rows by name |
| B9 | b-18 states are built but not walked or shot | Add them to `walk-r4.mjs` |
| B10 | "Change many" fills its chip at 390 px | Keep the words; reduce the switch chips' side padding on the phone |

## Owner test script

Use spec [section 10](spec.md#10-owner-test-script) as written (12 steps, phone first, then computer, then dark). Two notes for this build:

- Step 6: the step 2 list has 41 rows: 38 going up, 2 typed by hand, 1 that cannot be worked out.
- Step 10: approve Ravi's batch on Approvals with **Approve all**. It applies at once with no confirm (B1). Tell us whether you want a confirm there.

## Walk

`node build.mjs` then `node src/walk.mjs` after the fixes: **1962 ok, 0 FAIL** (4 passes, parity, banned words, 44 px targets, token discipline, no console errors). The fixed screens were checked in the new shots (offer sheet % sign and wording).

## Re-check of fix pass (2026-12-23)

Senior UX and money-rules re-check of the B1 to B10 fix pass (`../round-1-2/src/NOTES.md`, "Round 4 fix pass"). I read the code paths in `r4.js` and `app.js` for the money items, not only the shots, and looked at the new r4 shots in both modes.

**Verdict: ready for the owner test**, after the 4 small fixes below. One real money bug was found and fixed (B3: GST stacked on each pass).

| # | Re-check |
|---|---|
| B1 | OK. **Approve all N** only opens the `r4bapp` sheet (`r4-bok`). `approveRun` checks the one-time token (`R4S.done`), `b.busy` and `b.st` before it writes, so a double tap or the other frame approves once (walk: +38 writes). Wording matches the proposal; offline disables it. A batch counts as 1 in the rail badge, More tail, Today badge and Today row (`apN()`). Gap fixed: **Send back** on the batch card had no guard and could fire in the other frame while chunks were being approved. |
| B2 | OK. Chunks of 200 (`MAXPUB`), "Approving 200 of 235…", the rate is set after the last chunk, rows whose version moved stay waiting and are named. One token covers the run, not one per chunk: fine for the mock; the real code needs a token per chunk (S5). |
| B3 | **Bug, fixed.** `keepNew` rounds and adds GST from `hand.price`, but publishing then wrote the GST-included price back into `hand.price`. The next pass rounded and added 3% again (₹2,020 → ₹2,081 → ₹2,142…), and "You typed ₹…" showed a price nobody typed. Now `hand.price` stays the typed price; the walk checks that a second pass leaves the price as it is. The why? lines use the price that will apply. |
| B4 | Reading accepted: one polite `role=status` line in the screen content, besides the app-wide `.toasts` live region. That is the usual pattern (one region for toasts, one per screen for the running count) and it keeps screen readers from reading three lines at once. |
| B5 | OK. Clash sheet at Next (rate version taken when the field is first typed) and again at Send (`rc.pv`). Gap fixed: the batch did not carry the rate versions, so if Asha changed the rate after Ravi sent, the Owner's approve sheet did not say so. The batch now keeps `pv` and the sheet adds: "The rate for 92.5% plain changed to ₹90 at 10:41 (Asha) after Ravi sent this. Approving sets it to ₹92." The server still re-checks at approval. |
| B6 | Range display fixed (offer range plus "On offer, 10% off till 31 Dec", no struck range). **Rounding contradicted the owner's rule**: typed prices and offers used ₹5, worked-out ones ₹10. `decisions.pricingRound3.rounding` is one owner setting (nearest ₹1, ₹10 or ₹50, nearest or up; default nearest rupee) and ₹5 is not one of the choices. Fixed: one step (`ROUND_T = ROUND`) for worked-out, typed (Change many) and offer prices. The mock shows ₹10 as the owner's chosen setting; the Change many read-back now says "rounded to nearest ₹10". |
| B7 | OK. A toast waits while a sheet is open and its timer starts when the sheet closes (shot `r4-b07-toast-after`). |
| B8 | OK. Names walk adjective and noun together per category; no repeat seen in the preview or the lists. |
| B9 | OK. Skeleton, review could not load, no silver types: walked and shot (`r4-b18-*`) in both modes. |
| B10 | OK. The three part chips share one row at 390 px with nothing cut (`r4-b10-parts`). |

### Small fixes made in this re-check

1. `applyRows`: Keep my price no longer overwrites `hand.price` with the published price, so GST and rounding never stack (walk check updated, and a second-pass check added).
2. `r4-bback`: Send back only on a waiting batch that is not being approved.
3. `ROUND_T = ROUND`: one rounding step, the owner's setting, for worked-out, typed and offer prices (walk read-back updated).
4. Batches keep the rate versions seen at Send (`pv`); the approve sheet names a rate that changed after the request was sent (walk check added, `data-late`).

### Open items

- Real code: the rounding step must come from the owner's setting (default nearest rupee) for every price path, offers included; no separate ₹5 step. Spec section 5 ("rounded to nearest ₹5") should be read as "the owner's step".
- Real code: one token per 200-row chunk (S5), and the server re-checks the rate version at approval.
- The Approvals footer says "Approve all shown (3)" while the badge says 4 (3 requests plus 1 batch). The batch has its own **Approve all 38**, so this is right, but the owner may ask; leave the words as they are unless she does.
- Owner test script step 10: Approve all on a batch now opens a confirm sheet, so the B1 note above no longer applies.

### Walk

`node build.mjs` then `node src/walk.mjs` after the re-check fixes: **2126 ok, 0 FAIL** (4 passes, no console errors).
