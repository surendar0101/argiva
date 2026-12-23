# Admin redesign: design brief for Rounds 1 and 2

Date: 2026-12-14. Author: staff UX review (Opus), following the approved [brainstorm plan](../../brainstorm-plan.md) and the [Round 0 audit](../../audit/README.md). These are decisions, not options, except section 3, where the owner picks one of three looks. Finding ids: A = [a-loopholes.md](../../audit/a-loopholes.md), B = [b-ux.md](../../audit/b-ux.md) (cited by screen or "top 10" rank), C = [c-speed.md](../../audit/c-speed.md) (cited by fix number).

---

## 1. Navigation and screen list

### 1.1 Principles

- At most 5 slots in the phone bottom bar, always with words, never icons alone.
- "Add a product" is one tap from every screen for anyone who may add (B top 10 #1). It is a fixed bottom-bar slot, not a floating button.
- Approvals are a job, not a place. They show on Today and as a count badge. They also get their own screen, so the list can grow without crowding Today.
- Help is in context. Each screen has a "?" button that opens the matching Help topic in a sheet (B top 10 #9).
- Menus come from the person's permissions (`can(role, action)`, the same check the pages use on the server). Hiding a menu item never replaces the server check.

### 1.2 Menus per role

**Phone bottom bar** (390 wide; 5 equal slots, at least 56 px tall plus the safe area):

| Role | Slot 1 | Slot 2 | Slot 3 (filled) | Slot 4 | Slot 5 |
|---|---|---|---|---|---|
| Owner | Today (badge: things waiting) | Products | **+ Add** | Prices (badge: out of date) | More |
| Manager | Today (badge) | Products | **+ Add** | Prices (badge) | More |
| Catalog Editor | Today (badge) | Products | **+ Add** | More | (4 slots, wider) |

**More** opens as a bottom sheet, not a page. It is grouped, and each role sees only the items it may use:

| Group | Item | Owner | Manager | Editor |
|---|---|---|---|---|
| Work | Approvals | yes (decides) | yes ("Sent for approval": only their own requests) | no |
| Shop set-up | Categories and charges | edit | look, plus request changes | look |
| Shop set-up | Size lists and tags | yes | yes | no |
| Shop set-up | Settings | yes | no | no |
| People and records | Staff | yes | no | no |
| People and records | History | yes | yes | no |
| Always | Practice | yes | yes | yes |
| Always | Help | yes | yes | yes |
| Always | You: name, role, change password, sign out, forget this browser | yes | yes | yes |

**Computer** (1280 wide): a left rail 232 px wide with the same groups. Order: Today, Products, Prices, Approvals (badges on all three); then Shop set-up; then People and records. Practice, Help and You are pinned at the foot of the rail. The top bar holds the page title, the search box (shortcut "/"), and a filled **+ Add product** button at the right. The rail collapses to 72 px at 1024 to 1279 px, with labels kept under the icons.

The Catalog Editor's rail has only Today, Products, Categories (look only), Practice, Help and You. Six items, so nothing is hidden behind More.

### 1.3 The 26 screens: what happens to each

| Today | Becomes | Why |
|---|---|---|
| Home | **Today** (section 2) | B Home (H): 150 to 400 words and up to 20 cards today; C fix 4 makes it counts-only |
| Products list | **Products** (kept, rebuilt) | Sticky search, filter chips that scroll sideways, 20 per page (B top 10 #10, C fix 6) |
| Products: new | **Quick add** sheet (full screen on a phone) | B top 10 #2: name, category, photo, price, quantity; the rest under "More details" |
| Product: details, photos, sizes, price, check (5 screens) | **One product page** with sections: Photos, Basics, Sizes and stock, Price, More details, plus a sticky "Ready to publish" bar | B add-a-product flow: 12 taps and 4 page loads for the steps; B top 10 #4, #5, #7; C fix 8 |
| Prices (review and "change many" tabs on one URL) | **Prices**, one screen with a two-part switch ("After a rate change" / "Change many") and a sticky action bar. Publish confirms in a bottom sheet, not a second screen | B Prices (M): the publish button scrolls away |
| Categories list | **Categories and charges** (kept) | Cards show 3 facts, not 6 (B Categories) |
| Category: new, edit | **One category editor** | Same form today; one screen |
| Charge templates: list, new, edit (3 screens) | **Gone.** The category editor gets "Copy charges from…" | B: 3 routes for a rarely used feature, reached by a text link only |
| Lists | **Size lists and tags**, with jump links (Sizes, Occasions, Styles). The low-stock limit moves to Settings | B Lists (M): four unrelated lists on one page |
| Approvals (actions only today, shown on Home) | **Approvals screen** (new route), summarised on Today | Approvals can pile up (C fix 7); Today stays short |
| Staff | **Staff** (kept); the card's 5 actions move into a "…" menu | B Staff (L) |
| Settings | **Settings**, one form split into sections (Rounding and GST, WhatsApp, Stock alert), with one sticky Save | B Settings (M): two forms, so edits in one are lost when the other is saved |
| History | **History** (kept); filters apply as soon as they change | B History (L) |
| Help (about 1,900 words) | **Help**: short topics, a search box, opened in context from each screen's "?" | B Help (H) |
| Guide (no screen; panel on Home) | **One "Next step" line** on Today until set-up is done, then gone | B Home: 250 words of guide |
| Playground | **Practice**: a mode, not a separate page (1.5) | B Playground (M): it duplicates every feature's UI |
| Sign in, Enter code, Enrol, Change password | **Kept** for Round 7. Change password moves under You | Already tight (B); rules approved |
| Error, not found, catch-all | **Kept**, restyled; check the `retry` prop (B cross-cutting) | |

Net result: 26 screens become about 17 places to go. Adding a product goes from 5 step screens to 1 sheet and 1 page.

### 1.4 Where things live

- **Add product.** Bottom-bar slot 3 on a phone and the top-bar button on a computer. Both open Quick add. Today and Products also show "Copy last product" (B Nielsen 7).
- **Search.** A computer has an always-visible box in the top bar. A phone has a search button on the left of the top bar that opens a full-screen search sheet. Both search products by name or code (code first, because staff read codes off tags). Later, Categories and Staff join the same search, grouped. On Products, the sheet's field doubles as the list filter.
- **Approvals.** Today's "Needs you" list ("3 approvals waiting") opens the Approvals screen. The rail and the More sheet carry a badge. Each request has Approve and Send back, and "Approve all shown" sits in the sticky action bar. Approving needs a fresh authenticator code if the session is older than the step-up window (A10, decided in Round 7).
- **Preview as customer.** An "eye" button labelled **Preview** in the product page header, and again in the "Ready to publish" bar. It opens the shop's product page in a new tab with a fixed band: "Preview. Customers cannot see this yet." The band is not dismissable, and the page sends `noindex` (plan section 8, drafts never leak).
- **Practice.** Listed in More and pinned at the foot of the rail. Entering it shows a full-width striped band on every screen: "Practice. Nothing here reaches customers." The band has an **Exit practice** button. While in practice the frame colour changes (section 3, per direction), so a screenshot alone shows which mode you are in.
- **Who am I and sign out.** The "You" item shows initials. Its sheet holds the name, role, change password, sign out and forget this browser (approved sign-in rules).

### 1.5 Practice as a mode (recommendation; Round 8 confirms how)

Today the Playground is a separate page with its own UI (`components/admin/playground/*`, 449 lines in the main file), so every redesigned flow would have to be redesigned twice. Proposal: the same screens run against a practice data source, marked by the band. This keeps "every feature tryable in practice" (owner rule) true by construction. The mocks show the band only; how the data is separated is a Round 8 decision.

### 1.6 Module and slot contract (no code; the rule new modules follow)

**Nav entry.** A module (for example Orders or Analytics later) registers one entry:
`{ id, label (1 to 2 words), icon, href, action (permission), group, order, badge? (server count, 300 ms budget, hidden on timeout), flag? }`.
The menu is built by filtering entries with `can(role, action)`. New entries go into a group in More or the rail. They never take a bottom-bar slot unless the owner promotes one. If a fifth phone slot is needed, it replaces Prices for that role, not Add.

**Today tile.** A module may register at most one row in "Needs you" and one block in "At a glance":
`{ id, action, priority (number), load: count + label, max 6 words, link }`.
Each tile loads on its own (its own Suspense boundary), so a slow or failed tile shows a 1-line "Could not load" and never blocks Today (C fix 1, 4). A row with a count of 0 is hidden.

**Page frame.** Every page fills the same slots:
- Header: title, at most one primary action, a "…" overflow, and "?".
- Optional sticky action bar: at most 2 buttons on a phone.
- Content.
- Shared toast region: bottom of the screen on a phone, bottom-left on a computer.
- Shared sheet region.

Every page ships a loading skeleton (`loading.tsx`) and an error state (C fix 1).

**Analytics later** gets a group "Insights" in the rail and More, plus an optional Today block such as "This week: 12 orders". No layout change is needed.

---

## 2. Today (was Home)

### 2.1 Decision on the "to-do board"

Confirmed, and improved. The plan proposed a board of count tiles. That turns into the identical-card grid that every admin template has. Instead, Today is a **single ranked list called "Needs you"**:
- Each row is a large number, a short verb phrase and a chevron, sorted by urgency.
- Rows at zero are hidden, so the list shrinks as work gets done.
- One list reads top to bottom on a phone with no scanning across columns.

### 2.2 Contents, in order

Word limits are per element, not counting product names and numbers.

**Owner**

| # | Element | Content | Max words |
|---|---|---|---|
| 1 | Header | "Today", the date and the shop state ("Shop open"). No greeting | 4 |
| 2 | Needs you (ranked) | Up to 6 rows. **Approvals waiting**, then **Prices out of date** (after a rate change), **Drafts ready to publish** (nothing missing), **Drafts missing something**, **Low stock**, **Sent back** (none for the Owner). Each row: number + label + chevron, linking to the filtered screen | 5 per row |
| 3 | All clear (when 1 is empty) | "Nothing waiting." | 2 |
| 4 | Pick up where you left off | The last 3 products you edited: thumbnail, name, status stamp | 0 besides names |
| 5 | At a glance | One line: "142 live · 9 drafts · 3 archived" | 6 |
| 6 | Next step (set-up only) | One line plus a link, for example "Next: set rounding and GST", until all set-up steps are done | 8 |
| 7 | Quick actions | **Add product** (filled) and **Copy last product**. On a phone these appear only above the fold on Today; Add is also in the bottom bar | 2 each |

**Manager.** Same as the Owner, with two changes:
- Row 1 becomes **Sent for approval**, split into "2 waiting" and "1 sent back". "Sent back" is shown in the warning colour and listed first, because it needs action.
- The Manager sees **Prices out of date**, and their price changes go out as requests.

**Catalog Editor**
- Needs you: **Drafts to finish** (their own and shared drafts missing something), **Sent back** (if edits were refused), **Low stock to count**. No price rows.
- At a glance: "9 drafts · 142 live".
- Quick actions: Add product, Copy last product.

**Whole-screen budget:** no more than 60 words of interface text, and on a 390 x 844 phone the "Needs you" list fits above the fold with 4 rows.

### 2.3 Empty state: a brand-new shop

**Owner** sees a 3-row "Set up the shop" checklist in place of "Needs you". Each row is a tick circle, a label and a link, and completed rows tick and stay visible for one visit:
1. **Set rounding and GST** (opens Settings at that section)
2. **Add a silver category** (opens the category editor)
3. **Add your first product** (opens Quick add)

Below it, one line: "Not sure? **Try it in Practice first.**" At a glance shows "No products yet." No illustration, no mascot.

**Manager** sees the same checklist. Row 1 is replaced by "Ask the Owner to set rounding and GST" (no link) until it is done. Row 2 becomes "Request a silver category".

**Catalog Editor** sees: "No categories yet. The Owner adds them first." plus the Practice link.

---

## 3. Three look directions

All three share these rules:
- Body text at least 16 px.
- Tap targets at least 44 x 44 px, which is stricter than WCAG 2.5.8.
- A visible focus ring of at least 2 px with 3:1 contrast.
- Every status uses colour plus a word.
- Motion is off under `prefers-reduced-motion`.
- Tabular numerals for money and weights.
- The ₹ sign is always shown.

Fonts are Google Fonts only (free). The mock builder must check that each chosen family draws the ₹ glyph (U+20B9). If one does not, add a `unicode-range` fallback to the system font for ₹ alone.

Contrast ratios below were computed with the WCAG 2.x formula (script run 2026-12-14). AA needs 4.5:1 for text and 3:1 for large text and UI borders.

### AI-slop tells we avoid, and how

| Tell | Avoided by |
|---|---|
| Purple or indigo gradients, gradient text | No gradients anywhere, in any direction; flat colour only. The shop's indigo is not reused |
| Inter, Poppins, Space Grotesk, Instrument Serif, Fraunces | None of them are used. Each direction picks a family with a reason (below) |
| A grid of identical KPI cards with sparklines and "+12%" chips | Today is one ranked list (2.1). No trend chips until analytics exists and the owner asks |
| Emoji icons, sparkles, "AI" glyphs | No emoji. Icons only where words need help, and always paired with a label |
| `rounded-2xl` on everything, soft floating shadows, glass blur | Each direction has its own shape rule: ruled lines (A), clipped stamp corners (B), hairline panels (C). No blur |
| "Welcome back, Asha 👋" hero, "Dashboard" title | The title is "Today"; no greeting |
| Blob illustrations in empty states | Empty states are a sentence and a next action |
| Shimmer gradient skeletons | Skeletons in each direction's own idiom (ruled lines, stamp outlines, streaks), static or slow-pulsing |
| Pastel rainbow pill badges | Status is a fixed set of 5 states with one meaning each, drawn in the direction's signature shape |
| Filler copy ("Manage your products effortlessly") | Labels are verbs or nouns of the trade: Publish, Send back, Low stock, Size list |
| Centred everything, giant empty margins on a computer | Left-aligned, dense where data is; a computer uses tables and side-by-side panels |
| Dark mode with a neon accent | C is dark but uses mineral colours (slate, silver, brass), no neon |

The five statuses, the same in every direction: **Live**, **Draft**, **Needs price**, **Waiting** (for approval), **Problem** (sent back, failed upload, out of date). Archived is shown as greyed text, not as a status.

### Direction A: "Bahi" (the red-bound trader's ledger)

**Idea.** The *bahi-khata* every Indian trader knows, as a calm modern screen rather than paper texture: ruled rows, a red margin rule, numbers right-aligned in ink. It is familiar to a family business, but it must not look old (the owner's "70s-80s" pain): there is no paper grain, no script font and no fake binding.

**Palette**

| Role | Hex | Use | Contrast |
|---|---|---|---|
| Page | `#FBF7EF` | background | |
| Surface | `#FFFDF8` | rows, sheets | |
| Ink | `#1E1A16` | main text | 16.18:1 on page |
| Ink soft | `#5E554A` | secondary text | 6.84:1 on page, 7.19:1 on surface |
| Rule | `#E6DCC8` | ruled lines (decorative) | n/a |
| Field border | `#8C7B62` | input borders | 3.83:1 on page (UI, 3:1 met) |
| Ledger blue | `#1D3A6E` | primary buttons (white text), links, focus ring | white on it 11.15:1; as text 10.44:1 |
| Margin red | `#B42318` | margin rule, Problem, destructive actions | 6.15:1 on page, 6.47:1 on surface |
| Green | `#1F6B3A` on `#E4F2E7` | Live | 5.63:1 (6.10:1 on page) |
| Amber | `#8A5300` on `#FFF1D6` | Needs price, Waiting | 5.67:1 (5.92:1 on page) |
| Blue tint | `#1D3A6E` on `#E3EAF6` | Waiting (alternative) | 9.22:1 |

- **Type.** Besley 600 for headings: a Clarendon-style serif, like the printed headings in account books. Atkinson Hyperlegible Next for body, chosen for low-vision legibility, which suits older family members. Atkinson Hyperlegible Mono for codes, ₹ and weights.
- **Density.** Medium. 48 px rows, 16 px body, 24 px section gaps.
- **Shape.** No cards. Content sits on ruled rows, with a 2 px red margin rule down the left of lists. Corners are square (0 to 2 px). Totals sit under a double rule.
- **Motion.** 120 ms fades. When a row is saved, its rule briefly draws in red, then settles to the rule colour.
- **Icons.** Almost none. Words in the bottom bar, with the active item underlined by a short red rule. The only icons are "+", search, "?" and the eye, drawn as 1.5 px strokes in ink.
- **Status labels.** A coloured word with a short underline in the state's ink, set in small caps (`LIVE`, `DRAFT`).
- **Tables.** Ruled, numbers right-aligned. On a phone each row becomes two lines (name above, stamp and ₹ right).
- **Cards.** None. Product rows only, with a thumbnail at the far left.
- **Bottom sheets.** Paper surface, a 4 px red margin at the top edge, and a ruled header.
- **Toasts.** A slip at the bottom with a red margin and an "Undo" link.
- **Skeletons.** Static ruled lines with grey bars where the text will be.
- **Practice frame.** The margin rule turns to a dashed amber line, plus the band.
- **Signature.** The red margin rule. Every list opens like a ledger page.

### Direction B: "Hallmark" (the silversmith's bench), recommended

**Idea.** The workbench: steel grey, graphite and bench light. The signature is a **hallmark punch**. Silver pieces are stamped with a small bordered mark, and here every status label is one: a rectangle with clipped corners, small capitals and a 1.5 px border. It is modern, precise and belongs only to this trade.

**Palette**

| Role | Hex | Use | Contrast |
|---|---|---|---|
| Bench (page) | `#F1F1EE` | background | |
| Surface | `#FFFFFF` | panels, rows, sheets | |
| Graphite | `#17191A` | main text, primary buttons (white text) | 15.59:1 on bench, 17.64:1 on white; white on graphite 17.64:1 |
| Steel | `#53585B` | secondary text | 7.20:1 on white, 6.37:1 on bench |
| Field border | `#7A7F82` | inputs, stamp of Draft | 4.05:1 on white |
| Hairline | `#D3D4CF` | dividers (decorative) | n/a |
| Bench light | `#FFD24D` | selected row, active nav marker, the background of a 2 px graphite focus ring | graphite on it 12.25:1 |
| Live | `#1E6B3A` | stamp text and border | 6.52:1 on white, 5.76:1 on bench |
| Needs price | `#8A4B00` | stamp | 6.80:1 on white, 6.01:1 on bench |
| Waiting | `#1F4E9A` | stamp | 8.03:1 on white, 7.10:1 on bench |
| Problem | `#B3261E` | stamp, errors, destructive | 6.54:1 on white, 5.78:1 on bench |

- **Type.** Archivo, a variable font with a width axis. Headings use Archivo SemiExpanded 650. Body uses Archivo at normal width. Phone tables use Archivo SemiCondensed, so name, price and stock fit on one line at 390 px. Red Hat Mono is for product codes, ₹ and grams. One family plus a mono keeps it fast: about 2 files.
- **Density.** Compact but comfortable. 44 px rows on a phone, 40 px table rows on a computer with 44 px hit areas, 16 px body.
- **Shape.** 2 px radii on panels and buttons. Stamps have 4 px clipped corners. Panels are flat white on the bench grey, divided by hairlines, with no shadows except on sheets (one 8 px graphite shadow at 12%).
- **Motion.**
  - Sheets slide up in 160 ms.
  - When a status changes, the stamp "strikes": scale 0.94 to 1 over 120 ms, once.
  - Toasts rise from the bottom.
- **Icons.** Phosphor Regular (MIT, free), about 14 icons, always with a label. The active nav item has a bench-light bar above the label on a phone and to the left of the label on a computer.
- **Status labels.** Hallmark stamps: `[LIVE]`, `[DRAFT]`, `[NEEDS PRICE]`, `[WAITING]`, `[PROBLEM]`. Each is a coloured border with coloured text on white. Draft is steel.
- **Tables.** On a computer: sticky header, codes in mono, ₹ right-aligned, the row highlighted in bench light when selected. On a phone: two-line rows, with no stacked label/value cells (fixes the long stacked scroll in B Prices).
- **Cards.** Used only for products in the phone list: thumbnail left, name, code in mono, stamp, ₹ and stock right.
- **Bottom sheets.** White, a graphite grab handle, a title row with a close "×" (44 px), and the primary action pinned at the bottom.
- **Toasts.** A graphite slip with white text and a bench-light "Undo", for 6 s. Toasts that need action stay until dismissed.
- **Skeletons.** Stamp outlines and hairline bars in `#E3E4E0`, with a slow 1.2 s opacity pulse and no shimmer.
- **Practice frame.** The bench turns to a light diagonal hatch (`#F1F1EE` and `#E6E3D6`), plus the band in graphite with bench-light text.
- **Signature.** The hallmark-stamp status label, plus a bench-light marker on whatever is active or selected.

### Direction C: "Kasauti" (the touchstone)

**Idea.** The black *kasauti* stone a jeweller rubs silver on to test its purity, leaving a bright streak. Dark slate surfaces, silver text, and a short angled streak as the mark for anything active. Calm in a dim shop and at night, and very unlike the light shop.

**Palette**

| Role | Hex | Use | Contrast |
|---|---|---|---|
| Stone (page) | `#121413` | background | |
| Surface | `#1C1F1E` | panels, rows | |
| Raised | `#262A28` | sheets, menus | |
| Silver | `#ECEAE4` | main text; primary buttons (stone text on silver) | 15.38:1 on stone, 13.81:1 on surface, 12.09:1 on raised; stone on silver 15.38:1 |
| Ash | `#A5A9A6` | secondary text | 6.98:1 on surface, 6.11:1 on raised |
| Field border | `#6B726E` | inputs | 3.37:1 on surface |
| Brass | `#D9B26A` | streak marker, focus ring | 8.33:1 on surface |
| Live | `#6FCF97` | | 8.74:1 on surface |
| Needs price | `#F2B866` | | 9.35:1 |
| Waiting | `#8AB4F8` | | 7.88:1 |
| Problem | `#FF8A80` | | 7.28:1 |

- **Type.** Schibsted Grotesk (500 and 700) for headings and body, with a newspaper-grotesk crispness on dark. Martian Mono for codes and numbers.
- **Density.** Spacious. 56 px rows, 17 px body, large light numerals (40 px) in "Needs you".
- **Shape.** Panels with 6 px radii and 1 px `#343937` hairlines. Buttons are full-width on a phone.
- **Motion.**
  - 200 ms.
  - The streak draws left to right (160 ms) under an item when it becomes active.
  - Sheets fade and rise.
- **Icons.** Material Symbols Sharp (Google Fonts, free), weight 300, with labels.
- **Status labels.** Coloured text with a short angled streak before it.
- **Tables.** Dark rows with hairlines. The selected row gets a brass streak at its left edge.
- **Cards.** Hairline panels.
- **Bottom sheets.** Raised colour with a brass streak at the top.
- **Toasts.** Raised colour, silver text, an "Undo" link in brass.
- **Skeletons.** Dark bars at 4% white.
- **Practice frame.** Stone turns warm brown-black (`#1A1612`), plus a brass band.
- **Light mode.** Needed for daylight on a phone. It doubles the design and test work.
- **Signature.** The touchstone streak.

### Recommendation: B "Hallmark"

1. **It answers "dated".** A looks like a ledger, and with the owner's "70s-80s" pain that is a real risk. B is crisp and current without being generic.
2. **It works in a bright shop on a phone.** Light surfaces with 15:1 text contrast. C needs a second light theme to be usable in daylight, which doubles the work and is against KISS.
3. **The signature carries meaning.** A hallmark stamp is what silver staff check every day, so "this piece is LIVE" reads as a stamp of approval. It also solves the status problem with a fixed set of 5 stamps.
4. **It suits data.** Archivo's width axis lets the phone product list keep name, ₹ and stock on one line, which tackles the long-scroll pain (B Products, B Prices).
5. **It is the cheapest to build and fast.** One variable font plus a mono, flat colours, no textures.

A is the runner-up. Its warmth could be borrowed later, for example the double rule above totals on the Prices screen.

---

## 4. Product add and edit (brief, for Round 3)

**Decision: one product page with sections and autosave, entered through Quick add.** Not short steps.

| Path | Taps to a published one-size product | Page loads |
|---|---|---|
| Today (B add-a-product flow) | about 12 taps + about 10 field entries | 6 |
| Short steps (Photo, then Basics, then Price and stock, then Check) | about 7 taps + 5 entries | 4 |
| **Quick add, then publish** | **about 4 taps + 5 entries**: Add (1), camera and shutter (2), name, category, price, quantity (4 entries), **Save and publish** (1). Publish shows an Undo toast, not a confirm screen | **1** |

- **Autosave scope.** Text, choices, photos and stock autosave per field. A "Saved" tick sits by the section title; with no autosave and no unsaved-changes guard, edits are lost silently today (B cross-cutting).
  - **Prices are never autosaved.** They have an explicit "Save price", or for a Manager "Send for approval", because money and approvals must be deliberate (A3 and the approval rules).
  - **Publish is never autosaved.** It always needs a deliberate tap.
- **Lost updates.** Each save carries the product's version. If someone else saved first, a sheet shows "Ravi changed this 2 min ago" with Keep mine / Use theirs (plan section 8: two people editing).
- **Sizes and pieces.** One table: tick, size, weight, quantity, price, with one Save for the price column (B top 10 #5).
- **Ready to publish bar.** Sticky. It lists what is missing as links that scroll to the exact field (B top 10 #7). Preview sits beside Publish. Copy and Archive move to the "…" menu.
- **More details.** The 12 optional fields stay closed by default (B top 10 #3). Per-field hints are replaced by "?" buttons.
- **Session expiry.** If the session ends mid-edit, unsaved fields are kept in the browser and restored after signing in again (A8).

Round 3 still mocks both options so the owner can compare, as the plan says. This is the recommendation they will see.

---

## 5. Mock build spec for Rounds 1 and 2

### 5.1 Deliverable

- One clickable, self-contained HTML file per direction (`direction-a-bahi.html`, `direction-b-hallmark.html`, `direction-c-kasauti.html`), plus `index.html` that shows them side by side and links to each.
- Save all of them in `sdd/redesign/admin/mocks/round-1-2/`. Publish them as private artifacts.
- Each file shows a **phone frame (390 x 844)** and a **computer frame (1280 x 800)** side by side. Below 1400 px of window width, a toggle switches between them.
- A fixed control strip at the top of each file, outside the frames, holds: role switch (Owner / Manager / Catalog Editor), "Brand-new shop" switch, direction links.
- A permanent ribbon on every screen reads "SAMPLE DATA, made up".
- No external requests except Google Fonts (and the icon set for B and C). No tracking.

### 5.2 Screens and states (in each direction)

| # | Screen / state | Phone | Computer |
|---|---|---|---|
| 1 | Today, Owner, with work waiting (all 6 rows) | yes | yes |
| 2 | Today, Manager (Sent for approval: 2 waiting, 1 sent back) | yes | yes |
| 3 | Today, Catalog Editor (4-slot bar, short menu) | yes | yes |
| 4 | Today, brand-new shop (Owner set-up checklist; Editor message) | yes | no |
| 5 | Today, all clear ("Nothing waiting.") | yes | no |
| 6 | Today loading skeleton (shown for 700 ms on every visit to Today) | yes | yes |
| 7 | More sheet, per role | yes | n/a (rail) |
| 8 | Search sheet with results for "ANK" (codes first) | yes | dropdown under the top-bar box |
| 9 | Approvals screen: 3 requests, Approve / Send back, sticky "Approve all shown" | yes | yes |
| 10 | Toast after approving, with Undo | yes | yes |
| 11 | Products list: sticky search, filter chips (All, Drafts, Needs price, Low stock, Live), 8 rows with stamps | yes | yes (table) |
| 12 | Quick add sheet: photo, name, category, price, quantity, "More details" (closed), Save as draft / Save and publish | yes | dialog, 560 wide |
| 13 | Product page header only, with the Preview button and the Ready-to-publish bar showing "Missing: price" as a link (the sections are Round 3) | yes | yes |
| 14 | Preview as customer: a plain stand-in shop page with the fixed band "Preview. Customers cannot see this yet." | yes | no |
| 15 | Practice mode: Today with the band and the practice frame | yes | yes |
| 16 | Component sheet: the 5 stamps, buttons (primary, secondary, destructive, disabled with reason), text input in normal / focus / error states, a table row, a product card, a bottom sheet, a toast, a skeleton row, the badge | one long page | same |

### 5.3 Sample data (all made up; show the ribbon)

- **Staff:** Asha (Owner), Ravi (Manager), Meena (Catalog Editor).
- **Categories, from brand-content:**
  - Anklets (Our Heritage Collection)
  - Chains and Pendants
  - Earrings
  - Bangles and Bracelets
  - Rings
  - Silver Gifting
- **Silver categories:** 92.5% silver, 80% silver, 60% silver.
- **Products** (name, code, status, price, stock):

| Product | Code | Status | Price | Stock |
|---|---|---|---|---|
| Ghungroo anklet pair, 80% silver | ANK-0142 | Live | ₹2,480 | 6 |
| Plain chain anklet pair, 92.5% | ANK-0143 | Needs price | (none) | 4 |
| Peacock jhumka earrings, 92.5% | EAR-0031 | Draft, missing photo | ₹3,150 | 2 |
| Rose-gold finish leaf ring (silver underneath), 92.5% | RNG-0007 | Waiting | ₹1,290 sent for approval | 5 |
| Kada bangle, 80% silver | BNG-0019 | Live | ₹5,900 | 1 (low stock) |
| Coin pendant gift box, 92.5% | GFT-0004 | Problem (sent back) | ₹2,050 | 3 |
| Box chain 18 inch, 92.5% | CHN-0011 | Live | ₹4,320 | 9 |
| Toe ring pair, 60% silver | RNG-0012 | Draft | ₹640 | 12 |

- **Counts for Today (Owner):**
  - 3 approvals waiting
  - 12 prices out of date
  - 2 drafts ready to publish
  - 4 drafts missing something
  - 5 low stock
  - At a glance: 142 live · 9 drafts · 3 archived
- **Approvals:**
  - Ravi: RNG-0007 price ₹1,290 (was ₹1,240)
  - Ravi: new category "Oxidised 92.5%"
  - Ravi: GFT-0004 price ₹2,050 (was ₹1,980)
- **Recent edits:** ANK-0143, EAR-0031, BNG-0019.
- **Photos:** neutral grey placeholders with the code printed on them. No stock photos, and none of the third-party images (PRODUCT.md).

### 5.4 Click path (the owner's walk-through, the same in each direction)

1. Open `index.html`, compare the three directions, then open B.
2. As **Owner** on the phone: Today (the skeleton shows first) → tap "3 approvals waiting" → Approvals → **Approve** on RNG-0007 → the toast "Approved. Undo" → tap Today in the bottom bar.
3. Tap **+ Add** → Quick add → fill name "Toe ring pair" and price → **Save as draft** → the product page header with "Missing: photo" → tap **Preview** → the shop stand-in with the band → back.
4. Tap the **search** button → type "ANK" → tap ANK-0142 → product header.
5. Tap **More** → **Practice** → Today with the band → **Exit practice**.
6. Switch the role to **Manager**: the Today rows change ("1 sent back" shown first), More loses Staff and Settings.
7. Switch to **Catalog Editor**: the bottom bar drops to 4 slots, there are no price rows, and More is short.
8. Turn on **Brand-new shop**: the set-up checklist shows.
9. Switch to the computer frame and repeat steps 2 to 5 using the rail, the top-bar search and the "+ Add product" button.
10. Open the **component sheet** at the end.

### 5.5 Acceptance checks before showing the owner

- Every pair of text and background colours in 5.2 matches a ratio listed in section 3, so it meets AA.
- Everything can be reached by keyboard in the computer frame, and focus is visible.
- Today shows no more than 60 interface words. The phone shows 4 "Needs you" rows above the fold.
- There are no slop tells from the section 3 table. Test: cover the logo. If the screen could belong to any SaaS template, redo it.
- On-screen wording goes through the humanizer pass, in plain English with no jargon. "By piece / By count" and "Calculator" do not appear on any Round 1+2 screen.
