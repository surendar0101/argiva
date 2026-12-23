# Round 3 spec: adding and editing a product (two options to compare)

Date: 2026-12-19. Author: staff UX review. Status: **spec for the mock build; nothing built yet.** No product code is touched by this round.

Inputs read: [brainstorm plan](../../brainstorm-plan.md) (section 8 loopholes, section 9 RFID), [audit](../../audit/README.md), [b-ux.md](../../audit/b-ux.md), [a-loopholes.md](../../audit/a-loopholes.md), [design brief section 4](../round-1-2/design-brief.md), [look spec](../round-1-2/look-spec.md), [Hallmark review](../round-1-2/review-hallmark.md), [build notes](../round-1-2/src/NOTES.md). The real rules come from the current code: `packages/domain/src/publishing.ts`, `permissions.ts`, `products.ts`; `apps/web/src/components/admin/products/*`; `apps/web/src/server/admin/products.ts`; `apps/web/src/lib/photo-files.ts`.

The look is the merged **Hallmark** look, light and dark (`data-look="h"`, `data-mode`). It uses the Round 1-2 tokens and components only. No new colours are added. If a new component needs a colour, it takes an existing token.

---

## 0. Rules from the code that the mocks must respect

These are facts, not proposals. A mock that breaks one of them is wrong.

| Rule | Source |
|---|---|
| **To publish, a product needs:** a name, a product code, a shop category, at least one product photo (a photo of a single piece does not count), silver composition, a description, care instructions, and something to sell (count products: at least one size with an approved price; piece products: at least one available piece). | `publishing.ts:34-44` |
| **Silver composition** means a silver category for "work out the price" products, or purity plus finish for "type the price" products. | `publishing.ts:38` |
| Purity choices: 92.5, 80, 60, other. Finish choices: plain, oxidised, rose gold. | `db/schema.ts:187,190` |
| **Up to 5 photos** per product (and per piece), 10 MB each, 40 megapixels at most. Files are checked by their bytes, turned into WebP, and the hidden data is removed. 30 uploads per 10 minutes. The first photo is the main one. | `lib/photo-files.ts:5-22`, `photo-uploads.ts` |
| **Roles.** The Owner applies price changes. A Manager's price changes become requests that wait for the Owner. A Catalog Editor cannot set prices, publish or archive, but can add products, sizes, pieces and stock. | `permissions.ts`, `changeMode()` |
| An Editor may edit the details of **drafts only**. Published products are details-locked for Editors, but stock stays editable. | `products.ts:91-101` (`mayEditDetails`) |
| **Only the Owner clears a saved price.** | `mayClearPrice`, `pieces.ts`, `stock.ts` |
| How count is kept and how the price is set **lock** once there are pieces, or a size with stock or a price. | `products.ts:103-107` (`structureLocked`) |
| A size with stock or pieces cannot be unticked. Piece codes are never reused. | audit "Checked and fine" |
| **Every write carries `expectedVersion`.** A stale version is refused. | audit "Integrity" |
| **Copy** makes a new draft with the same details, silver, sizes (with weights) and charge changes, under a new code. Prices, quantities, pieces and photos are not copied. Copy is refused while the shop or silver category is switched off. Copy has **no double-tap guard** today (A14). | `products.ts:293-325` |
| **Archive** sets aside waiting prices and offers. An archived product comes back **as a draft**. Nothing is ever deleted. | `products.ts:345-362` |
| Length limits: names 80, product text 4000, notes 500, quantity 100000, 100 pieces at once. Control characters are refused. | audit "Inputs" |

**A gap the brief missed.** Design brief section 4 says Quick add reaches "Save and publish" with 5 entries (name, category, photo, price, quantity). Under the rules above that is **not possible**: silver composition, a description and care instructions are also required. This spec offers two honest ways through, and the owner chooses (decision D2):
- **D2a (default in the mocks):** Quick add also asks for Silver (one choice), Description (2 lines) and Care. Care is filled in from the last product in the same shop category and is shown so it can be checked.
- **D2b:** Quick add only saves a draft, with "Save and add details". Publishing happens from the product page.

---

## 1. Shared wording (both options)

Plain English, sentence case, no jargon. The current labels are replaced as follows:

| Today (code) | Mocks say |
|---|---|
| How you keep count: By piece / By count | **"Are the pieces different?"** with the answers **"All the same: one price per size"** and **"Each one is different: its own weight and code"** |
| How the price is set: Piece rate / Calculator | **"Price"** with the answers **"I type the price"** and **"Work it out from the weight"** |
| Silver category / Purity / Purity checked / Finish / Composition label | **"Silver"**: one picker of the shop's silver types, for example "92.5% plain". Picking one fills in purity and finish. "Purity tested (I have proof)" sits under More details. |
| Shop category | **"Category"** |
| Product code (+ Suggest a code) | **"Code"**, filled in at once (for example `ANK-0144`) and editable. There is no Suggest button. |
| Size list | **"Sizes"**, with "One size" as the default chip |
| Stock / quantity | **"How many"** (phone: "6 pcs"; computer table: the number only, see fix L3) |
| Save price (Manager) | **"Send for approval"** |
| Price in use / before GST | **"Price now"**. GST wording follows the settings. No "before GST" unless GST is on. |
| Check and publish | **"Ready to publish"** bar (Option 1) / **"Check"** step (Option 2) |

Stamp words stay as fixed in Round 2: LIVE, DRAFT, NEEDS PRICE, WAITING, PROBLEM. The words "By piece", "By count", "Calculator", "Piece rate" and "Composition" must never appear in either mock. The walk checks this.

Per-field hint sentences are removed. A small "?" opens a one-paragraph sheet where the reason matters: Silver, Price, "Are the pieces different?", Code.

---

## 2. Option 1: Quick add, then one product page with sections and autosave (recommended)

### 2.1 Quick add (sheet; full screen on a phone, a 560 px right sheet on a computer)

Opened from: the bottom-bar **+ Add**, the top-bar **+ Add product**, Today's "Copy last product", and the Products header.

Fields, in order (R = required to publish, O = optional, A = filled in for you):

| # | Field | R/O | Control | Notes |
|---|---|---|---|---|
| 1 | Photo | R | Tile row: **Take photo** (camera, `capture="environment"`) and **Choose** (files). Up to 5. | The first photo is the main one. "Photo" is a sentence-case label (fix L4). A **"How to take a good photo"** link opens the photo guide (2.6). |
| 2 | Name | R | Text, 80 max | Autofocus on a computer only (on a phone, autofocus would open the keyboard over the camera). |
| 3 | Category | R | Native select | Picking one fills in **Code** (A) at once. |
| 4 | Code | A/R | Text, monospace | Pre-filled, so tapping is optional. Shows "Taken" at once if it clashes. |
| 5 | Silver | R | Select of silver types ("92.5% plain", "80% oxidised" …) | Remembers the last choice used for this category. |
| 6 | Price | R (Owner) | ₹ field, `inputmode="decimal"` | Hidden for an Editor (2.9). For a Manager, the label is "Price (sent for approval)". "Work it out from the weight" is under More details: picking it shows Weight and a **Use ₹1,240** button. |
| 7 | How many | R | Stepper, default 1 | One size. The **Sizes** chip row ("One size" by default) opens the size table (2.4) inside the sheet. |
| 8 | Description | R | 2-line textarea, 4000 max | Only with D2a. |
| 9 | Care | R | 2-line textarea | Only with D2a. Pre-filled from the last product in this category, with the note "From Toe ring pair. Check it." |
| - | More details | O | Link | Opens the full product page after saving as a draft. |
| - | Scan slot | future | Hidden (`data-future="scan"`) | "Scan or type a code" field plus a **Scan** button, above Name (section 6). |

**Foot (pinned):** **Save as draft** (secondary) and **Save and publish** (primary). The primary is disabled and dashed while anything is missing, and the reason sits beside it ("Add a photo and a price"). For a Manager the primary reads **"Save and send price"**; for an Editor, **"Save draft"** is the only button.

**Save and publish is one deliberate tap.** It saves, sends the price (Owner: the price is applied) and publishes. It shows an Undo toast for 10 s ("Published Toe ring pair. Undo"), not a confirm screen. Undo unpublishes it back to a draft and keeps everything else.

**Closing with typed input:** a sheet asks "Keep this as a draft?" with **Keep draft**, **Discard** and **Keep editing**. Nothing is lost silently.

### 2.2 Product page layout

- **Phone (390).** Sticky header: back, name (truncated), stamp, "…" menu. Sections stack: **Photos, Basics, Sizes and stock, Price, More details**. A jump strip of section names scrolls sideways under the header, and each name carries a tick or a dot. The **Ready to publish** bar is sticky at the bottom, above the bottom bar.
- **Computer (1280).** Rail plus content. The header row holds the name, stamp, **Preview** and "…". There are two columns: on the left, Photos above Basics; on the right, Sizes and stock, Price and More details. A 72 px Ready bar spans the content column at the bottom.

| Section | Fields | R/O | Saves |
|---|---|---|---|
| Photos | 1 to 5 tiles. Drag to reorder (with Move earlier / Move later in each tile's "…" for keyboard and screen reader). Each tile has Replace, Remove (Undo), and a description for screen readers, pre-filled as "Toe ring pair, photo 2" and editable. Piece photos sit on each piece row, not here. | R (1 product photo) | Autosave on upload and on reorder |
| Basics | Name, Category, Code, Silver, Description, Care | All R | Autosave per field |
| Sizes and stock | "Are the pieces different?" (locked once there is stock, with "?" saying why). Then the size table (2.4) or the piece table (2.5). | R | Stock and size ticks: one **Save** for the table |
| Price | Price per size, or per piece. **Save price**, or **Send for approval** for a Manager. A waiting request shows as a `.pend` line: "₹2,050 waiting for Asha". Owner only: **Clear price** in the row "…". | R | **Never autosaved** |
| More details (closed) | Price: "I type the price" / "Work it out from the weight" (with Weight per size and **Use suggested**). Sold as a pair, Occasions, Styles, Return eligibility, Dimensions, Shipping weight, Package note, Search title, Search description, Low-stock limit, Show the weight, Say the price is per pair, Charge lines shown, Purity tested. Offers ("Offer price") sit here too, as one row per size, and are saved with Save price. | O | Autosave per field (offers with the price) |

Count of controls shown by default: 9 (Option 1 page, closed More details) against 22 to 30+ today.

### 2.3 Autosave rules

1. **What autosaves:** text fields 800 ms after typing stops, or on blur; choices, ticks and photo order at once.
2. **What never autosaves:** prices and offers, which use Save price or Send for approval; Publish, Unpublish, Archive, Copy; clearing a price; the "Are the pieces different?" switch, which asks first because it locks; and stock, which uses the table's one Save (it changes what customers can buy).
3. **Saved tick.** A `check` icon and "Saved" sit by the section title for 2 s, then a quiet "Saved 10:42". The page header reads "All changes saved", "Saving…" or "1 change not saved". Screen readers hear this through `role=status`, polite.
4. **Field states:** idle, editing, saving (a small spinner in the field end, the field stays editable), saved (tick), failed (a 2 px `--problem` border plus "Not saved. Try again", the typed value kept), conflict (2.7).
5. **Failure.** Saving retries 3 times (1 s, 3 s, 9 s), then shows the failed state plus a toast: "Could not save Description. Your text is kept. Try again". A failed field never reverts.
6. **Offline or slow network.** A band under the header: "You are offline. Changes are kept on this phone and saved when you are back." Changes queue in the browser (IndexedDB), in order, each with its base version. Prices cannot queue: Save price is disabled with the reason "Needs a connection". Photo uploads wait per tile ("Waiting for network", with Retry). On a slow network a field shows "Saving…" after 400 ms, and after 8 s it shows "Still saving…".
7. **Sign-in ended mid-edit (A9).** The save gets a "sign-in ended" answer, not a redirect. A sheet says "Your sign-in ended. Your 3 changes are kept." with **Sign in again**, which opens in a sheet or new tab and keeps the page. After sign-in the queue is sent with its versions, and conflicts follow 2.7. The kept changes are tied to the person's id. They are never restored for a different person (a shared shop phone) and are wiped on sign-out and on "forget this browser".
8. **Rate.** At most one write per field in flight. Later edits to the same field replace the queued one.

### 2.4 Sizes and stock table (count products), one Save

Columns: tick | Size | How many | Weight (only with "Work it out") | Price | Price now / waiting.
- Phone: each size is a 64 px row with the tick, size and "6 pcs". Tapping a row opens it inline with the How many stepper and the Price field. There is a sticky table foot.
- Computer: a real table, 40 px cells, 44 px hit areas, a sticky header with the 1.5 px ink rule.
- **"Same price for all ticked"** (one field above the table) fills the Price column.
- **One Save** for the whole table: "Save 4 sizes" (Owner), or "Save stock and send 4 prices" (Manager). The count is in the label. Rows with an error stay open with the reason, and the rest save. The result toast says "Saved 3. RNG size 9: price too low".
- **Locked rows:** a size with stock or pieces has its tick disabled, with "Has stock" beside it.
- Unsaved table edits show "2 rows changed" in the foot. The unsaved guard (2.10) covers the table in both options.

### 2.5 Piece table ("Each one is different")

- **Add pieces:** pick a size, then type the weights separated by commas ("4.2, 4.5, 3.9"). A live read-back shows "3 pieces: 4.2 g, 4.5 g, 3.9 g". Or type "How many" without weights. One **Add 3 pieces**. 100 at most.
- **Rows:** piece code (mono), weight, price, state (stamp: NEEDS PRICE, LIVE; sold is shown as a struck-through code with "Sold"), and photos (up to 5 per piece).
- **Price:** "Same price for all new pieces" or per row. One Save price. Owner: Clear price in the row "…". Manager: Send for approval.
- **Row "…":** Mark sold, Withdraw, Weight, Photos, and the future Tag slot (section 6).

### 2.6 Photo step and photo guide

- **Upload.** Starts on pick, with no extra tap. Each tile shows its progress. The guide row reads "1 of 5".
- **Reorder.** Drag (pointer) or Move earlier / Move later (keyboard). A MAIN marker (a `.stamp`-style label in `--ink`, not a new tone) sits on the first photo.
- **Camera.** On a phone, **Take photo** opens the rear camera. After each shot, the tile row stays, with "Take another" until 5.
- **Refusals in plain words:** "This file is not a photo (JPEG, PNG, WebP or HEIC)", "Too big: 14 MB. The limit is 10 MB", "5 photos already. Remove one to add another", "Too many uploads. Wait 4 minutes".
- **Mock only (review B10):** the "Add a sample photo (mock only)" link adds a made-up photo so a walk can run without a camera. It is not a feature and must not be built.
- **Photo guide (a new idea for the owner, D5).** A sheet with three panels, each with a line drawing in `--ink` (no stock photos): **Plain background** ("White paper or cloth"), **Daylight** ("By a window, no flash"), **Something for size** ("A coin beside it shows how big it is"). There is a "Do not show again" tick, stored per device. It is shown automatically only the first time **Take photo** is used, and from the link after that.
- The upload rate limit, file type and size checks stay on the server. The mock shows the messages only.

### 2.7 Conflict sheet (two people editing)

The trigger is **field-level**: it shows only when the other person changed **the same field** after my base version. Edits to different fields merge quietly, and the page shows a one-line note "Ravi changed Care 2 min ago" with **Show**.

This needs a small server change: the save sends the field's base value or version, and the server compares per field. Today the whole product's version is compared, which would make autosave clash on every field (build note B1).

Sheet (`.sheet`, title "Ravi changed this 2 min ago"):
- Field name, then two blocks side by side on a computer, stacked on a phone. **Yours** shows my text. **Theirs (Ravi, 10:40)** shows their text. Words that differ are underlined, not shown by colour alone.
- Buttons: **Keep mine** (saves my value against their version), **Use theirs** (drops mine) and **Copy mine** (copies my text to the clipboard first, so nothing is lost).
- **Prices never merge quietly.** A price conflict always shows the sheet, and Keep mine is just another Save price (or Send for approval).
- If the product was **published, archived or deleted** meanwhile, there is no merge: "Asha archived this at 10:41. Your 2 changes are kept on this page." with Copy and Close.

### 2.8 Ready to publish bar (sticky)

- **Missing:** "Missing: photo, care, price" as links (underlined, 44 px tall hit area). Each link scrolls to the exact field, opens More details if needed, focuses the field, and flashes the section title with the `--mark` bar for 600 ms (off under reduced motion). The words come from `missingForPublishing`, rewritten without "(step N)".
- **Ready:** "Ready to publish", with **Preview** (outlined) and **Publish** (primary). On a phone only the bar has Preview; the header does not (fix L2). The computer keeps both.
- **Published:** "Live since 10:42", with **Preview** and **Unpublish** in "…". The bar shrinks to 48 px.
- **Live product with a waiting price:** the LIVE stamp plus the `.pend` line "₹2,050 waiting for Asha" (fix L1).
- **Manager:** Publish is allowed once a price is approved. Before that the bar says "Waiting for Asha to approve the price" and links to Sent for approval.
- **Editor:** no Publish button. The bar lists what is missing, and if only the price is missing it says "Ready for a price. Asha or Ravi sets it." Price is shown as text, not a link.
- **Publish result:** an Undo toast for 10 s.

### 2.9 Roles: what each sees and may do

| Thing | Owner (Asha) | Manager (Ravi) | Catalog Editor (Meena) |
|---|---|---|---|
| Quick add | All fields, Save and publish | All fields. The price is sent for approval. "Save and send price" | No Price field. Only "Save draft" |
| Basics on a draft | Edit | Edit | Edit |
| Basics on a live product | Edit (autosave) | Edit (autosave) | Read only, with a lock and "Live products are changed by Asha or Ravi" |
| Photos | Edit | Edit | Drafts: edit. Live: read only |
| Sizes, pieces, stock | Edit, one Save | Edit, one Save | Edit, one Save (on live products too) |
| Price | Save price, Clear price | **Send for approval**. Sees "Waiting for Asha" lines. Cannot clear | Not shown. The section reads "Price is set by Asha or Ravi" |
| Offers | Save | Sent for approval | Not shown |
| Publish / Unpublish / Archive | Yes | Yes (once the price is approved) | No |
| Copy | Yes | Yes | Yes (makes a draft; no prices are copied anyway) |
| Preview as customer | Yes | Yes | Yes |
| Conflict sheet | Yes | Yes | Yes (fields they may edit) |

Hiding a control never replaces the server check. The mock's role switch must show the same page three ways.

### 2.10 "…" menu: Copy, Archive, Preview

- **Copy product.** A sheet titled "Copy Toe ring pair?" lists what is copied (details, silver, sizes and weights, charge changes) and what is not (photos, prices, how many, pieces). Then **Make a copy**. **Double-tap guard (A14):** the button turns into "Copying…" and is disabled at the first tap, and the request carries a one-time token made when the sheet opens. The server makes one copy per token, and a repeat returns the same copy. The copy opens with its new code and a toast "Copied as RNG-0013".
- **Archive.** No confirm sheet. The toast says "Archived Toe ring pair. Undo" for 10 s. If waiting prices or offers were set aside, the toast says so: "2 waiting prices set aside". Undo restores the product's state before archiving (a live product goes back to live if it still meets every publish rule). This is **a server change**: today an archived product comes back as a draft (build note B2). Set-aside prices do not come back, and the toast says "They need sending again". After 10 s, restore is in the "…" menu of the archived product ("Bring back as a draft").
- **Preview as customer.** It opens the real shop page in a new tab with the band "Preview. Customers cannot see this yet." (or "Preview. This product is live: customers see this page now."). The page is `noindex`, not cached publicly, and not in the sitemap (plan section 8). The mock reuses the Round 2 preview screen.

### 2.11 Unsaved-changes guard (Option 1)

Autosave makes the guard rare. It shows only for things that never autosave: an unsaved price, an unsaved table, or a queued change while offline. It appears on back, on menu taps and on tab close (`beforeunload`). The sheet reads "2 prices not saved" with **Save prices**, **Leave without saving** and **Stay**.

---

## 3. Option 2: short steps (Photo, Basics, Price and stock, Check)

The steps are client-side steps in **one route** (no page reload between steps), so both options start from the same speed. The step bar sits at the top, 4 numbered segments with words: done ones carry a tick, the current one the `--mark` bar.

| Step | Fields (R/O) | Button |
|---|---|---|
| 1 Photo | Photos 1 to 5 (R), Take photo, Choose, photo guide link. The upload starts on pick | **Next** (photos are already saved) |
| 2 Basics | Name R, Category R, Code A, Silver R, Description R, Care R (pre-filled as 2.1), "Are the pieces different?" (default "All the same"), More details (closed, the same list as 2.2) | **Save and next** |
| 3 Price and stock | Sizes chip row; the size table (2.4) or the piece table (2.5); Price per row (Owner), Send for approval (Manager), hidden (Editor) | **Save and next** (Manager: "Send and next"; Editor: "Save and next", stock only) |
| 4 Check | A summary card per step, each with **Change** (jumps to that step). Missing items as links to the step and field. **Preview** and **Publish** | **Publish** (Editor: none; "Ready for a price") |

- **No autosave in Option 2.** Each step saves with its button. This is the simpler mental model, and it is what the owner compares against Option 1.
- **Unsaved-changes guard (required in Option 2).** Leaving a step with changes (Back, another step, the menu, closing the tab) opens the sheet: "You changed 2 things on this step." with **Save and go**, **Discard** and **Stay**. Save and go saves first and only moves on success.
- **Editing an existing product** opens on **Check** (the summary), not step 1. Change jumps to a step.
- **Session expiry, offline and conflict:** the same rules as 2.3 points 6 and 7 and 2.7, applied when a step is saved. Offline: Save and next becomes "Save when back online" and the step keeps its fields in the browser.
- **Copy, Archive, Preview:** in the "…" menu on every step, as 2.10. Preview is also on Check.
- **Roles:** as 2.9. An Editor's step 3 shows stock only. An Editor's step 4 has no Publish.

---

## 4. Screens and states to mock

Every screen is built for **phone 390 × 844** and **computer 1280 × 800**, in **light and dark**: 4 shots each, named `r3-<opt>-<mode>-<frame>-<id>.png`. The mock has a control strip with: Option 1 / Option 2, Role (Asha / Ravi / Meena), Mode, Practice on/off, Network (Online / Slow / Offline), "Sign-in ends now", "Ravi edits this now", "Show loading", and "Show future: Scan slot".

### Option 1 (prefix `o1`)

| id | Screen / state |
|---|---|
| o1-01 | Quick add, empty, Owner (shows the camera tile first) |
| o1-02 | Quick add, filled, ready: Save and publish enabled |
| o1-03 | Quick add, missing items: dashed primary plus the reason |
| o1-04 | Quick add with Sizes open: 4 sizes ticked, "Same price for all" |
| o1-05 | Quick add, Manager ("Save and send price") and Editor (no Price) |
| o1-06 | Quick add close guard sheet |
| o1-07 | Photo guide sheet (3 panels) |
| o1-08 | Photos: uploading 2 of 3, one refused (too big), one waiting for network |
| o1-09 | Product page, draft, Owner, missing 2: Ready bar with links |
| o1-10 | Missing-link jump: the field focused and the section flashed |
| o1-11 | Product page, ready: Preview plus Publish |
| o1-12 | Published plus Undo toast |
| o1-13 | Live product with a waiting price (LIVE plus `.pend`) |
| o1-14 | Autosave: saving, the Saved tick, and the header "All changes saved" |
| o1-15 | Autosave failed on a field (kept text, Try again) |
| o1-16 | Offline band plus queued changes plus Save price disabled |
| o1-17 | Sign-in ended sheet, then the restored banner after sign-in |
| o1-18 | Conflict sheet, text field (Yours / Theirs, Keep mine / Use theirs / Copy mine) |
| o1-19 | Conflict on a price; "archived meanwhile" variant |
| o1-20 | Sizes and stock table, 4 sizes, one Save, a row error, a locked row |
| o1-21 | Piece table: add by weights read-back, rows, Mark sold |
| o1-22 | Manager view: Send for approval, waiting lines, Publish blocked |
| o1-23 | Editor view: draft (editable, no price) and live (read only, stock editable) |
| o1-24 | "…" menu; Copy sheet plus "Copying…" state |
| o1-25 | Archive toast with "2 waiting prices set aside", then Undo |
| o1-26 | Preview from the product page (both band wordings) |
| o1-27 | Practice mode: Quick add plus product page with the band and hatch |
| o1-28 | Loading skeleton for the product page (sections as 14 px bars, stamp placeholders) |
| o1-29 | Error states: product not found, could not load Price section (the other sections still work), no categories yet (link to Categories) |
| o1-30 | Unsaved price guard sheet |
| o1-31 | More details open |

### Option 2 (prefix `o2`)

| id | Screen / state |
|---|---|
| o2-01 | Step 1 Photo, empty, with the guide link |
| o2-02 | Step 1 with 3 photos, reorder |
| o2-03 | Step 2 Basics, filled; More details closed |
| o2-04 | Step 2 with a field error after Save and next |
| o2-05 | Step 3 Price and stock, one size |
| o2-06 | Step 3, 4 sizes table, "Same price for all" |
| o2-07 | Step 3 pieces |
| o2-08 | Step 4 Check, missing items as links |
| o2-09 | Step 4 Check, ready: Preview plus Publish |
| o2-10 | Published plus Undo toast |
| o2-11 | Unsaved-changes guard on leaving a step |
| o2-12 | Editing an existing product: opens on Check with Change links |
| o2-13 | Manager step 3 and step 4 (waiting for approval) |
| o2-14 | Editor step 3 (stock only) and step 4 (no Publish) |
| o2-15 | Offline on Save and next; sign-in ended on Save and next |
| o2-16 | Conflict sheet on Save and next |
| o2-17 | Practice mode on a step |
| o2-18 | Loading skeleton for a step; error state |
| o2-19 | Copy (double-tap guard), Archive (Undo) from "…" |

Empty states: a brand-new shop with no categories (Quick add shows "Add a category first", linking to Categories for the Owner; for others "Ask Asha to add a category"), no silver types, no size lists ("One size" only, with a link "Make a size list" for those who may), and a product with no photos (a dashed tile "Add the first photo").

---

## 5. Practice mode

- The same screens, with the band "Practice. Nothing here reaches customers." and the hatch (look spec 4.9).
- Autosave, Publish, Copy and Archive write to the practice store only. Toasts say "Practice: published" so a screenshot never misleads.
- Preview in practice shows the preview band plus the practice band. It never opens the real shop.
- Uploads in practice keep the photos in the browser only. Nothing goes to R2.
- The practice queue and kept changes are separate from real ones. Leaving practice clears them, and so do sign-out and idle timeout (A19).
- **Dark practice frame (fix L5):** the bezel is `--band-fg` dashed and `--hatch-b` is about `#241E16`. Then re-run `contrast-modes.mjs`.

---

## 6. Room for RFID scan (hidden; plan section 9)

- **Quick add:** a "Scan or type a code" field plus a **Scan** button above Name, with `data-future="scan"` and hidden. Typing a known code calls `findPiece()` and shows "ANK-0142 already exists. Open it?", so nobody adds the same product twice.
- **Product page, piece table:** a **Tag** item in each row's "…" ("Add tag", "Retire tag"), hidden. Assigning a tag follows the stock permission (an Editor may).
- **Product page "…":** "Count stock by scanning", hidden.
- **Top bar (computer):** the existing Scan slot from Round 2.
- Nothing is shown unless "Show future: Scan slot" is on. The walk asserts that the slots are hidden by default.

---

## 7. Taps and fields, Home (Today) to done

This counts the Owner, a one-size count product, "I type the price", and the Quick add photo by camera (camera plus shutter = 2 taps). An "entry" is typing in a field or making a choice. Code is filled in for you. With D2a, Care is pre-filled (counted as 0 if accepted unchanged).

| Task | Today (audit) | **Option 1** | **Option 2** |
|---|---|---|---|
| (a) Simple one-size product, Home to published | about 12 taps + 10 entries, 6 page loads | **4 taps** (Add, camera, shutter, Save and publish) **+ 6 entries** (name, category, silver, price, how many, description; care pre-filled), 1 load | **7 taps** (Add, camera, shutter, Next, Save and next, Save and next, Publish) **+ 6 entries**, 1 load |
| (a) with D2b (Quick add draft only) | | 6 taps (… Save and add details, then Publish on the page) + 6 entries, 2 loads | n/a |
| (b) Product with 4 sizes | about 20 taps + 18 entries (2 extra saves per size) | **9 taps** (Add, camera, shutter, the Sizes chip, tick 4, Save and publish) **+ 10 entries** (name, category, silver, the size list, description, same price for all, 4 × how many; care is not typed). The size list is the Sizes chip tap, so it is counted in both columns (as in Option 2); distinct actions are 18, not 19. 13 entries if the prices differ | **12 taps** (Add, camera, shutter, Next, Save and next, the Sizes chip, tick 4, Save and next, Publish) **+ 10 entries** (the same, with the size list counted in both columns) |
| (c) Edit one price on an existing product | about 4 taps + 1 entry, 3 loads (Products, product, Price step) | **4 taps** (Products, open from search, price field, Save price) **+ 2 entries** (search code, price), 2 loads. From Today's "Needs price" row: 3 taps + 1 entry | **5 taps** (Products, open, Change on Price, field, Save) **+ 2 entries**, 2 loads |

Manager: the same taps, but the price waits for Asha, so (a) and (b) end as a draft with WAITING. One more Owner tap (Approve) and one Manager tap (Publish) finish it. Editor: (a) and (b) end at a draft ("Ready for a price").

---

## 8. Test script for the owner (the same product both ways)

Use the sample "Toe ring pair, 60% silver". All data is made up and shown with the ribbon. Do it once in Option 1 and once in Option 2, on the phone frame first, then the computer.

1. As **Asha**, tap **+ Add**. Take a photo. Open "How to take a good photo" and close it.
2. Type the name, pick Category "Toe rings", and check that the Code fills itself. Pick Silver "60% plain". Price 450, How many 6. Read the pre-filled Care and change one word.
3. Option 1: tap **Save and publish**, then **Undo**, then publish again from the page's Ready bar. Option 2: walk the 4 steps to **Publish**.
4. Change the Description and watch the Saved tick (Option 1). Option 2: change it and try to leave the step to see the guard.
5. Set Network to **Offline** and change Care. Check that the offline band appears and that Save price is disabled. Set it back Online and watch the change save.
6. Tap "Ravi edits this now", then change Care. Read the conflict sheet and pick **Keep mine**.
7. Tap "Sign-in ends now", change the name, sign in again and check the change was kept.
8. Add 4 sizes (7, 8, 9, 10) with "Same price for all" ₹450, and set How many 2 each. One Save.
9. Switch Role to **Ravi**: change a price, then **Send for approval**. See Publish wait. Switch to **Meena**: there is no price, and a live product is read only but stock can still change.
10. "…" menu: **Copy** (double-tap the button; only one copy is made), **Archive**, then **Undo**.
11. **Preview** from the page. Turn Practice on and repeat step 3.
12. Do it all in dark mode on the computer.

Note for each option: the time taken, anything you had to look for, and anything that surprised you.

---

## 9. Loophole checklist per screen (plan section 8)

The walk asserts what it can. The rest is checked by hand before showing the owner. In the build, the server tests cover the same lines.

| Screen | Checks |
|---|---|
| Quick add | Access: Editor sees no price; the server refuses an Editor's price even if sent. Double submit: Save and publish is disabled at the first tap and carries a one-time token. Inputs: 80-character name, control characters refused, pasted 5000-character description cut to 4000 with a message. Code clash shown at once. No categories, no silver types: empty states. Closing with input: guard. Practice: nothing real written. Scan slot hidden. |
| Photos | Wrong type, over 10 MB, over 40 MP, a 6th photo, the rate limit: plain messages. Upload fails halfway: the tile shows Retry, no orphaned photo is shown as saved, and a pending original is cleaned up by the server (A17). Offline: waits. A piece photo does not satisfy "photo". The screen-reader description is pre-filled. Reorder works by keyboard. |
| Basics (autosave) | Lost update: field-level conflict (2.7). Session expiry: kept changes tied to the person and wiped on sign-out. Failure never reverts the text. Offline queue in order, each with its version. A published product cannot lose a required field: emptying Care on a live product refuses with "A live product needs care instructions" (`lostForPublishing`). An Editor on a live product: read only, and refused on the server. |
| Sizes and stock | One Save with partial success reported per row. Cannot untick a size with stock. Quantity 0 to 100000. Two people saving stock: version conflict. The lock on "Are the pieces different?" is explained. |
| Pieces | 100 at most per add. Codes never reused. Weights read back before adding. Mark sold is not autosaved and has Undo. |
| Price | Never autosaved. Manager: always a request, never applied. Only the Owner sees Clear price. A price conflict always shows the sheet. Rounding and GST as the settings say (A12: if GST is switched on later, the out-of-date count shows). Offline: disabled. A deactivated Manager's waiting request is marked (A13). |
| Ready bar / Check | Missing list = `missingForPublishing`, never a client-only list. The server re-checks on Publish. Publish is not double-fired. Undo works within 10 s. The back button after publish shows the live state, not a stale draft form. |
| Conflict sheet | Never drops either value without a choice. Copy mine works. The archived-meanwhile case. Readable without colour (underlines). |
| Copy | A double tap makes one copy (token). Refused when the category is switched off, with the reason. The copy is a draft. Prices and stock are not copied, and the sheet says so. |
| Archive | Editor: not offered, and refused on the server. Undo restores the previous state. Set-aside prices are named. History records archive and undo with who and when. |
| Preview | `noindex`, not in the sitemap, not cached publicly. The band cannot be dismissed. It never opens the real shop in practice. |
| Option 2 steps | The guard on every way out, including the browser back button and tab close. Save and next moves on only after success. Editing opens on Check. |
| All | Keyboard only, screen reader names, 44 px targets, focus visible in both modes, reduced motion, 390 px with no sideways scroll, loading skeleton on first visit, a one-line error per failed section, an audit (History) entry for every write. |

---

## 10. Small fixes from the Hallmark review, in the same build

| id | Fix (review-hallmark.md "Larger issues") |
|---|---|
| L1 (A) | GFT-0004 in the Owner view: `status:'live'` with the `.pend` line "New price waiting: ₹2,050". PROBLEM stays only for the Manager's "Sent back" case. |
| L2 (B) | Phone product page: Preview only in the Ready bar. The computer keeps both. |
| L3 (C) | Stock: the computer table shows numbers only, with low ones in `--needs` at the same size. The phone keeps "N pcs" / "N left". |
| L4 (D) | Quick add label "PHOTO" becomes "Photo" in the field-label style. |
| L5 (E) | Dark Practice: bezel `--band-fg` dashed, `--hatch-b` about `#241E16`. Re-run contrast. |
| L6 (F) | More sheet tail counts ("Approvals 2") use the static `.badge`. |

## 11. Build notes (for the later build, not the mock)

- **B1.** Field-level conflict check: send a per-field base, and the server compares only the changed fields. Prices keep the whole-row version.
- **B2.** Undo archive restores the earlier state (live if it still passes the checks). This needs a short-lived "archived from" record.
- **B3.** A copy token (A14), and the same idea for Save and publish.
- **B4.** A "sign-in ended" answer for actions instead of a redirect (A9), plus the browser change queue keyed by person id.
- **B5.** Fill-in defaults (last silver and care per category) are read-only lookups of the last product. There is no schema change.
- **B6.** Every new behaviour also works in practice, in the same release (owner rule).

---

## 12. Recommendation

**Option 1** (Quick add, then one product page with autosave), with **D2a**.

- It is the fewest taps for the commonest job: a one-size piece is published in 4 taps and 6 entries, against about 12 and 10 today.
- Edits never get lost silently.
- Money and publishing still need deliberate taps.

Option 2 is easier to explain to a new Editor but costs 3 more taps per new product, and it needs a guard on every step.

Keep one idea from Option 2: editing opens with a summary at the top of the page (the Ready bar does this).

## 13. What the owner must decide

1. **D1. Option 1 or Option 2**, after trying both with the test script.
2. **D2. Quick add publishing:** D2a (Quick add also asks for Silver, Description and Care, with Care pre-filled) or D2b (Quick add makes a draft, and publishing happens on the page).
3. **D3. Pre-filling from the last product in the same category** (Silver and Care): yes or no? It is always shown and editable.
4. **D4. Undo for archive** brings a live product back live (needs B2), or only back as a draft as today?
5. **D5. The photo guide:** show it the first time the camera is used, only from the link, or not at all?
6. **D6. Conflicts per field** (quiet merge when different fields changed), or a sheet on any change by someone else?
7. **D7. Editors on live products:** stock only as today, or also allow photos (photos only, sent for approval)? The default is as today.


## Owner decisions, 2026-12-22

Owner chose **Option 1** (Quick add, then one product page with autosave) and delegated D2 to D7 to the agent, to be changed later on request. Agent decisions, with reasons:

| # | Decision | Reason |
|---|---|---|
| D1 | Option 1 (owner) | 4 taps vs 7 for a one-size product |
| D2 | D2a: Quick add also asks Silver, Description, Care | The real publish rules need them; keeps one visit to publish |
| D3 | Pre-fill **Care** from the last product in the same category (shown, editable). **Silver is not silently pre-filled:** it is a required choice, highlighted, one tap | Silver purity is a customer-facing claim; a wrong silent default is a trust and legal risk. Cost: at most one extra tap |
| D4 | Undo archive brings a live product back live (needs server work B2) | Least surprise: Undo restores what it was |
| D5 | Photo guide shown the first time Take photo is used, then from a link; "Do not show again" per device | Photos are the weakest part of a new catalogue; not nagging |
| D6 | Conflicts per field: quiet merge when different fields changed; the sheet only when the same field changed | Autosave would otherwise clash on every field |
| D7 | Editors on live products: stock only, as today | Photos on a live product change what customers see; revisit when asked |

Also confirmed by the owner: Preview shop area stays light in dark mode ("anything is fine").
