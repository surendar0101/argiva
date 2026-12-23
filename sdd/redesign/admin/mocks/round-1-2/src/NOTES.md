# Mock build notes: Hallmark, light and dark

Status (2026-12-15): built and verified. Spec: `../look-spec.md`. Owner dropped A; B and C are merged into one look, `data-look="h"`, `data-mode="light|dark"`.

## Files
- `node build.mjs` writes `direction-hallmark.html` (both modes in one file) and `index.html` (light and dark side by side, phone and computer, linking to the full mock).
- `src/base.css` layout only (no hex). `src/theme-hallmark.css` is the only theme: hex values only inside the two `[data-mode]` blocks. `src/app.js` behaviour, data and the icon map.
- `node src/walk.mjs` runs the click path in light and dark at phone and computer (4 runs), the parity test and the mode tests. Shots: `src/shots/h-<mode>-<frame>-<step>.png` (do not commit).
- `node src/contrast-modes.mjs --write` reads the mode blocks out of the theme and writes `src/contrast.md` (88 pairs, 0 failures).
- `src/archive/`: old themes A, B, C, `walk-looks.mjs`, the old built HTML, old shots, and copies of base.css, app.js, walk.mjs, build.mjs from before this merge. Not built.

## Decisions and small deviations from the spec
- Output file is `direction-hallmark.html` (spec text said `direction-h-hallmark.html`).
- Icons: Google Material Symbols Sharp, weight 300, from npm `@material-symbols/svg-300` 0.51.0 (`sharp/` folder), Apache 2.0. Paths are inlined in `app.js` (`I` map, `-fill` for today, products, prices, more, approvals; `scan` added for the future slot). Optical size was not compared with the Google download (the package ships its own default). If the stroke looks thin or heavy, re-export at optical size 20.
- `[data-mode-switching]` turns off transitions only, not animations. Setting `animation:none` and removing it re-fires every finished one-shot animation (nav marker draw-in, sheet rise), which breaks "switching starts no animation". A mode switch never re-renders, so nothing starts on its own.
- `?mode=` is saved to storage, except inside `?embed=1` (index.html), so the two embedded copies cannot overwrite the owner's saved choice.
- Added tokens `--shop-thumb-bg` / `--shop-thumb-fg` (same value in both modes) so the Preview photo placeholder stays storefront-light in dark mode. Not in the spec table.
- `.band` (Practice) message span is `flex:1;min-width:0` and its button is `nowrap`, so "Exit practice" never wraps on a phone.
- Products table: coming back from a product page now shows that row as the selected row (`f.screen.hl`), so the selected-row style (fill plus brass edge) can be seen. It is the only behaviour change.
- "NaN" on the component sheet: no longer present (walk asserts none).
- Fonts: Google Fonts (Schibsted Grotesk 400..800, Martian Mono 400..600 with width axis); the CSS API serves latin-ext, which holds the rupee sign. The walk checks `document.fonts.check` for U+20B9 on both families and that it differs from the fallback face; it skips with a warning if Google Fonts is unreachable.

## Future room: RFID scan (brainstorm-plan section 9, later; nothing else built)
- `findPiece(codeOrTag)` in `app.js`: the single lookup (code first, then name). The search box (phone sheet and computer dropdown) and Quick add both use it. A tag id would be resolved there first; there is no tag data.
- Hidden Scan slots: a `Scan` button in the computer top bar (focuses the search box) and a "Scan or type a code" field plus `Scan` button in Quick add. Both carry `data-future="scan"` and are `display:none` by default. The control-strip checkbox "Show future: Scan slot" sets `data-show-future="scan"` on `<html>` to reveal them. Typing a code in the Quick add slot calls `findPiece` and shows a one-line result.

## Hooks (unchanged from the Hallmark build)
- `.stamp[data-s]`, `.cartouche[data-tone]`, `.rule`, `.pend`, `.avatar`, `.decided[data-d]`, `.band::after`, `.pband`, `.ready`, `.stepper`, `.sumlist`: see `theme-hallmark.css`. Stamps must be `display:inline-block`, never inline.
- Prices use `.price` (Schibsted, lining figures); tabular figures only in `.num-r`, badges and count boxes. Martian Mono is for codes, ribbon, thumbnail text and the rail logo only.
- Toasts: `--bar-h` is set on `.frame` by app.js so `.toasts` clears the Ready or action bar.

## Not done
- Spec check 7.7 "no icon requests" is covered (only Google Fonts requests are allowed). Nothing from sections 1 to 7 is knowingly skipped.
- CB18 "Reason (optional)" on Send back, CB17 "Show loading" toggle, CB20 inline rows for non-owners: still not done (from earlier rounds).
- The real admin (apps/) is untouched.

## Round 3 status (Option 1 and Option 2, spec: `../../round-3/spec.md`)
Files: `src/r3.js` (Option 1 and the shared pieces; inlined by build.mjs into the app.js scope at `/*__R3__*/`), `src/r3b.js` (Option 2 and the Compare page, inlined right after r3.js), `src/r3.css` and `src/r3b.css` (tokens only, no hex), `src/walk-r3.mjs` (the Option 1 click path) and `src/walk-r3b.mjs` (the Option 2 and Compare path); both are called from walk.mjs. Control strip: Add flow (Option 1 / Option 2, now switches between two real flows), Network (Online / Slow / Offline), Show loading, a "States" menu (entries act on whichever flow is active; step-bound ones jump to their step in Option 2) and a "Compare" button.
`ONLY=light/phone node src/walk.mjs` runs one pass (parity then reports "missing a mode", expected).

Done:
- L1 to L6 (GFT-0004 LIVE with pending line, Manager still sees PROBLEM; Preview once on phone page; stock numbers in table; "Photo" label; dark Practice bezel `--band-fg` and `--hatch-b #241E16`; More tail Approvals as static `.badge`).
- Quick add (D2a): photo tiles (camera, Choose, up to 5, sample photo link, mock only), guide sheet (CSS line drawings, no SVG), name, category, code fill and clash, silver, price per role, sizes chips and table, description, care pre-fill with note, Save as draft / Save and publish (Undo 10 s), close guard, hidden Scan slot, no-categories / no-silver / no-size-list empty states.
- One product page: sections (Photos, Basics, Sizes and stock, Price, More details closed), autosave with Saved tick, failure + Try again, offline queue, slow network, sign-in ended and restore, field-level conflict sheet (text, price, archived), sizes table with one Save, piece table, prices never autosave, unsaved guard, Ready bar with links that jump and flash, role variants, Copy (double-tap guard), Archive with Undo (set-aside count), Unpublish, Preview, Practice snapshot/restore, skeleton, not-found and price-section errors, hidden Tag and stock-count slots.

Option 2 (short steps), done:
- Same product screen with `f.screen.step` (1 Photo, 2 Basics, 3 Price and stock, 4 Check); `R3.product` hands off to `o2Page` when `R3S.opt === 2`. Existing products open on Check; Add makes a draft at once (temporary code `NEW-000n`, swapped for the real code when step 2 saves), and leaving with no name keeps it as "Untitled product" if it has photos, else removes it.
- Reused from r3.js, not copied: photos section and tiles, sizes table (`secSizes` with `noFoot`/`noMode`), price rows (`secPrice` with `noBtn`), `modeSeg`, piece table, `szSave`/`savePrice`, `readyBar(f,p,{short:true})` as the Check bar, `noteBlock`, conflict/sign-in/copy/archive/preview sheets and actions, the guard stash and replay, `qaCat` pre-fill (the step draft object is passed as the `q`).
- No autosave: step 2 edits live in `p.o2d` (counted by `dirtyCount`, so the guard, header count and `beforeunload` see them); steps 1 to 3 have one sticky button (Next / Save and next / Send and next for a Manager / Save when back online). Guard sheet "You changed N things on this step" with Save and go, Discard, Stay; it also covers the step bar, Back and the nav.
- Offline and sign-in ended keep the step in `R3S.o2q` and replay it when back (flush is wrapped); failure ("Autosave fails next" in States) shows "Not saved. Your changes are kept." with Try again; slow network shows "Saving…" for 1.4 s; conflict on Care stops Save and next and uses the same sheet (Keep mine / Use theirs / Copy mine).
- Compare page (control strip button): task counts from spec section 7, pros and cons, the 12-step script as a checklist, and Start in Option 1 / Option 2 (sets the strip switch and Role to Asha, then opens the flow).
- Small shared fixes found on the way: a one-size table row no longer overwrites a saved price with the table's stale empty price (`tblChanged` and `szSave` only touch price when there are 2 or more sizes); the crumb shows "New product" for a temporary code.
- Not done in Option 2: Offers per size (they sit in More details in the spec; here Option 2 has no offer rows), drag reorder is not tested (buttons are), "Count stock by scanning" and piece Tag slots are the Option 1 ones (hidden).

Not done / simplifications:
- Piece photos, piece "Withdraw" and weight edit, offers conflict, "Switch off category" is a toggle only for Copy.
- Photo "Replace" and the description edit are there; drag reorder uses HTML5 drag (tested by buttons only).
- Rate-limit message ("Too many uploads") exists but needs 30 uploads to appear.
- Phone size rows are tap-to-open; computer rows always open.

## Round 3 fix pass (2026-12-22)
Applied to Option 1 (`r3.js`, `r3.css`, a small toast change in `app.js`). Option 2 (`r3b.js`) stays an archived alternative; its walk is unchanged and green.
- B1: fixed captions under the Sizes and stock and Price titles ("Tap Save stock to change what customers can buy", "Prices are saved only when you tap Save price"; with a multi-size table the Price caption says "...tap Save stock above"). The sizes button now reads "Save stock (4 sizes)". The header save status names what waits: "Stock not saved", "Price not saved", "Care not saved"; two or more things say "N changes not saved".
- B2: header is shorter on a phone (one-line offline band "Offline. Changes kept on this phone.", tighter strip). The jump strip hides on scroll down and shows on scroll up (listener at the end of `r3.js`; it nudges the scroll position by the strip height so the content does not jump). Phone product header measures about 130 px.
- B3: "Price now ₹X" is text for every role; the field is "New price" and shows a "Not saved" mark while its value differs from the saved price (single size and each piece row).
- B4: the conflict sample "Theirs" is `oneWord(Yours)` (soft and clean swap), so only one word is underlined on each side.
- B5: a failed save scrolls the field to the middle of the screen (above the toast) and the toast has a real "Try again" button (`toast(f, text, undo, action)` in `app.js`).
- B6: jump strip names are Photos, Basics, Stock, Price, More, with an edge fade on the right.
- B7: the header save status is the only live region on the product page. Section stats and the Ready bar are plain text.
- B8: Quick add says "6 things missing: photo, category, …" (first two only).
- B10: "Add a sample photo (mock only)" is labelled in the UI, here and in `../../round-3/spec.md` section 2.6.
- B11: spec section 7 breakdown rewritten (Sizes chip counted in both columns for Option 1 and 2). Compare page totals are unchanged.
- B12: `src/alk-r3b.mjs` does not exist in this folder (nothing to delete).
- D3: Quick add no longer fills Silver. It is highlighted ("Required, choose one") until a choice is made, and Save and publish stays off. Care is still filled from the last product in the category, marked "Filled in from <product>" and editable. Option 2 keeps its old pre-fill (`qaCat(d, v, true)`) because it is archived and its walk expects it.
- Not done: B9 (Option 2 Check card shows the Description). It was optional and Option 2 is archived.
- Walk: `walk-r3.mjs` has new checks for B1 to B8, B10, D3 (labelled with the item id). The model and mock are still all made up data.

## Round 4 build (2026-12-23)
Built from `../../round-4/spec.md` with owner decisions D1 to D5 as recommended. Files: `src/r4.js`, `src/r4.css`, `src/walk-r4.mjs` (called from `walk.mjs` after `r3bwalk`), hooks in `app.js`, inlining in `build.mjs`, a "Round 4" states menu in the control strip.
- Products list (replaces the old one): codes-first search, chips with counts, Filters sheet with live "Show N", sorts (default Recently changed), 50-row paging with "Show 50 more", back keeps place (scroll and marked row), Select with Shift range, tick all that match, bulk bar (Change prices, Put on offer) for Owner and Manager only. Editors see prices read only.
- Prices screen: Rate change in 3 steps with a "why?" sheet per row, publish sheet, stale rows skipped and named ("changed meanwhile") with Show; Change many (typed prices and percent); Offers (running, upcoming, ended; schedule, end, date jump).
- Manager flows send one request carrying its prices (D2); Owner approves it in Approvals. Publishing goes in batches of 200 with progress (D3). Practice shows "Practice:" toasts and writes nothing real.
- Generated data (`gen4`): 151 live and draft products, 3 archived, 12 typed toe-ring prices, a KADA product with 4 pieces.
- Round 3 wording fixes in `r3.js`: partial table save toast "Saved 3 sizes. Size 9 not saved: price too low."; phone toasts sit above the Save stock bar (`--bar-h` now includes the table footer); conflict note "Keep mine saves your price as usual" (Manager: "sends your price for approval"). `walk-r3.mjs` updated for these.

Deviations:
- Rate review has 41 rows (38 up, 2 typed by hand, 1 cannot be worked out), not 40. "Next: check N prices" and "Uses N" count only prices that will change.
- Offers use one rounding (worked prices to Rs 10, typed prices to Rs 5).
- "why?" is a dialog, not a popover, on computer.
- Phone rows do not show category; line 3 shows waiting, missing or offer text.
- Seed products are typed; the product page has no product-level percent offer UI.
- Old `productsHTML`, `rowsHTML` and `FILTERS` in `app.js` remain but are unused.

Not built:
- Search spinner after 400 ms and "Still loading" at 8 s (markup only, hidden).
- "Approve Ravi's rate" strip entry (moot under D2 option a).
- Batches do not count in the Today or rail approvals badge.
- Keyboard Shift+Space range select and a screen reader audit.
- The list re-renders fully while typing in search.

Walk result: `node src/walk.mjs` ends with 1962 ok, 0 FAIL (4 passes, parity, banned words, 44px targets, token discipline). `contrast-modes.mjs` not re-run: no new colour pairs. Round 4 shots are `src/shots/h-<mode>-<frame>-r4-<step>.png`.
Walk changes outside r4: the generated products moved Quick add's next Toe ring code to RNG-0044 (and a Copy to RNG-0045), so `walk-r3.mjs` and `walk-r3b.mjs` expect those; r3 and r3b walks now pick the original States menu (`.statesmenu:not(.r4menu)`); the toast check asks for "no overlap" with the Save stock bar rather than "above it".

## Round 4 review fixes (2026-12-23)
Review: `../../round-4/review-round4.md`. 12 small fixes in `r4.js` / `r4.css` (step 2 range low end, offer % sign and replace wording, Offers why? text, Manager rate guard, step bar jump, Approve all once, table detail lines, no "Missing: price", changed times in order, "Next: check prices", why? title for hand-set rows). Walk: 1962 ok, 0 FAIL. Bigger issues B1 to B10 are in the review for a later pass.

## Round 4 fix pass (2026-12-23)
Review items B1 to B10 (`../../round-4/review-round4.md`). Code in `r4.js`, `r4.css`, small changes in `app.js`; checks in `walk-r4.mjs` (labelled `r4 B1` and so on).
- B1: Approvals > Approve all on a batch opens a confirm sheet ("Approve 38 prices and the rate ₹92 for 92.5% plain? Customers see them at once.", offers and end-offer batches have their own wording) with Approve N and Go back. One-time token per sheet (`R4S.done`) plus a `busy` flag on the batch, so a double tap or the other frame cannot approve twice. Each waiting batch counts as 1 in the rail badge, the More tail, the Today badge and the Today "approvals waiting" row (`apN()` in `app.js`; `R4.batchCount`), and the computer Today side panel lists waiting batches (`R4.batchToday`). The older single-request "Approve all shown" is unchanged and does not include batches.
- B2: approving a Manager batch runs in chunks of 200 (`approveRun`, reusing `applyRows`), button reads "Approving 200 of 235…", the rate is applied after the last chunk, rows that changed meanwhile stay waiting and are named. The Manager's send sheet says "go as one request. Asha approves them in 2 batches of 200 at most." Approving a batch now bumps the rate version (so a later clash check sees it).
- B3: `keepNew(row)`: a typed-by-hand row ticked with Keep my price is rounded to the nearest ₹10 and, with GST on, GST is added; New shows that price; if it equals the price now the row is left alone ("left as they are"), otherwise it is published and stays "typed by hand" (`hand.price` updated). The why? sheet says what Keep does ("is rounded to the nearest ₹10 with GST added, so it becomes ₹2,081") and its offer line uses the price that will apply (kept or worked out, by the choice).
- B4: interpretation: one polite `role=status` line in the screen content, besides the toast area (`.toasts`, which stays the app-wide live region for toasts). Rate step 1: the foot line ("2 rates typed · 38 prices to check"); step 2: the foot tick line; Change many: the read-back; Products: the select bar. The per-rate read-backs, "no longer matches", "From Products" and "left out" lines are plain text. Walk counts `[role=status]:not(.toasts)` = 1 on those four.
- B5: the rate clash sheet now shows for a Manager at Next, and again at Send if the rate changed after step 1 (`rc.pv` holds the rate versions seen). Use ₹X goes back to step 1; Keep my ₹Y goes on.
- B6: offer prices are rounded by one rule (`offP`: worked-out products to ₹10, typed ones to ₹5, never below one step), used in the list, the why? offer line, the offer preview and the rate-change offer line. A running offer on a range shows only the offer range plus "On offer, 10% off till 31 Dec" (no struck range); a single price keeps the struck old price. The real code's rule is still to be confirmed.
- B7: a toast is held while a sheet is open and drawn when it closes; its timer starts then (`toast()` in `app.js`, ticks every 100 ms). `window.__mock.toast` exists for the walk.
- B8: generated names walk adjective and noun together per category (14 adjectives), so a category does not repeat a name.
- B9: walked and shot: Prices skeleton (`#t-load`), review could not load (Try again, Change many still works), no silver types (link to Categories). Shots `r4-b18-*`.
- B10: `.frame--phone .seg4 .chip` has 6 px side padding and 14 px text; the walk checks the three part chips share one row and none is cut at 390 px (`r4-b10-parts` shot).
- Removed the unused `FILTERS`, `filterList`, `rowsHTML` and `productsHTML` from `app.js` (grep showed no other reference; `pendLine` stays, r3.js uses it).
- Not changed: the real code's offer rounding; Approve all shown (single requests) does not include batches.

## Round 4 re-check fixes (2026-12-23)
Re-check in `../../round-4/review-round4.md` ("Re-check of fix pass"). Four small fixes in `r4.js` (checks in `walk-r4.mjs`):
- B3: Keep my price no longer writes the GST-included price back into `hand.price`, so rounding and GST are worked from the typed price each time and never stack.
- Send back on a batch only works while it is waiting and not being approved.
- One rounding step (`ROUND_T = ROUND`, the owner's setting, shown as ₹10) for worked-out, typed and offer prices; ₹5 is not one of the owner's choices (`decisions.pricingRound3.rounding`).
- A batch keeps the rate versions seen at Send (`pv`); the approve sheet names a rate that changed after the request was sent.

## Round 5 build, part A (2026-12-23)
Spec: `../../round-5/spec.md` (owner decisions D1 to D5 as recommended). Files: `src/r5.js`, `src/r5.css`, `src/walk-r5.mjs` (run from `walk.mjs` after `r4walk`), inlined by `build.mjs`; "Round 5" menu in the control strip.

Built:
- Today: ranked rows per role, rows load one by one, one row failed, offline, all clear, Practice, brand-new Getting started per role (Hide this), cause line, computer side panel with 3 approval cards and batches.
- Approvals: chips, single and silver-type cards, why?, Send back with reason (500), Approve all shown (batches left out), stale / no longer valid / Ravi switched off, loading, error, offline; Manager "Sent for approval" (Sent back, Waiting with Take back, Approved). No Undo (D5). Batch confirm, one-time token and chunks of 200 are unchanged.
- Categories: read-only shop categories (hidden Add category), silver types list and sheet (rate read only after create, Copy charges from…, switch off with confirm, unsaved guard, Manager requests, Editor looks only).
- Settings: one Save naming the count, rounding (1/10/50, nearest or up), GST (warning, number shape), low stock, WhatsApp, Shop look (Owner only, preview and confirm). It drives Round 4's `ROUND`, `R4S.up`, `R4S.gst`, `R4S.gstRate`, `R4S.low`. No saved price changes.

Deviations:
- The sample shop's saved rounding stays ₹10 (as in Round 4, whose prices were worked out with it). A new shop shows the default, nearest ₹1.
- The silver type "N products to review" count is the number of products using the type. Mock charge lines do not feed Round 4's price working (`CH` still does).
- Sample Getting started is "3 of 5" even though the sample shop is established, to show the row.
- Approval cards are Owner-side; GFT-0004 is still "waiting" for Asha and "sent back" for Ravi (older L1 sample).
- "?" on Purity checked opens a line in the sheet, not a popover. The Preview of a look is a sheet, not a new tab.
- Settings sections have no per-section version clash. Practice does not restore the Settings draft (it is dropped).
- Manager or Editor on Settings or Approvals gets a plain "This is for the Owner. Ask Asha." line (part B owns the real Refused page).

Not built (part B): Size lists and tags, People, History, Help, guide and Practice entry, Refused page, hidden Orders nav. Product-list and silver-type session restore after sign-out (spec 6.4) is not mocked.

Part B notes:
- Add screens through `R5.screens[id]` and `R5.titles[id]`, remove the id from `STUB` in `app.js`, handle `r5-...` actions in `act5`, sheets in `sheet5`, state in `R5S` (`fresh5`; reset and Practice pick it up).
- Top-level names end in 5; grep before adding. `SILVER` holds switched-on types only (`syncSilver5`); `R5S.types` is the full list, rates live in `R4S.rates`.
- Today's "Getting started" row opens `help`; the list steps are `gsSteps5()`; `S.checked['gs-lists']` ticks the size lists step. Low stock limit is `R5S.low` / `R4S.low` (remove it from the Lists screen).
- `R4S.writes` is the one "real write" counter; call `write5()` for every new real change.
- Walk checks go in `walk-r5.mjs` before the Practice block; `screenOk()` covers width, 44px, status lines, banned words.

Old walk changes (behaviour changed on purpose):
- `walk.mjs`: waits for Today rows to finish loading; Approved toast asserted with no Undo; Send back goes through the reason sheet (so one request stays pending: "Approve 1 change?", "Go back", count 1) in place of the old Undo restore; the `.statesmenu` selector skips the Round 5 menu (also in `walk-r3.mjs`, `walk-r3b.mjs`, `walk-r4.mjs`).
- `walk-r4.mjs`: the Manager clicks the Waiting chip before reading the batch.

Walk result (full run, 4 passes): 2670 ok, 0 FAIL, exit 0.

## Round 5 build, part B (2026-12-23)
Added to `src/r5.js`, `src/r5.css`, `src/walk-r5.mjs`; small edits in `src/app.js` (People label, Orders nav slot, STUB) and `build.mjs` (Round 5 menu states).

Built: Size lists and tags; People; History; Help with the 5-step guide and Practice entry; Refused page; hidden Orders slots; Settings section clash; silver-type and list sheet kept after sign-out.

Deviations:
- History filters are kept on the screen, not in a URL.
- Quick add and the product page keep their own 7 to 12 ring list; edits on Size lists do not feed them.
- Occasions and styles are chips on the screen; add, rename, reorder, retire and bring back are in the sheet.
- The list sheet is also kept after sign-out (spec 6.4), not only the silver type sheet.
- The temporary password is a made-up sample ("SAMPLE-made-up-N", "practice-only" in Practice), held only by the open sheet.
- A role change can only hit "last Owner" on your own row, because self changes are hidden; the refusal shows there.
- "Keep mine" after a list clash replaces the whole list with yours, so the other person's new value is dropped.
- On a computer the "?" sits on its own line under the page title (cosmetic).

Not built: nothing from the part B list. Spec extras left out: the hidden "Scanning" help topic and "Tags" line (RFID), and Fulfilment and Support roles beyond one hidden line.

Old walk change: the Editor's More menu check now also refuses "People" (the menu label "Staff" is now "People").

Walk result (full run, 4 passes): 3108 ok, 0 FAIL, exit 0. The full run before it reached the end with one failure in the old `5-product` parity check (a toast 1.1 px apart between light and dark); it passed on the rerun with nothing changed, so treat it as a flaky check.

## Round 5 review fixes (2026-12-23)
See `../../round-5/review-round5.md` for the full list. These replace two part A and B deviations: "Keep mine" on a list now also keeps values the other person added, and entering Practice asks about unsaved Settings.
- Silver types check their version on Save, and a Manager's request keeps the version it was made from (`data.ver`).
- `R5.beforeSeed()` runs before the sample shop is made again.
- `log5()` is also called from `r4.js` (publish, rates, offers, batches).
- `walk.mjs` waits for one-off animations to end before it measures; the 0.5 px limit is unchanged.
- Delayed saves in `r5.js` go through `run5()`; entering or leaving Practice waits while `busy5()` is true.

Walk result (full run, 4 passes): 3162 ok, 0 FAIL, exit 0.

## Round 5 fix pass (2026-12-23)
Review items from `../../round-5/review-round5.md`.
- B7 (controller's call, not the review's proposal): a single Approve opens a short confirm ("Approve ₹X for CODE?", own wording for a silver type, Ravi-off line inside it). One-time token, busy guard, off when offline, still no Undo. Replaces the separate Ravi-off confirm.
- B1: `GATE5`/`gate5` in `r5.js`. A tap that would write on Settings, Approvals or People shows the sign-in sheet; the sheet or screen underneath comes back with its typing and nothing is saved until tapped again. A temporary password sheet is never held. Silver types and lists keep their older `keepSheet5`.
- B3: batch Send back opens the same reason sheet; Ravi sees the reason on the batch.
- B2: `plog5` records product page saves and publishing (also Quick add, archive, photos, sizes); Take back and Remove are logged. The delayed field autosave now goes through `run5`, so it finishes in the shop it started in. Practice keeps its own list.
- B5: on a phone, History has one Filters button, a sheet, and removable chips for the filters in use (30 days is the default and shows as words).
- B6: Settings help topic; "?" on Settings opens it, and Try it in Practice stays on Settings.
- B8: `head5` puts "?" on the title line on a computer.
- B4: not built; note S10 in the spec. B9: still open.

Old walk checks changed: a single Approve now needs the second tap (`walk.mjs` approve of RNG-0007; `walk-r5.mjs` a-01 double tap, silver type approvals ×2, Practice approve); h-01 History filters go through the Filters sheet on a phone; e-01 "?" on Settings expects the Settings topic and Practice on Settings.

Walk result (full run, 4 passes): 3314 ok, 0 FAIL, exit 0.

## Round 5 re-check fixes (2026-12-23)
Details: "Re-check of fix pass" in `../../round-5/review-round5.md`.
- Price requests carry `size` and that size's old price (`newApproval`, `R3.rowOf`, `R3.approved`, `R3.cleared`, `stale5`). Requests without `size` (the samples) work as before.
- Every timed write uses `run5`, so Practice waits for it even when its sheet was closed. `TYPING` holds fields about to autosave; `settle5` and `R5.whenSaved` save them before the switch.
- `GATE5` also covers Prices and the product page. Signing in from any screen runs `flush()`.
- Entering Practice keeps the offline queue in `R3S.held` and does not end the signed-out state.

## Round 6 build, part A (2026-12-23)
Spec: `../../round-6/spec.md` (owner decisions D1 to D5 as recommended). Files: `src/r6.js`, `src/r6.css`, `src/walk-r6.mjs` (run from `walk.mjs` after `r5walk`), inlined by `build.mjs`; "Round 6" menu in the control strip.

First, the open Round 5 item: a Manager's price for one piece now reaches Asha. The request carries `piece` (the code) and `old`; `R3.rowOf`, `R3.cleared`, `stale5`, `thing5` handle it; the card and the confirm name the piece; approving changes that piece only. Each waiting piece shows "₹X waiting for Asha" under Price, and `syncAgg` sets `p.pend` for piece products.

Built (part A): product preview replaces the old stand-in (route `preview`, `.pband`, `.app--preview`, `.shop` kept); band messages; Page / In a list; Phone / Computer; Waiting prices (never drawn or read for an Editor); links and Add to bag off with a 4 s status line; loading, error, offline, signed out, not found, archived, published, decided meanwhile, sample photos, Saving…, failed save, unsaved price guard, Practice and Practice ended. Shop colours are Chandni, in the theme file only.

For part B:
- Reuse `data6(p, waiting)`, `tile6(data)` (without `{live:true}` it is a plain picture: no +, no link), `priceHtml6`, `band6(msg, tools, status)`, `wrap6`, `shopHead6`, `shopFoot6`, `list6`. CSS classes start `.r6`; `.r6wide` / `.r6narrow` set the layout.
- Still to do: the shop tile in the why? and offer sheets (spec 3.3), the Shop look preview (3.4: a new screen `preview` with a look, or its own; Owner only, Manager refused), `LOOKS5` gets `['chandni', 'Chandni']` first as the look in use, `r5-look` opens the page, the "Quiet luxury" check in `walk-r5.mjs` changes, and v-04 to v-11 shots are done but p-01, p-02, k-01 are not.
- The `preview` act is taken by `r6.js` (`ask6` then `start6` then `open6`); `back` on the preview screen by `close6`.
- State: `R6S` (size per tab, saving, next, noLive). Per preview: `f.screen`.

Deviations (part A):
- "Coming back to the tab refreshes it" has no tab to return to in the mock: the page follows the data, and the Round 6 menu's changes show "Updated HH:MM.".
- The mock's screen is one frame, not a band page holding a framed shop page; Phone size is a 390 px column with its own scroll.
- The signed-out "Sign in" signs in at once (no sign-in form).
- `patchPage` (r3.js) now keeps the Ready bar buttons when only the message changes, so a tap on Preview that also saves a field is not lost.
- A preview has no `.toasts` element at all.
- Not changed: the admin product page and lists still show waiting prices to an Editor (spec 0.1 item 1, server note S6). Only the preview is guarded.

Old walk change: `walk.mjs` "shop area stays light" now expects the Chandni page colour `rgb(238, 241, 248)`, not white.

Walk result (final build, two full runs, 4 passes each): each 3726 ok, 1 FAIL, exit 1, reached the end. The one failure is the old parity check `1-skeleton` (first run: computer, 39 vs 42 elements; second: phone, 28 vs 31). The other frame passed each time. Cause: a timing race in that old shot (the Today skeleton lasts about 700 ms and is measured 450 ms after the page loads), so one mode is sometimes measured after the rows arrived. The check was not changed.

## Walk and publishing (2026-12-23)
- `walk.mjs` runs its four passes side by side (450 s, was about 27 min). `ONLY=light/phone` still runs one pass.
- The old `1-skeleton` failure was a race: Today's rows start at 450 ms and the shot measured at 450 ms. The test now holds those timers until the shot is taken. Result: 3727 ok, 0 FAIL.
- Private link: `node build.mjs && node publish.mjs`, then publish `publish/index.html` as `index.html`. One page only, no inner frames.

## Round 6 build, part B (2026-12-23)
Files: `src/r6.js`, `src/r6.css`, `src/theme-hallmark.css` (shop colours for Quiet luxury, Warm craft, Modern bold, from `packages/design-tokens`), `src/r5.js`, `src/app.js`, `src/r3.js`, `src/r3b.js`, `src/r4.js`, `src/walk-r5.mjs`, `src/walk-r6.mjs`.

Built:
- Shop tile "How customers will see it" (spec 3.3) in the why? sheets (Rate change, Change many, Approvals) and in the offer sheet. `data6(p, false, try6)` takes the unsaved numbers. No tile when the price can't be worked out or the percent is wrong.
- Shop look preview (3.4): Settings, Preview. Home, Collection, Product; Phone / Computer; Owner only. `LOOKS5` has Chandni first and in use; the old look sheet is gone. The product preview now wears the look in use.
- Review B2: an Editor gets no waiting price or offer on the product page, lists, chips or the Add flow Check step. A product with status "waiting" reads "Needs price" to an Editor and sits in Needs price and Drafts.
- Review B4: "Asha approves the waiting price" also approves a waiting offer; "sends back" also sends it back. B3 not done (owner's choice).

Choices to know:
- A product with sizes: the tile shows "From ₹X" after every new price in that change, so it can differ from the one row in the sheet.
- Look preview in Practice uses the one fixed Practice message, so it does not name the look.
- No live anklets: the look preview uses the newest live product's collection.
- Home is a sample layout (photo, "Shop Anklets", "New" tiles), not the real home page. Fonts and colours only change between looks, not layout.
- The offer sheet's small list and the tile use the same numbers (`data6`, `offP`), fixed in the part B review. A sold-out size does not set the shop price while another can be bought, and an offer that is not lower is not shown, as in `packages/domain`.

Checks: Round 6 in all four views 166 (computer) and 161 (phone) ok, 0 FAIL. Round 5 part: light/phone 233, dark/computer 234, 0 FAIL. Round 4 part: light/phone 174, dark/computer 167, 0 FAIL. Full `walk.mjs` not run.

## Round 7 build, part A (2026-12-23)
Spec: `../../round-7/spec.md` (owner decisions D1 to D4 as recommended). Part A is the steps before the admin: 3.0 to 3.4, 3.9, their states and the menu to reach them. Files: `src/r7.js`, `src/r7.css` (tokens only; the sample code picture uses the keywords black and white), `src/walk-r7.mjs` (run from `walk.mjs` after `r6walk`), inlined by `build.mjs`; "Round 7" menu in the control strip. The mock still opens signed in. One change in older walks (r3, r3b, r4, r5): the selector for the States menu also leaves out `.r7menu` (the Round 7 menu shares the `.statesmenu` style); no check or wording changed.
- State: `S.r7` (`R7S`), reset with Reset sample data. No password, code, key or backup code is kept in it. Practice snapshot holds only the used backup codes and Kiran's set-up; practice never signs anyone in or out, and signing out ends practice.
- While signed out, `renderFrame` draws only the sign-in screen (no top bar, rail or bottom bar). Every step carries "Mock. Do not type a real password." and a Fill sample button. Fields keep only the start of a sample value and clear anything else; `autocomplete="off"`.
- Samples: `asha@`, `ravi@`, `meena@`, `kiran@example.com` (`suresh@` is switched off, `nobody@` unknown); `sample-password` (Kiran's temporary one too); new password `sample-new-words` (`password1234` is "too easy"); code `123456`, wrong `000000`; backup codes `aaaaa-11111` and the nine others shown in set-up. Fill sample follows the Role switch in the control strip.
- Clock: `R7S.now` is 9:02 and does not run; `R7S.end` is when sign-in ends; `R7S.remember` is the remembered browser.
- Menu (part A): Start signed out, Welcome back, New person: Kiran, Set-up left halfway, Google on/off, Editors need a code (D1), Wrong password, Locked, Too fast, Code used already, Code step: 15 minutes pass, Temporary password run out, Google failed, Server problem. Offline, Slow ("Checking…", "Still checking…") use the Network switch.
- Simplest readings: the product name "Google Authenticator" (3.4) is allowed although "authenticator" is a banned word; set-up asks for the password before "Step 1 of 3", also after a backup code; "used already" for a 6-digit code comes from the menu (the clock does not run, so the sample code must keep working); a used backup code says "That backup code was used already. Use another one."; screenshots are named `h-<mode>-<frame>-r7-<id>.png` like the other rounds.

### For part B
- Call `R7.signOut(frame)` to reach the sign-in page, `R7.enter(frame)` to go back in (screen and `f.screen` are kept). Use `R7S.who`, `R7S.end`, `R7S.remember`, `R7S.used` (backup codes used), `R7.step(frame, 'setuppw')` for "Set up a new phone".
- Still to build: 3.5 to 3.8 and 3.10, People lines, `cover7` in place of the Round 3 `signedout`/`signin`, `r4signed`, `r5signin` and Round 6 "Sign in", the three "Sample only" items in You, two tabs, Back after sign-out, the other menu entries (60 minutes idle, 10 minutes left, 8 hours over, another tab, elsewhere, role changed, 10 wrong passwords for Ravi, Fresh code D2), and walk checks 3, 4, 7, 8, 9, 11, 12.

## Round 7 build, part B (2026-12-23)
Files: `src/r7.js`, `src/r7.css`, `src/walk-r7.mjs`, `build.mjs` (menu "Inside the admin"), `src/r3.js`, `src/r3b.js`, `src/r4.js`, `src/r5.js`, `src/r6.js`, `src/walk-r3.mjs`, `src/walk-r3b.mjs`, `src/walk-r4.mjs`, `src/walk-r5.mjs`, `src/walk-r6.mjs`.

Built: the one cover `cover7` (replaces `signedout`, `signin`, `r4signed`, `r5signin` and the Round 6 "Sign in"), idle warning and 10-minute bar, other tab / elsewhere / role changed, You (the three "Sample only" items are real), fresh code (D2), People lines and Reset code app, "10 wrong passwords for Ravi" on Today and History. While covered, `renderFrame` draws only the cover; `f.sheet` and the page state stay in memory, so typing comes back.

Choices (simplest readings):
- One extra menu entry, **16 minutes pass**. The clock does not run, so without it the owner test step 9 would never ask for a code right after a sign-in.
- The countdown is squeezed: 2:00 for 8 s, 0:30 for 6 s, then the cover. Tapping "60 minutes idle" again ends it at once.
- Round 3 "Sign-in ends now" still shows the cover at the next save, with a third reason line, "Your sign-in ended."
- The cover had no Need help link and no Remember tick (3.7 lists neither). Changed in the final review, see below.
- The two frames stand for two tabs.
- A typed, unsaved price on a product page: More and You first show the existing unsaved-prices guard (unchanged).
- Fresh code for own changes is asked on opening Change password and New backup codes. Set up a new phone always asks password and code. Sign out everywhere else is not gated (not in S5).
- Role changed meanwhile: the kept text is shown and not saved; the sample role itself does not change.
- "Forget this browser" stays in You while remembered. Change password does not change the sample password.

Older walk changes (words or steps replaced by the one cover; no rule dropped unless said):
- r3, r3b, r4: read the cover instead of the sign-in sheet; sign in with Fill sample and "Sign in and carry on". "Sign in to publish" is now "Your sign-in ended." plus "are kept".
- r5: B1 and c-05 read the cover. "Closing the sign-in sheet goes back to the typing" became "Escape does not close the cover and the typing is not drawn", because the spec says the cover cannot be closed.
- r5 re-check "typed while signed out survives Practice": Practice cannot be entered from the cover (and ends with sign-in, spec 8), so it now checks there is no way in, and that the text saves after sign-in.
- r5: "Reset authenticator", "Authenticator reset." and the History line became "code app" words (spec 3.10; "authenticator" is banned).
- r6 v-08: the preview is hidden by the cover instead of showing its own line. The preview-chrome check (band, one status line) is not run on the cover, which has no band; the cover's targets and width are checked in `walk-r7.mjs`.

## Round 7 final review (2026-12-23)
Findings and reasons: `../../round-7/review-round7.md`. Changed in `src/r7.js`, `src/r7.css`, `src/walk-r7.mjs` (checks marked `rv`):
- Cover: Remember tick (off) and **Use a backup code** when a code is asked, **Need help?** in place, same scroll place afterwards. An empty field no longer clears the others; a wrong code is cleared.
- Nothing passes the 8 hours: the idle warning near the end goes straight to the cover. **Sign out now** names unsaved work first.
- After a backup code: **Sign out everywhere else** first; set-up can be left with **Do this later**. New backup codes asks before it stops the old ones. Wrong backup codes count towards the lock.
- Forms in You are off when offline. Role changed with nothing typed shows Close.
- Menu: "16 minutes pass" on a sign-in step no longer signs in (a lock ends, the code step gives up); Locked, Wrong password, Too fast and Server problem also work on the cover.
- `src/walk.mjs`: the focus ring is measured on a control inside the admin at full size (the walk's window shrinks the frame to 84%).
