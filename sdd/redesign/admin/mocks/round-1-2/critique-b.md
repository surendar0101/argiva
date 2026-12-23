# Critique: Direction B "Hallmark" (Rounds 1 and 2 mock)

Date: 2026-12-14. Reviewer: staff UX and visual design review, read-only.

**Inputs**
- [design-brief.md](design-brief.md)
- [brainstorm-plan.md](../../brainstorm-plan.md)
- [direction-b-hallmark.html](direction-b-hallmark.html)
- `src/app.js`, `src/base.css` and `src/theme-b.css`
- Every screenshot in `src/shots/`

**Extra captures.** I took settled full-frame captures in Playwright (390 x 844 phone frame, a 700 ms wait after each action, viewport 1150 tall). The supplied phone shots are cut off at a 950 px window (see CB16), so they never show the bottom bar or the sticky bars on Approvals and Products.
- Captures named "settled capture" below are reproducible with the script in CB16. They are not saved in the repo.
- I tested one CSS fix live; it is described in CB1.

**Lens.** A family jewellery-shop owner, on a phone, in daylight, between customers.

**Verdict in one line.** The structure is right: Today is one ranked list, Add sits in the bottom bar, Practice has a band, and the wording is plain. But the signature component, the hallmark stamp, breaks in two of the three places it matters. Two screens have giant unsized icons. Approving a price silently publishes the product. Fix the 6 "must" items and B is ready to show.

---

## Ranked issues

### CB1. Hallmark stamps render as solid colour bars with no text in tables and on approved requests
- **Severity:** must
- **Screens:** Products table (computer), Approvals after Approve (phone and computer)
- **What is wrong**
  - In `computer-3-approved.png` and `phone-3-approved.png`, the approved request shows a solid green slab instead of a word.
  - In the settled capture of the computer Products table, every LIVE, NEEDS PRICE and PROBLEM stamp is a filled bar with its text invisible. DRAFT is a grey bar with grey text.
  - The cause: `.stamp` is `display:inline`. Its white `::before` (`z-index:-1`) does not paint inside a `<td>` or inside the `<span>` wrapper in `.req`, so the coloured "border" background shows through as a solid fill.
  - This is the direction's signature. Today it fails on the computer's main list, and the owner cannot read status there at all.
- **Fix**
  - In `theme-b.css`, change `.stamp{...}` to include `display:inline-block; line-height:1.2; white-space:nowrap`. I tested `.stamp{display:inline-block}` injected into the live page, and every table stamp then renders correctly.
  - Better: drop the two-layer clip trick for a sturdier one. Use `border:1.5px solid currentColor; background:var(--surface)` with `clip-path:var(--stamp-clip)` on the element only, so the cut corners clip the border. One layer, with no stacking-context dependence.
- **Expected effect:** status is readable everywhere, and the signature survives any parent element (table cells, flex rows, inline text).

### CB2. Unsized SVGs: giant black chevrons and icons on the set-up checklist and the More sheet
- **Severity:** must
- **Screens:** Today, brand-new shop (phone and computer); More sheet (phone)
- **What is wrong**
  - In `phone-12-brandnew.png` and `computer-12-brandnew.png`, each checklist row has a chevron about 130 px tall, drawn as a black filled triangle. It squeezes "Set rounding and GST" to 4 lines and pushes row 3 off screen.
  - In the settled capture of More (and `phone-8-more.png`), each menu icon is a black square or rounded block about 160 px wide, so only 2 items fit on screen.
  - The cause: `base.css` sizes SVGs only inside `.icon-btn`, `.btn`, `.nav-btn`, `.rail-btn` and `.need`, not inside `.check` or `.menu-item`. SVGs default to `fill:black` and full width.
- **Fix:** add one shared icon rule, and stop sizing per component:
  `svg{width:22px;height:22px;flex:none;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}`
  Keep the per-component overrides (`.need svg{20px}`, `.tick svg{16px}`). Add a check to `walk.mjs` that fails when any visible `svg` is wider than 32 px.
- **Expected effect:** the first screen a new owner ever sees, and the only path to Practice, Staff and Settings on a phone, both look finished. As things stand, either screen alone would sink the direction in the owner's review.

### CB3. Approving a price request publishes the product
- **Severity:** must
- **Screen:** Approvals → Products
- **What is wrong**
  - `setApproval()` sets `p.status = 'live'` when a price request is approved.
  - RNG-0007 was WAITING (a price change from ₹1,240 to ₹1,290). After Approve, it shows as LIVE on the Products list (settled capture of the phone Products list, row 4).
  - Approving a price is not the same as approving publication. A draft whose price went for approval would go live to customers without the owner ever pressing Publish. This breaks the brief's rule "Publish is never autosaved. It always needs a deliberate tap" (section 4).
  - It also hides a modelling ambiguity: is a WAITING product visible to customers or not? (See Decision 1.)
- **Fix**
  - On approval, return the product to the status it had before the request: `p.status = p.prevStatus`, and store `prevStatus` when a request is created.
  - Add a regression check in `walk.mjs`: approve RNG-0007, then assert that its status equals its earlier status.
- **Expected effect:** money approvals and publishing stay separate deliberate acts. No draft leaks to the shop through the approvals queue.

### CB4. "Approve all shown" fires at once with no summary, and on a phone the toast covers it
- **Severity:** must
- **Screen:** Approvals (phone and computer)
- **What is wrong**
  - One tap approves every pending request, mixing price changes and a new category, with only a 6-second Undo toast. On a busy counter, 6 seconds is gone before the owner looks down.
  - In the settled phone capture, the toast sits at `bottom:84px` exactly over the sticky action bar, so "Approve all shown" is hidden under "Approved. Undo". On the computer (`computer-3-approved.png`) the toast floats over the content next to the bar.
  - Rows give the owner too little to decide with: "RNG-0007 price ₹1,290 (was ₹1,240)" has no product name, no photo, no change and no time. Owners recognise pieces by name and photo, not code.
- **Fix**
  - **Approve all** opens a bottom sheet: "Approve 3 changes? 2 prices (+₹50, +₹70) and 1 new category." with **Approve 3** and Cancel. In the real build this sheet is where the step-up code goes (A10).
  - **Request row:** thumbnail, product name in bold, code in mono below, then `₹1,240 → ₹1,290 (+₹50, 4%)`, then "Ravi · 10:42".
  - **Toast position:** `.toasts` sits above whatever sticky bar is present. Set `bottom: calc(var(--bar-h,0px) + 64px + 8px)` on the phone, and on the computer `right:16px; bottom:calc(var(--bar-h,0px) + 16px)` (right side, away from the bar's left-side message).
- **Expected effect:** bulk approval stays fast but deliberate. The owner sees what they are approving, and the main button is never covered.

### CB5. Toasts stack, last 6 s regardless of context, and follow you across screens and into Practice
- **Severity:** must
- **Screens:** all
- **What is wrong**
  - Two toasts stack and overlap the "Ready to publish" bar on the computer (`computer-5-product.png`, `computer-7-search.png`, `computer-9-practice.png`, `computer-12-brandnew.png`).
  - The real-mode toasts "Saved as draft." and "Approved. Undo" carry into Practice (`phone-9-practice.png`, `computer-9-practice.png`). Pressing Undo inside Practice would reverse a real approval while the screen says "Nothing here reaches customers". That is a mode-boundary loophole.
- **Fix**
  - Show at most one toast at a time; a new one replaces the old.
  - Clear toasts on entering or leaving Practice and on role change: `F[k].toasts = []` in the practice and role handlers.
  - Toasts with Undo stay for 10 s, and stay while hovered or focused.
  - Toasts without an action ("Saved as draft.") stay for 3 s.
- **Expected effect:** no stacked slips cover the action bars, and an Undo can never cross from real work into Practice (or back).

### CB6. Prices use a slashed-zero mono font: "₹640" reads as "₹64Ø"
- **Severity:** must
- **Screens:** Products list, Preview, Approvals, product header code
- **What is wrong**
  - Red Hat Mono draws zero with a slash (`phone-6-preview.png` "₹640", the settled capture of the Products list "₹2,480", "₹4,320").
  - On a phone in daylight, an older owner can read "Ø" as an 8 or a stray symbol. Money must be the most legible text on the screen.
  - Mono also makes prices look like code, which they are not.
- **Fix**
  - Keep Red Hat Mono for product codes only.
  - Set prices, counts and weights in Archivo with `font-variant-numeric: tabular-nums lining-nums; font-feature-settings:"tnum"`, weight 600. Archivo has tabular figures and draws ₹ (checked in NOTES.md).
  - Change "No price" from mono to Archivo in `var(--needs)`, or remove it, because the NEEDS PRICE stamp already says it.
- **Expected effect:** prices read at a glance, and they still line up in columns.

### CB7. Phone text is too small for the main nav, the stamps and the "low" marker
- **Severity:** should
- **Screens:** bottom bar, all stamps, the Products phone list
- **What is wrong**
  - Bottom-bar labels are 12 px in the condensed width (`.nav-btn{font-size:12px; font-stretch:87.5%}`), and stamps are 12 px condensed capitals.
  - The low-stock marker "LOW" is 12 px. The ribbon is 12 px.
  - The brief sets body at 16 px or more. 12 px condensed is the hardest size to read in sunlight, and these are the words the owner scans most.
- **Fix**
  - `.nav-btn{font-size:13px;font-stretch:100%;font-weight:600}`
  - `.stamp{font-size:13px;padding:4px 8px;letter-spacing:.06em}`
  - `.prow .low{font-size:13px}`, and write it as "2 left" instead of "2 LOW".
  - Show stock as "6 pcs" in the phone list.
- **Expected effect:** the most-read labels become readable without zooming, at very little cost in width (the 5 bottom-bar labels still fit at 390 px).

### CB8. The logo test: Today above the fold could be any settings list
- **Severity:** should
- **Screen:** Today (phone and computer)
- **What is wrong**
  - Cover "ARGIVA" in `phone-2-today-owner.png`. What is left is a big number, a label and a chevron on grey, the same rows as iOS Settings or any admin template.
  - The hallmark idea only appears in "Pick up where you left off", which sits below the fold on the phone. So the screen the owner sees 20 times a day carries none of the direction's character.
  - Archivo is a fine grotesk but not a memorable one at body width. The SemiExpanded headings are the only typographic tell.
- **Fix**
  - Put the punch on the numbers. Draw each "Needs you" count inside a hallmark cartouche: a clipped-corner outline box (the stamp shape), 48 x 40, 1.5 px border. Use the row's state colour: approvals in `--waiting`, prices out of date and drafts missing something in `--needs`, low stock in graphite, sent back in `--problem`.
  - Draw a 1.5 px graphite rule under the H1 with one 4 px clipped notch at its left end, the hallmark corner repeated. Use it under every page title.
  - Optionally, set the count numerals in Archivo Expanded (125%) to strengthen the "stamped" feel.
- **Expected effect:** the hallmark shape is visible on the busiest screen above the fold, and the colour-coded counts tell urgency before reading. It passes the cover-the-logo test without decoration.

### CB9. Duplicated titles and duplicated search on the computer
- **Severity:** should
- **Screens:** every computer screen; Products (computer)
- **What is wrong**
  - The top bar shows "Today", "Approvals" or "Products", and the H1 below repeats it (`computer-2-today-owner.png`, `computer-3-approved.png`).
  - After adding from Today, the top bar says "Products" while the page is "Toe ring pair" (`computer-5-product.png`).
  - On Products there are two search boxes, one in the top bar ("Search name or code (press /)") and one on the page ("Search name or code"), side by side (settled capture of the computer Products page). The owner will not know which one filters the list.
- **Fix**
  - Remove `.topbar .title` on the computer. Move the breadcrumb into it only on nested pages: "Products › RNG-0013".
  - On Products, hide the page search on the computer. The top-bar box filters the list in place when the current screen is Products (the brief, 1.4).
- **Expected effect:** one title and one search, with no "which box do I type in" moment.

### CB10. The phone top bar spends its centre on the logo; who is signed in is invisible
- **Severity:** should
- **Screen:** phone top bar
- **What is wrong**
  - "ARGIVA" in 13 px mono takes the centre of the most valuable strip.
  - The signed-in person appears nowhere on the phone; it is two taps away under More → You.
  - The audit's loophole list covers "session left open on a shared phone": staff hand the shop phone around, and nothing shows whose account is open.
- **Fix:** replace the centred brand with the screen title, left-aligned after the search button, in Archivo SemiExpanded 17 px. Put the user's initials in a 32 px clipped-corner box at the right, before "?", opening the You sheet. Drop "ARGIVA" from the phone bar; the rail keeps it on the computer.
- **Expected effect:** a glance at the bar answers "where am I" and "whose account is this", and the shared-phone risk is visible.

### CB11. Preview runs inside the admin, with the bottom bar still showing
- **Severity:** should
- **Screen:** Preview (`phone-6-preview.png`)
- **What is wrong**
  - The brief (1.4) says Preview opens the shop page in a new tab. The mock renders it in the admin frame with the admin top bar, the bottom bar (Add, Prices badge) and a "Saved as draft." toast.
  - A customer page with admin nav under it blurs "is this the shop or the admin?", which is the point of Preview.
  - It also shows "0 in stock" for a draft saved with the quantity left empty (see CB14).
- **Fix:** render Preview full-bleed with no admin top bar, bottom bar or toasts. Keep only the fixed band "Preview. Customers cannot see this yet." with a **Close preview** button inside the band, on the right, at least 44 px. In the real build this is the new tab.
- **Expected effect:** Preview looks exactly like what a customer would see, and admin controls are never confused with shop controls.

### CB12. Practice and Preview share the eye icon
- **Severity:** should
- **Screens:** rail (`computer-2-today-owner.png`, "Practice" with an eye), product header Preview (eye)
- **What is wrong:** one icon means two opposite things, "see what customers see" and "a safe copy customers never see". That is exactly the confusion Practice has to prevent.
- **Fix:** give Practice the Phosphor `Flask` icon (or `GraduationCap`), and keep the eye for Preview only. The practice band could also carry the hatch as a 6 px strip at its bottom edge, so band and frame read as one system.
- **Expected effect:** the icons stop competing, and Practice gets its own visual cue that stays with it everywhere.

### CB13. "Needs you" holds rows that do not need this person
- **Severity:** should
- **Screen:** Today: Owner (`phone-2-today-owner.png`) and Manager (`phone-10-manager.png`)
- **What is wrong**
  - The Owner sees "1 sent back, with Ravi". It is Ravi's job, and "with Ravi" is ambiguous (waiting for Ravi? sent by Ravi?). The brief says none for the Owner; NOTES.md admits the row was added only to reach 6 rows.
  - The Manager sees "2 waiting for approval". He can do nothing about it, but it takes the second-highest slot.
  - Both break the principle that every row in "Needs you" is a job for you.
- **Fix**
  - Owner: remove the row.
  - Manager: move "2 waiting for approval" to the "At a glance" line, as "2 sent for approval · 142 live · 9 drafts".
  - Keep "1 sent back" first, in red, which is already right.
- **Expected effect:** every row is something the reader can act on now, and the list stays short.

### CB14. Quick add accepts an empty quantity and an empty "More details"
- **Severity:** should
- **Screen:** Quick add (`phone-4-quickadd.png`, `computer-4-quickadd.png`)
- **What is wrong**
  - Quantity left blank saves 0 pieces silently (the Preview then shows "0 in stock").
  - "More details" is plain bold text with no chevron or "+", so it does not look tappable.
  - The disabled "Save and publish" (grey `#E3E4E0` fill, steel text, no border) looks almost the same as the secondary "Save as draft" next to it.
- **Fix**
  - Default Quantity to 1, and use `inputmode="numeric"` with a −/+ stepper (44 px each).
  - Make "More details" a `<details><summary>` row with a chevron that rotates, labelled "More details (optional)".
  - Disabled primary: `background:var(--surface); border:1.5px dashed var(--field); color:var(--ink-soft)`, with the reason kept beside it.
- **Expected effect:** fewer silent zero-stock products, the optional fields can be found, and the disabled state is plainly disabled.

### CB15. The Ready-to-publish bar wraps to 3 lines on a phone and repeats itself
- **Severity:** should
- **Screen:** product page (`phone-5-product.png`)
- **What is wrong**
  - The phone bar says "Missing: photo", then "Add photo to publish.", then a Publish button on its own line, with Preview at the right.
  - It takes about 130 px plus the 64 px bottom bar, leaving about half the screen for the product.
  - Publish, the main action, sits bottom-left and is disabled, while Preview, the secondary action, takes the thumb-friendly right side.
- **Fix:** one line, laid out as `[Missing: photo ›]` (a link that scrolls to Photos) on the left, then `[Preview]` and `[Publish]` (primary) on the right. Put the reason in the Publish button's `aria-describedby` only, because the "Missing" link already says it visibly. Use `flex-wrap:nowrap`, and below 360 px, collapse Preview into an icon-and-label button of 44 px.
- **Expected effect:** the sticky bar shrinks to about 56 px, and the main action sits under the right thumb.

### CB16. The walk script's screenshots hide the phone's bottom bar, sticky bars and toasts
- **Severity:** should (tooling)
- **Files:** `src/walk.mjs` and every `phone-*.png` taken at the top of the page
- **What is wrong**
  - The phone run uses a 1000 x 950 window, and the frame starts about 220 px down. So the bottom bar, "Approve all shown" and the toasts never appear in `phone-2`, `phone-3`, `phone-10` to `phone-14`.
  - Shots are also taken mid-animation (half-transparent sheets in `phone-7-search.png` and `phone-8-more.png`).
  - This is how CB2 and the toast collision in CB4 escaped the build check.
- **Fix**
  - Use `run('phone', 1000, 1150)`, and take `f.screenshot()` (the frame) rather than `pg.screenshot()`.
  - Call `await pg.waitForTimeout(400)` before each shot.
  - Add capture states for the Products list and the More sheet after the slide.
- **Expected effect:** the screenshots the owner and the reviewers see match what a phone actually shows.

### CB17. Skeleton forced on every visit to Today, including in Practice
- **Severity:** could
- **Screen:** Today (`phone-1-skeleton.png`, `phone-9-practice.png`, `computer-9-practice.png`)
- **What is wrong:** the brief asks the mock to show the skeleton for 700 ms. Seeing grey bars every time you tap Today makes the admin feel slow, which is the owner's first pain. The Practice capture shows only skeleton.
- **Fix:** in the build, show the skeleton only if data takes longer than 300 ms, and keep the last data on revisits (stale-while-revalidate). In the mock, show the skeleton on the first visit only, plus a "Show loading" control-strip toggle.
- **Expected effect:** Today feels instant on return, which is the main fix for the "pages load slowly" perception.

### CB18. Status words on approvals grow past the fixed set of 5
- **Severity:** could
- **Screen:** Approvals
- **What is wrong:** `app.js` reuses the LIVE stamp to say "APPROVED" and the PROBLEM stamp to say "SENT BACK". Stamps then carry 7 words across 5 colours, and green "APPROVED" reads as LIVE (CB3 makes it literally true).
- **Fix:** a decided request is not a product status. Show it as a plain line in steel, "Approved by you · 10:44" or "Sent back · 10:44", with a small check or return icon and no stamp. Send back should also open a one-line "Reason (optional)" field, so Ravi knows what to fix.
- **Expected effect:** stamps keep their one-meaning-each rule, and sent-back items arrive with a reason.

### CB19. Brand-new shop shows "Copy last product" and "Shop open"
- **Severity:** could
- **Screen:** Today, brand-new shop (`computer-12-brandnew.png`)
- **What is wrong**
  - "Copy last product" appears when there are no products.
  - "Shop open" is shown with no products and no explanation (open to whom? can I close it?).
- **Fix**
  - Hide Copy last product when there are no products.
  - Make the shop state a stamp-styled link: "Shop open" opens Settings at the shop-status section. With no live products, show "Shop has no products yet".
- **Expected effect:** no dead buttons, and the state line means something.

### CB20. On the computer, Today leaves the right column mostly empty and repeats Add
- **Severity:** could
- **Screen:** `computer-2-today-owner.png`
- **What is wrong**
  - The right column holds 3 recent rows and a second "Add product" button (the top bar already has one).
  - The lower half of the screen is empty, while the Needs-you list is capped at half width.
- **Fix**
  - On the computer, drop the duplicate Add product from Quick actions and keep "Copy last product".
  - Fill the right column with the first 5 rows of the top Needs-you item, inline. For example, the 3 approvals with Approve and Send back, so the owner can clear them without leaving Today.
- **Expected effect:** the computer layout earns its width, and the most common task takes one less screen.

---

## What works, keep it

- **One ranked "Needs you" list** with big numbers, short verbs and zero rows hidden (`phone-2-today-owner.png`). It is 6 rows, fits the brief's 4-above-the-fold check, and reads top to bottom with no scanning.
- **Manager's "1 sent back"** listed first in the problem colour, with the word as well as the colour (`phone-10-manager.png`).
- **The bottom bar.** Five labelled slots, a filled **Add** in the thumb's centre, badges on Today and Prices, and the 4-slot Catalog Editor version (`phone-11-editor.png`).
- **The stamp design itself**, when it renders (`phone-14-components.png` and the table after the CB1 fix): crisp, unique to the trade, colour plus word, and clearly 5 distinct states.
- **Practice frame**: a graphite band with bench-light text and an Exit button, a hatched bench and a dashed bezel (`phone-9-practice.png`). Even a cropped screenshot shows Practice.
- **The focus ring**: 2 px graphite with a 6 px bench-light halo (`phone-4-quickadd.png`, `phone-14-components.png`). It is visible on any background, and the keyboard walk passes.
- **Quick add**: 5 fields, a disabled Publish with a stated reason ("Add a photo to publish."), and "Save as draft" always available.
- **Search** puts codes first, under a "CODES" group label (`phone-7-search.png`, `computer-7-search.png`).
- **Wording.** No greeting, no filler. "Nothing waiting.", "drafts missing something" and "Send back" are plain shop language. No "By piece / By count", no "Calculator".
- **Discipline.** No gradients except the hard-stop hatch, no shadows on panels, 2 px radii, `prefers-reduced-motion` honoured globally, the ₹ glyph loaded from both fonts with a system fallback, and a "SAMPLE DATA, made up" ribbon on every screen.
- **Undo after Approve and Publish** rather than confirm screens. Keep this for single actions; only Approve all needs a summary (CB4).

---

## Decisions for the owner

1. **Does "Waiting" mean hidden from customers?**
   - **The problem.** A product can be live in the shop and have a price change waiting at the same time. One stamp cannot say both.
   - **Recommendation.** The stamp shows only what customers see (LIVE, DRAFT, NEEDS PRICE, PROBLEM). A pending change shows as a second, smaller line, "New price waiting: ₹1,290", and keeps the old price live until approved.
   - This also settles CB3.
2. **How safe should "Approve all" be?**
   - **Option a:** a summary sheet plus one tap (recommended).
   - **Option b:** no "Approve all" at all; one by one.
   - **Option c:** as now, with Undo only.
3. **How much hallmark on Today?**
   - **Option a:** stamped count boxes coloured by urgency, plus the notched title rule (CB8, recommended; it passes the cover-the-logo test).
   - **Option b:** keep Today plain and let only status stamps carry the look.
