# Admin UX audit (code read, no servers run)

Scope: 26 admin screens (apps/web/src/app/admin) plus the components under apps/web/src/components/admin. Method: read the code and the e2e specs (apps/web/e2e/admin-products.spec.ts) for flow facts. "Words" are approximate visible words in the default state for an Owner, counted by eye from the JSX, not rendered. Paths below are relative to apps/web/src unless noted.

Severity: H = blocks an owner pain point, M = costs time or confuses, L = polish.

## Cross-cutting findings

- **No loading states at all.** `find app/admin components/admin -name loading.tsx` returns nothing. Every screen awaits all its server reads before showing anything (for example app/admin/page.tsx:23-30 runs five sequential awaits). The owner's "pages load slowly" is felt as a blank wait.
- **Home has no "Add a product" button.** app/admin/page.tsx renders guide, notices, approvals and four product lists; the only add link is app/admin/products/page.tsx:43, one screen deeper.
- **Hints everywhere.** Almost every field carries a visible hint sentence (components/admin/products/details-form.tsx:95-326). This is the "too much reading" pain. The brainstorm's "explain on demand" principle is not applied.
- **Steps are plain links, and forms are not guarded.** `PRODUCT_STEPS` (lib/product-steps.ts:2-8) are links (components/admin/products/product-shell.tsx:39-45). A grep for beforeunload/dirty in components/admin and app/admin finds nothing, so typing in a form and tapping another step loses the edits silently (Nielsen 3, 5).
- **Many small forms with a save button each.** Sizes, each quantity (sizes-form.tsx:88), each piece price (price-form.tsx:20), each piece weight, each offer. A product with 5 sizes needs 5 quantity saves and 5 price saves.
- **Good already:** tap target variable (admin.module.css `--argiva-size-tap-min`), bottom menu with safe-area padding (admin.module.css ~172), tables collapse to stacked cells under 40rem (admin.module.css:600-700), skip link (admin-shell.tsx:37), errors announced and focused (admin-form.tsx:62-68), photos upload on file pick with no extra tap (photos-upload.tsx:102-107), published-state checklist says what is missing (lib/publish-checklist.ts).
- **Possible bug to verify:** app/admin/error.tsx takes a prop named `retry`. Next's error boundary has historically passed `reset`. If `retry` is undefined at runtime, the "Try again" button throws. Check against Next 16.4.6 before relying on it.
- **Menu on phone:** 3 bottom items (Home, Products, Prices) plus "More" holding up to 7 (sections.ts:15-31). Reasonable. Sections for "Categories" and "Lists" hide behind More, yet adding a product depends on both.

## Add-a-product flow: Home to published

Common case: Owner, counted by quantity (one size, "By count"), price by calculator.

| # | Action | Taps (min) | Notes |
|---|---|---|---|
| 1 | Home: tap Products in the menu | 1 | No add button on Home |
| 2 | Products: tap "Add a product" | 1 | Text link, not a button (products/page.tsx:43) |
| 3 | Details: name, category, code (Suggest a code is a separate tap), how counted, how priced, silver category, size list, description, care | 1 save + 7-9 field edits | 22+ controls on one page (details-form.tsx), 8 section headings; 2 textareas are required before publish |
| 4 | Photos: tap Add photos, choose files | 1-2 | Auto-uploads. Then tap "Next: sizes and pieces" link (+1) |
| 5 | Sizes: tick sizes (1 per size), Save sizes | 1 + n | Then per-size quantity box + its own Save (1 per size) |
| 6 | Tap "Next: price" | 1 | |
| 7 | Price: type price, Save price (1 per size) | 1 per size | Offer forms sit under each price card |
| 8 | Tap "Next: check" | 1 | |
| 9 | Check: tap Publish | 1 | No confirm. Missing items listed as text, not links |

Total: about 12 taps plus about 10 field entries for a one-size product. Add 2 taps per extra size. Piece-tracked products: add pieces by typed weights (one form), then one price save per piece, so a 10-piece product costs 10+ more saves. Every step is a full page load.

What could merge (most to least impact):
1. **Details + sizes + stock + price on one page for the simple case** (one size, count, piece rate): name, category, price, quantity, photo. "Quick add" with a longer form hidden behind "More details". This removes about 6 taps.
2. **Move the optional fields behind "More details"**: occasions, styles, shipping weight, package note, search title, search description, low-stock limit, show-weight, per-pair, charge-line ticks (details-form.tsx:246-326). That is about 12 of 22+ controls.
3. **Derive instead of ask:** "How you keep count" and "How the price is set" could default from the category (silver category implies calculator). Suggest the product code automatically instead of a button.
4. **Save-and-next in one button** ("Save and go to photos"). Today saving and moving on are separate taps on steps 4, 6 and 8.
5. **Merge photos into details** on a phone as a first block (camera first), since a photo is the first thing an owner has.
6. **Quantity and price as a table of rows with one Save** (one tap for all sizes) instead of one form per size.
7. **Check page: inline "fix it" links** from each missing item, and put Publish at the top of the product page once nothing is missing.

## Summary table

| Screen | Words | Steps/taps for main job | Top problems | Sev |
|---|---|---|---|---|
| Home (/admin) | 150-400, grows with data | 1 to reach add | No add button; guide panel with 8 steps; up to 20 cards in 4 lists (5 each); wordy hints | H |
| Products list | 60 + cards | 1 to open a product; search = type + tap | No paging or limit on list; filters are a wrapping link row; search needs a button and full reload | M |
| Add a product (new) | 60 + form | 1 save, 8-9 fields | 22+ controls, hints on all, jargon | H |
| Product details (id) | 40 + form | edit + 1 save | Same form; locked fields explained by long text | M |
| Photos | 80-150 | 2 per batch | Per-photo alt box and move buttons verbose; piece photos section adds noise | M |
| Sizes and pieces | 90-200 | n ticks + 1 save, then n saves | One save per size quantity; per-piece cards long | H |
| Price | 150-400 | 1 save per size or piece | Offers and charges mixed with price; 3-4 intro paragraphs; one save per target | H |
| Check and publish | 80-150 | 1 tap | Missing items not links; "Copy or archive" under Publish | M |
| Prices (review/many) | 60 + table | tick + check + publish = 3-4 | Two tabs on one URL; publish needs a second confirm screen | M |
| Categories list | 40 + cards | 1 | Six facts per card; jargon (purity, finish) | L |
| Category new | 20 + form | 7 fields + charge lines | Charge lines editor is long (5 fields per charge) | M |
| Category edit | 20 + form | same | Same editor; pending-approval notice | M |
| Charge templates list | 40 | 1 | Separate screen for a rarely used thing | L |
| Template new | 15 + form | 1 + lines | Same line editor | L |
| Template edit | 30 + form | same | Same | L |
| Lists | 60 + panel | add size list: 4+ taps | Low stock, size lists, occasions, styles all on one page | M |
| History | 40 + cards | read | Filter form needs submit; "before" paging | L |
| Playground | 100+ | n/a | Hosts practice for every feature; very wide scope | M |
| Settings | 120 | 8 fields, 2 forms | Rounding and GST jargon; WhatsApp form on same page | M |
| Staff | 100 + cards | add 3 fields | Card with 5 actions and confirm steps | L |
| Help | about 1900 | read | One long page, 18 headings, no search | H |
| Sign in | 30 | 2 fields + 1 | Fine | L |
| Enter code | 40 | 1 field + 1 | "Backup code" and "6-digit code" both; fine | L |
| Enrol authenticator | 120 | QR, save codes, 1 tick, 1 code | Long for a one-time step | L |
| Change password | 40 | 3 fields | Fine | L |
| Error / not-found / catch-all | 20 each | 1 | `retry` prop may be wrong; not-found has one link only | M |

## Per-screen notes

**Home** (app/admin/page.tsx:22-82). Reads: guide, pending approvals, all products, price-review count. Words: guide panel (components/admin/guide/steps.ts, 8 steps with a title, 15-30 word text and a link each, about 250 words when open) plus up to four lists. Empty states exist ("No drafts.", home-products.tsx:93). Unavailable states exist. No loading state. Four lists named Drafts, Waiting for a price, Low stock, Published each print a hint sentence and cards with 3 facts (home-products.tsx:36-62). Jargon: "Waiting for a price" and "Low stock" are fine; "Approvals waiting" assumes the role model. Heuristics: visibility of status is good, minimalist design (8) is not, and there is no shortcut to the commonest job (7). Phone: 20 cards plus guide equals several screens of scroll. Fix: replace with a to-do board of counts and one "Add product" button; collapse the guide to one "Next step" line.

**Products** (app/admin/products/page.tsx:26-95). Words about 60 plus card facts (up to 7 chips per card, lines 81-89). Search: label, input, Search button (GET form, full reload). Filter links wrap as a row of six. No paging: listProducts has no limit (server/admin/product-reads.ts, ordered by name only). Empty state and error state present. Phone: card per product with thumbnail is fine; the list can be arbitrarily long. A11y: current filter shown by bold only plus aria-current (good). Fix: sticky search, filter chips as a scroller, "Add" as a primary button at the top, page or infinite load at 20.

**Add a product** (app/admin/products/new/page.tsx:18-35). Intro text "Step 1 of 5..." (lines 23-26) is 35 words. No-categories empty state present (line 29), but it only says "Ask for the shop's categories to be set up" with no link to the Categories screen. Form is DetailsForm (see below).

**Product details** (app/admin/products/[id]/page.tsx:26-49). Same form with `initial`. Locked block explains why tracking and method cannot change (details-form.tsx:135-143). Published products by non-managers get a summary only. Good role handling; the cost is text.

**DetailsForm** (components/admin/products/details-form.tsx). Counted fields: name, category, code (+Suggest button), tracking, method, silver (1) or purity, verified, finish (3), size list, sold-as-pair, N occasions, N styles, 4 text areas, shipping weight, package note, search title, search description, low-stock limit, show weight, per-pair, N charge-line ticks. At least 22, usually 30+. Eight h2 sections. A hint under every field (about 350 words of hints). Jargon: "How you keep count: By piece / By count" (line 149), "Piece rate / Calculator" (165), "Purity checked", "Composition label", "Search title". Main action is one button, labelled "Save and continue" for new, "Save details" for existing, with no sticky placement, so on a phone it is at the very bottom of a long scroll. Dependent fields appear only after the method is chosen (good), and line 181 says "Choose how the price is set first", a sign the order is wrong. No autosave; no dirty guard. Selects are native (good for phones).

**Photos** (app/admin/products/[id]/photos/page.tsx; components/admin/products/photos-step.tsx, photos-list.tsx, photos-upload.tsx). Upload starts on pick (no extra tap). Per photo: description box, Replace, Move up/down, Remove with a confirm step (photos-list.tsx:42-96). Progress is announced with role=status. Failed uploads give "Try again with X". Empty state and "uploads off" notice present. Problems: the first-photo-is-main rule is explained in prose; reorder is by buttons not drag (fine for accessibility, slow for 8 photos); the alt text box is shown for every photo with no suggestion, which owners will skip; "Next" is a text link at the bottom.

**Sizes and pieces** (sizes-step.tsx, sizes-form.tsx, piece-forms.tsx). Sizes: one checkbox per size in the list, each in its own fieldset with a hint "Tick if you make this product in this size." repeated N times (sizes-form.tsx:63). For a ring list with 15 sizes that is 15 fieldsets and 15 identical hints. Calculator plus count adds a weight box per size. Then Stock: one form per size, each with its own Save button (line 83). Pieces: add by comma-separated weights (good idea), then a card per piece with Mark sold / move buttons and a hidden-by-details weight form. Jargon: "pieces" versus "sizes" versus "count" are not explained until Help. Fix: one table (size, tick, weight, quantity) with one Save.

**Price** (price/page.tsx, price-step.tsx). Heaviest screen. Four lead paragraphs before any field (price-step.tsx:193-208, about 90 words), then "Offer for the whole product" (207-224), then price cards (each: price in use, waiting request, suggestion, price form, offer price, offer section, per-piece charges details), then "Charges for this product" form, then the playground block (`TryInPlayground`, price/page.tsx:73-75). Eight data reads (price/page.tsx:31-42). One save per size/piece. A calculator product shows a suggestion but the owner must retype it; there is no "use suggested price" button visible in the code read (Suggestion at price-views.tsx). Jargon: "before GST", "Price in use", "Charges", "overrides". Manager flow ("Send price for X for approval") has long button labels that wrap on a phone. Offers on the price step mix two jobs.

**Check and publish** (check/page.tsx; check-summary.tsx; publish-buttons.tsx). Summary lists composition label, sizes, piece counts, photo count, then "Still missing before publishing" as plain sentences with "(step 1)" text rather than links (lib/publish-checklist.ts:5-12). Publish button appears only when nothing is missing; otherwise a hint sentence says so (publish-buttons.tsx:29). Non-managers get a text dead end ("Only the Owner or a Manager can publish"). Then h2 "Copy or archive" with more buttons directly under Publish, a risk of mis-tap on a phone. No preview-as-customer yet (planned in round 6). No confirm or undo toast after publish.

**Prices** (prices/page.tsx; components/admin/prices/*). Two tabs on one URL via `?tab=`. Review: intro of 40 words, tick table, filter bar, publish panel with a second "Check before publishing" step (publish-panel.tsx:138-160). Bulk: amount, unit, direction, tick all/none, table with typed price per row. On a phone the table becomes stacked cells (prices.module.css:100-190), which means a long scroll for 50 rows. Max 50-at-a-time publish limit explained in text (publish-panel.tsx:135). Good: confirm step is deliberate for money. Weak: sticky action bar missing, so "Publish N ticked prices" scrolls away from the list. Playground link paragraph on every load.

**Categories / New / Edit** (categories/*, components/admin/pricing/category-editor.tsx, line-editor.tsx). List card: 6 chips (rate, purity, checked, finish, charges, active) per card. Editor: name, rate, purity, verified, finish, active, then a charge-lines editor where each charge has name, "Worked out as", value, "Percentage of", "Customers may see it" (line-editor.tsx:169-214), plus a template chooser. Jargon: "Worked out as", "Percentage of" (basis). Pending-approval notice is shown. Everything required for a new silver category must be known by the owner up front.

**Charge templates (3 screens).** Same editor again. A rarely used feature occupying three routes and nested under Categories with no menu entry; reached only by a text link (categories/page.tsx:31). Candidate to fold into the category editor as "Copy charges from..." only.

**Lists** (lists/page.tsx). Low stock limit form, then ListsPanel with size lists, occasions, styles, each with add/rename/retire forms. Intro 12 words, good. Four unrelated lists on one page with no sections navigation; adding a size list in e2e takes name, "Add a size", per-size name, "Add size list" (admin-products.spec.ts:18-24), at least 4 taps and N size name boxes.

**History** (history/page.tsx). 25 words intro. Filters: kind, person, from, to, with Apply button (GET). Cards per entry with when and kind above a sentence. Older paging via link. Empty and filtered states present. Fine. Low priority.

**Playground** (playground/page.tsx). Practice copy of prices and products. Required by the project's "every feature tryable" rule, which doubles the surface to maintain. For the redesign it is a risk: each simplified flow must also be simplified there. It also embeds a TryInPlayground block on the price step.

**Settings** (settings/page.tsx). Two forms: rounding step, rounding mode, GST toggle, rate, number (settings-form.tsx:25-69) and WhatsApp (whatsapp-form.tsx). Each form has its own save, so a user who edits both and taps one loses the other. Jargon: "Which way to round". Intro sentence "It does not change any price in the shop yet." confuses.

**Staff** (staff/page.tsx). Add form 3 fields. Cards with 5 actions behind confirm steps (staff-card.tsx:126-221). The temporary password display is a one-shot (temporary-password.tsx). Sound security design; wording "Nothing is emailed" is good.

**Help** (help/page.tsx, 331 lines). About 1900 words, 18 h2 headings with no table of contents, no search, no anchors from the screens that need them. The screens do not link to the relevant section (Price step explains saved prices in 3 places by prose instead). This is the single largest reading load and it is where "explain on demand" should land.

**Sign in / Code / Enrol / Change password** (sign-in/page.tsx etc., StepShell). Tight and clear. Sign-in has email, password, optional Google button. Code has two fields (6-digit or backup) shown together, which could confuse. Enrol packs QR, backup codes, a tick and a code into one long page. Autocomplete attributes are set correctly (sign-in-form.tsx:62-63, enrol-form.tsx:78 one-time-code). Password hint "At least 12 characters" present. Missing: show-password toggle.

**Error / not-found / catch-all** (error.tsx, not-found.tsx, [...missing]/page.tsx). Error message "Your last change may not have been saved" is honest. Not-found has one link. Prop name `retry` needs checking. No offline or timeout message.

## Nielsen heuristics: where they break most

1. Visibility of system status: no loading states (all); no saved indicator on the product step bar (the step links show no tick for done steps).
2. Match with real world: "By piece / By count", "Piece rate / Calculator", "Purity checked", "Composition", "Worked out as", "Percentage of", "before GST".
3. User control: no dirty-form guard; no undo after publish, archive or save.
5. Error prevention: dependent fields appear late (silver after method); Publish hidden instead of disabled with the reason beside it (good reason, but the reason is a hint, not a list of links).
6. Recognition over recall: missing items say "(step 1)" and the owner must tap the step and find the field.
7. Flexibility: no shortcut from Home to add; no "duplicate last product" except on the Check page (copy button at the very end).
8. Minimalist design: hint on every field; four intro paragraphs on Price; Help is 1900 words.
10. Help: long, unlinked.

## Accessibility notes (WCAG 2.2 AA)

Strengths: labels tied to inputs with hint and error ids (admin-form.tsx useField), alerts focused, skip link, `aria-current` on menu and steps, 2px focus border seen at admin.module.css:351. Issues:
- 2.5.8 target size: step links in the product step bar and inline text links ("Next: price", "Back to products") are plain text links; the tap-min variable is applied to buttons and menu, not verified for these links.
- Status chips (facts lists) use text only, fine, but "Waiting for a price" and "Low stock" convey urgency only by words; OK.
- 3.3.7 Redundant entry: product code and name are retyped nowhere; fine. But the manager's price must be retyped after rejection (no draft retained), not verified.
- 1.4.10 reflow: tables stack under 40rem (good); the details form is single column (good).
- Native selects with a "Choose..." first option as a valid-looking choice, requiring server error to catch skipping.
- Per-photo alt box is optional-looking; alt text quality is therefore low by default.
- Help page: long headings list but no landmarks or skip-to-section.

## Ranked top 10 UX fixes

| Rank | Fix | Expected impact |
|---|---|---|
| 1 | Add a visible "Add a product" button on Home and as the top action on Products (page.tsx:74; products/page.tsx:43) | Saves 1 tap and a hunt for every new product; answers the owner's first pain |
| 2 | "Quick add" for simple products: one page with name, category, photo, price, quantity; everything else under "More details" | About 12 taps down to about 5; the biggest single win |
| 3 | Cut the details form to the 8 needed fields, move 12+ optional ones into a closed section, and drop per-field hints in favour of an info button | Halves the scroll and reading on the busiest form |
| 4 | Replace "Next: ..." links with one sticky primary "Save and next" button, plus a dirty-form warning | Removes 3 taps and the silent data loss risk |
| 5 | Per-size table with quantity, weight and price and one Save (sizes, stock, price steps) | Turns 2n+ saves into 1; large for ring and bangle size lists |
| 6 | Add `loading.tsx` skeletons for Home, Products and product steps; run the Home reads in parallel (page.tsx:23-30) | Makes slow loads feel instant; hits the "slow pages" complaint |
| 7 | Check page: missing items become links to the exact field; Publish sits at the top when ready; "Copy or archive" moves to a menu | Fewer wrong turns; safer on a phone |
| 8 | Home becomes a short to-do board (counts: drafts, awaiting approval, prices out of date, low stock) and the 8-step guide collapses to one next step | Removes up to 20 cards and 250 words from the first screen |
| 9 | Help: split into short topics, add search and deep links from each screen ("Why can't I change this?") | Takes 1900 words off the critical path while keeping them available |
| 10 | Product list: paging or incremental load, sticky search, filter chips that scroll sideways | Keeps the list fast and usable as the catalogue grows |

Also worth doing soon but unranked: verify `retry` in error.tsx; show-password toggle on sign-in; make the price suggestion one tap to accept; fold the charge templates into the category editor; link "ask for categories" empty state to the page that handles it.
