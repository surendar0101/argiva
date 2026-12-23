# Round 3 review: adding and editing a product (Option 1, Option 2, Compare)

Date: 2026-12-20. Reviewer: senior UX review (subagent). Inputs: [spec.md](spec.md) (D1 to D7, loophole checklist, test script), [build notes](../round-1-2/src/NOTES.md), the r3 and r3b screenshots in `../round-1-2/src/shots/` (light and dark, phone and computer; they were current with the sources), and the mock code (`src/r3.js`, `src/r3b.js`, `src/r3.css`, `src/r3b.css`).

The test: I read each screen as a family shop owner using a phone between customers.

## Verdict

**Ready for the owner to compare.** Both flows work end to end. The money rules hold: a price never autosaves, a Manager can only send a price for approval, an Editor never sees a price field, and a waiting price shows as a `.pend` line. The guards and Undo cover every data-loss path in the checklist. The Compare page is honest, now that it states when Care is not filled in for you (fixed below). The remaining issues are polish or build-time work, listed with proposals below. None of them blocks the comparison.

**Recommendation: Option 1 (Quick add, then one page with autosave), with D2a.** Reasons:
1. The commonest job (one size, one photo, owner) takes 4 taps in Option 1 and 7 in Option 2. The difference is all "Next" and "Save and next" taps, which add nothing for the owner.
2. Quick add keeps everything needed to publish on one scrolling form. The disabled primary says exactly what is missing ("Add a photo and a price"). Option 2 spreads the same fields over three screens, and the owner only learns what is missing on step 4.
3. Editing an existing product is better in Option 1: you open it, change the field and it is saved. In Option 2 you open Check, tap Change, edit, then Save and next.
4. Option 2's real strength, one simple save rule, matters most for a new Editor. Its other strength, the Check summary, is already mostly covered by Option 1's Ready bar. Keep one idea from Option 2: a one-line summary at the top of the page when you open an existing product.

The risk in Option 1 is its two save rules (text saves itself, but stock and prices need a tap). See issue B1. If the owner finds that confusing in the test script (steps 4, 5 and 8), it is the one reason to pick Option 2.

## How each question came out

| # | Question | Option 1 | Option 2 |
|---|---|---|---|
| 1 | Fewest, clearest steps | Good. 4 taps + 6 entries. The form is long on a phone, but the foot stays pinned and gives the reason it is disabled. | Clear but slower: 7 taps. The step bar is readable; the third segment was taller than the others (fixed). |
| 2 | Money logic | Safe. Save price is never autosaved, and it is disabled offline with "Needs a connection". Manager: "Send for approval", Publish blocked with a link to Sent for approval. Editor: "Price is set by Asha or Ravi". The input label "Price now" was misleading (fixed). | Same rules through the shared price rows. "Send and next" for a Manager. |
| 3 | Autosave trust | Mostly reassuring: "All changes saved", "1 change not saved", "Waiting to save" under the field, offline band, sign-in-ended sheet, restored note. The failure toast named the wrong field for More details fields and said "Try again" as if it were a button (fixed). | No autosave. "6 changes on this step" in the foot is clear. "Nothing unsaved" was a double negative (now "All changes saved", the same as Option 1). |
| 4 | Data loss and double actions | Close guard on Quick add (Keep draft, Discard, Keep editing). Unsaved price/table guard plus `beforeunload`. Copy has "Copying…" and a token. Archive and Publish have Undo for 10 s, and the archive toast counts the set-aside prices. Practice toasts carry "Practice:". `doPublish` had no guard against a second call and miscounted drafts (fixed). | The guard opens on Back, the step bar, the menu, the nav and tab close. Save and go moves on only after a successful save. |
| 5 | Wording | Plain, sentence case, and none of the banned words appear (the walk checks this). The sign-in sheet's title repeated its first line, and it said "They are kept" after "Your 1 change" (fixed). | Plain. The header read "No code yet" in code type (now "New product", the same as the crumb). |
| 6 | Spec and publish rules | The missing list covers name, code, category, photo, silver, description, care and price/stock, and an Editor with nothing missing saw "Ready for a price" (fixed). Piece photos do not count as the product photo. | The Check missing list uses the same `miss()`. |
| 7 | Accessibility and parity | 44 px targets, `role=status` read-outs, missing links that focus the field and flash the section, keyboard Move earlier / Move later, and dark parity holds. A Manager's disabled Publish pointed to an `aria-describedby` id that did not exist (fixed). | Step buttons are 56 px. The focus moves to the step title. |
| 8 | Compare page | The counts match spec section 7. Before the fix, the page said "the care is filled in for you" without saying this needs an earlier product in the same category. | The checklist works (ticks, "N of 12 done"), and the Start buttons set Role to Asha and leave Practice. |

## Small defects fixed in this review

All the fixes are in the mock only (`src/r3.js`, `src/r3b.js`, `src/r3b.css`). No product code was touched.

1. **Price input label** (`secPrice`). The single-size input was labelled "Price now", which reads as "this applies now", even for a Manager typing a request. It is now "Price" for the Owner. For a Manager it is "New price (sent for approval)", with "Price now ₹X" shown as text above it when there is one.
2. **Editor Ready bar.** A draft with nothing missing said "Ready for a price". It now says "Ready to publish. Asha or Ravi publishes it."
3. **Manager blocked Publish.** Added the missing screen-reader reason ("You can publish once Asha approves the price.") that `aria-describedby` pointed to.
4. **Autosave failure toast.** A More details field that failed was named "Name". It now uses the field's own label, and the toast says "Tap Try again under it." instead of a bare "Try again" that looked like a button.
5. **Sign-in ended sheet.** The title and the first line both said "Your sign-in ended". The title is now "Sign in to save your work". The first line stays as it was, because the walk checks it. The second line used "They" after "Your 1 change", and it always said Asha. It now agrees in number and names the person signed in (Asha, Ravi or Meena).
6. **Publish double call and counts.** `doPublish` now returns at once if the product is already live, and it moves the draft count both ways (on publish and on Undo).
7. **Option 2 header.** "Nothing unsaved" is now "All changes saved". "No code yet" in code type is now "New product" in plain text.
8. **Option 2 step bar.** The segments now stretch to the same height. "Price and stock" wraps to two lines and was sticking out below the other three.
9. **Compare page.** The subtitle now says that Care is filled in from the last product in the same category (the first product in a category needs 1 more entry), and that scrolling is not counted.
10. **Practice in Quick add.** On a computer the right sheet covers the practice band. The sheet title now reads "Quick add (practice)".

## Bigger issues (not fixed here), with proposals

| id | Issue | Proposal |
|---|---|---|
| B1 | **Two save rules on one page (Option 1).** Text saves itself, but Sizes and stock has a dashed "Save stock" button and Price has "Save price". On a phone, the owner sees "All changes saved" in the header while a stock edit is waiting in the table foot. The header does count it ("1 change not saved"), but the reason is easy to miss. | Put one fixed caption under each title of a section that needs a tap: "Tap Save stock to change what customers can buy" and "Prices are saved only when you tap Save price". Make the header say what is waiting: "Stock not saved". Check this in owner test steps 4, 5 and 8. |
| B2 | **Phone header height.** Back/name/stamp, the code and save line, the pending line, the offline band and the jump strip together take about 230 to 300 px of 844. With the Ready bar and the bottom nav, a Manager offline sees less than half the screen for the content. | Fold the code and save line into one line. Make the offline band one line ("Offline. Changes kept on this phone."). Hide the jump strip when scrolling down and show it again when scrolling up. |
| B3 | **The price field is both the display and the editor (Owner).** For the Owner, the field shows the saved price, and an unsaved edit looks the same as the saved value. Only the Save price button tells them apart. | Show "Price now ₹3,150" as text for every role. Show the field as "New price" after a "Change price" tap, or mark the field "Not saved" once its value differs from the saved one. |
| B4 | **Conflict sample cannot show the diff idea.** "Yours" and "Theirs" share no words, so every word is underlined and "Underlined words differ" teaches nothing. | Make the sample "Theirs" a one-word edit of the same base text ("Wipe with a soft dry cloth…" against "Wipe with a clean dry cloth…"). |
| B5 | **The failure toast covers the failed field on a phone.** The toast sits above the Ready bar, where the field's "Not saved. Try again" usually is. | When a save fails, scroll the field into view above the toast, or give the toast a real "Try again" action. |
| B6 | **The jump strip is cut off** ("Sizes and stoc") with no sign that it scrolls. | Use shorter names (Photos, Basics, Stock, Price, More), or add an edge fade. |
| B7 | **Too many live regions.** Every section's `sstat` is `role=status`, as well as the header and the Ready bar. One save can be read out two or three times. | Keep one polite region (the header save status). Make the section stats plain text. |
| B8 | **Quick add's first missing line is long** on a phone: "Add a photo, a name, a category, silver, a price, a description and care instructions". | Show "6 things missing: photo, name, …" and name the first two. Or show the full list only after the first entry. |
| B9 | **The Option 2 Check card for Basics leaves out the Description,** although it is required to publish. | Add one line of the description, cut short. |
| B10 | **"Add a sample photo"** is a mock-only shortcut, but it looks like a real feature. | Mark it as mock-only in NOTES and spec, so it is not built. |
| B11 | **Spec section 7 breakdown.** The Option 2 (b) taps listed add up to 11, but the total says 12: the "Sizes" chip tap is left out. Option 1 (b) counts the size list chip as both a tap and an entry, so it overcounts by 1. Neither is unfair to Option 2, but the owner may recount. | Fix the breakdown text in spec section 7. The totals on the Compare page can stay. |
| B12 | **A stray empty file**, `src/alk-r3b.mjs` (a typo copy of `walk-r3b.mjs`). It is outside this review's edit list. | Delete it. |

## Loophole checklist (spec section 9): what I checked by hand

- Quick add: an Editor has no price field and only "Save draft". `q.busy` stops a double save. The close guard works. The empty states (no categories, no silver) are present. The Scan slot is hidden.
- Product page: a price is never autosaved, and is disabled offline. Clear price is for the Owner only and is refused on a live product ("A live product needs a price."). A price conflict always opens the sheet. The archived-meanwhile case has Copy and Close.
- Copy: "Copying…" and disabled at the first tap. The sheet says what is not copied. It is refused when the category is switched off.
- Archive: Undo restores live only if the product still passes every publish rule. The set-aside prices are counted and named in the toast. After Undo the product comes back as a draft from "…".
- Option 2: the guard covers every way out, and Save and go moves on only after a successful save. Editing an existing product opens on Check.
- Server-side items (one-time tokens, a per-field base version, the sign-in-ended answer, the queue keyed by person) are build notes B1 to B4 in the spec. A mock cannot prove them, so they must be in the build's server tests.

## Checks run

- `node build.mjs`, then `node src/walk.mjs` (light and dark, phone and computer, the r3 and r3b paths, parity and the banned-words check): **0 FAIL, 1200 ok** after all the fixes. The first run failed 8 checks because of a wording change to the sign-in sheet; the walk's sentence was then restored and only the title changed. The shots in `src/shots/` were made again by this run.

## Re-check of fix pass (2026-12-22)

**Verdict: ready to publish** (Option 1), after the four small fixes below. Walk: `node build.mjs`, then `node src/walk.mjs`: **0 FAIL, 1272 ok** (light and dark, phone and computer, parity, 44 px, banned words).

Per item:
- B1: done. Captions sit under the Sizes and stock and Price titles. The header names what waits ("Stock not saved", "Price not saved"). "Save stock (4 sizes)" reads clearly. Manager caption fixed (see below).
- B2: done. The phone header is about 130 px, the offline band is one line, and the jump strip hides on scroll down. Content now gets most of the screen.
- B3: done. "Price now ₹450" is text and "New price" is the field. The "Not saved" mark shows only while the value differs. This is clear in shot 09a (after the shot fix below).
- B4: done. One word differs on each side ("today" / "tomorrow"), so "Underlined words differ" now teaches the idea.
- B5: done. The failed field scrolls above the toast and the toast has a real "Try again". The button wrapped onto two lines on a phone; fixed.
- B6: done. Photos, Basics, Stock, Price, More. The right-edge fade signals more.
- B7: done. One polite live region (the header).
- B8: done. "6 things missing: photo, category, …" fits on one line.
- B9: not done. Option 2 only, which is archived. Fine.
- B10: done. "Add a sample photo (mock only)" is labelled in the UI.
- B11: done. The spec text was corrected; the Compare totals are unchanged.
- B12: nothing to delete.
- D3: done. Silver starts empty and is highlighted ("Required, choose one"), and publish stays off until it is chosen. Care is filled in and marked "Filled in from Toe ring pair". The mark goes once the owner edits Care.

Money rules re-checked: a price never autosaves. Save price and Send for approval show "Needs a connection" offline. Manager sees "New price (sent for approval)" and "Send for approval". Editor has no price field ("Price is set by Asha or Ravi", "Price now" text only). A price conflict always opens the sheet.

Small fixes made in this re-check:
1. Manager price caption said "tap Save price", but a Manager has no Save price button. It now says "New prices go to Asha only when you tap Send for approval". The offers line now also says "Send for approval" for a Manager (`r3.js` `cap()`, `secDetails`).
2. The offline header said "Care not saved" next to "Changes kept on this phone", which was mixed and alarming. When every pending change is queued, it now says "Care waiting to save" ("N changes waiting to save"). "Not saved" is kept for failed and refused saves (`r3.js` `saveHdr`; walk check updated).
3. The toast action no longer wraps ("Try / again") (`base.css` `.toast button`: `flex:none; white-space:nowrap`).
4. On a phone, a focused field could sit under the toast above the Ready bar (shot 09a hid the New price field and its Not saved mark behind the "Published" toast). Added `scroll-padding-bottom:72px` to the phone content (`r3.css`). The walk now waits for the toast to go before shot 09a.

Left open (not blockers):
- The partial table-save toast "Saved 3. BNG size 9: price too low" is terse. It uses the code prefix rather than the product name. Suggest "Saved 3 sizes. Size 9 not saved: price too low."
- On a phone, a toast can still cover the sticky table foot (Save stock) for its few seconds (shot 17). This is acceptable for now; revisit if the owner mentions it.
- The price conflict note "Keep mine is a normal save price" is awkward. Suggest "Keep mine saves your price as usual" (Manager: "...sends your price for approval").
