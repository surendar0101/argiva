# Round 5 spec: the other screens

Date: 2026-12-23. Author: senior UX review. Status: **spec for the mock build; nothing built yet.** No product code is touched by this round.

Inputs read: [brainstorm plan](../../brainstorm-plan.md) (section 4 round table, section 8 loopholes, section 9 RFID), [audit](../../audit/README.md), [design brief](../round-1-2/design-brief.md) (1.2 to 1.6, 2), [look spec](../round-1-2/look-spec.md), [Round 3 spec](../round-3/spec.md) owner decisions, [Round 4 spec](../round-4/spec.md) and [review](../round-4/review-round4.md), [build notes](../round-1-2/src/NOTES.md), and `sdd/state.json` decisions (admin, signInRound1/2, tutorialRound1, dashboardHome, dashboardPlayground, adminLearningRequirement, practiceCopiesSignOut, futureRfid, round3Decisions, round4Decisions, pricingRound1/3, pricingCorrection, stage3, theming). Real code read: `app/admin/{settings,categories,lists,staff,history,help,approvals,guide}`, `components/admin/{guide/steps.ts,pricing/settings-form.tsx,pricing/category-editor.tsx,staff/*}`, `server/admin/{lists,staff}.ts`, `packages/domain/src/permissions.ts`, `packages/db/src/schema.ts` (table list).

**Scope, as the plan's round table says.** Round 5 is "the other screens": categories and charges, size lists, approvals, stock, staff, settings, history, help, practice area and guide. Today is finished here too, because its rows link to all of them. **Not in this round:** Preview as customer (Round 6), sign-in, code, enrol, change password and the step-up code (Round 7), speed and module structure (Round 8). **Orders:** the plan (section 5) keeps orders out of scope, so there is no Orders screen or placeholder page, only a hidden nav slot (section 9). **Stock** has no screen of its own: it is the product page (Round 3), the Low stock chip (Round 4) and the low-stock limit in Settings (4.5).

The look is **Hallmark**, light and dark (`data-look="h"`, `data-mode`), with Round 1-2 tokens and components only. No new colours. One layout per screen; no A/B options.

---

## 0. Rules from the code that the mocks must respect

| Rule | Source |
|---|---|
| **Roles: three in code.** Owner: every action. Manager: `pricing.view/edit`, `audit.view`, products (incl. price), stock, lists; no `pricing.approve`, `settings.edit`, `staff.manage`. Catalog Editor: `pricing.view`, `products.view/edit`, `stock.edit` only | `domain/permissions.ts` |
| A Manager's silver-type, price, offer and rate changes are **requests** for the Owner (`changeMode() === 'request'`) | `permissions.ts`, round4Decisions D2 |
| **Approvals:** one decision per request (approve or reject with an optional note, length capped), and a batch decision. Stale or no-longer-valid requests can only be sent back ("Reject it and ask for the change again") | `approvals/actions.ts` |
| **Silver types** ("categories" in code): name, rate per gram, purity, purity checked, finish, charge lines, active. Charge templates exist as a separate screen | `category-editor.tsx`, `categories/templates` |
| **Rounding:** step ₹1, ₹10 or ₹50; nearest (half goes up) or always up; one owner setting, default nearest ₹1. Rounding before GST; after GST only the nearest rupee | `pricing-labels.ts`, pricingRound3, stage3 |
| **GST:** off until registered; switch, rate, GST number. Prices are typed before tax; GST is added on top | `settings-form.tsx`, pricingCorrection |
| Saving rounding or GST **changes no price**; out-of-date prices go to Prices › Rate change | Round 4 spec 0 |
| **WhatsApp:** an owner switch (No at first) and a number; shoppers see the change on their next visit | `settings/actions.ts`, redesignScope |
| **Size lists, occasions, styles:** Owner and Manager. A size in use is retired, never deleted. Occasions and styles are only retired. **No version: the later save wins** | `server/admin/lists.ts` |
| **Staff (Owner only):** add a person (a temporary password is shown, nothing is emailed), set role, deactivate, reactivate, reset password, reset authenticator. The service re-reads the actor and counts active Owners | `staff.ts`, `staff/page.tsx` |
| **History:** filters by kind, person, from and to dates; plain sentences per entry | `history/page.tsx`, `history/describe.ts` |
| **Guide:** 8 steps filtered by role (`category, rounding, playground, practice-products, first-product, change-prices, photos, publish`), skip and show again | `guide/steps.ts`, `guide/actions.ts` |

### 0.1 Where the code, the state and the earlier rounds disagree

1. **"Categories" means silver types in the admin.** The shop's categories (Anklets, Rings…) are a `categories` table filled by the seed, with **no admin screen to add or rename them**. The design brief's "Categories and charges" is really silver types. This spec calls the screen **Categories** with two parts: **Shop categories** and **Silver types** (D1).
2. **The silver rate is typed in two places** (silver type editor, and Prices › Rate change since Round 4). Decision: after a silver type is created, its rate is changed **only in Prices › Rate change**; the editor shows it read only with a link (keeps review-then-publish whole).
3. **Three versions of the getting-started guide:** code 8 steps, design brief 3 rows, `dashboardPlayground` (owner) 5 steps (size list, silver category, product, price, publish). D2.
4. **Low-stock limit** lives on Lists in code; the design brief moves it to Settings. This spec moves it.
5. **"Invites" do not exist.** `signInRound2.joining: "Invited emails only"` is an allow-list: the Owner adds the email and hands over a temporary password. There is no invite link or email. D4.
6. `decisions.admin.roles` lists Fulfilment and Support; the code has three roles. The People screen shows three. Mark the other two as "later, with orders".
7. `decisions.admin.security` says "30 min idle sign-out"; superseded by `adminRedesignAnswers.signIn` (60 min, 8 h). Mark superseded.
8. **Undo on approve.** The Round 1-2 mock shows "Approved. Undo"; Round 4 says no Undo for published prices. D5.
9. **Shop look (Appearance)** is planned (`theming.adminControl`, permission `settings.appearance`) but not built, and no such permission exists in `permissions.ts`. D3.
10. `nextActions` mentions an "orders placeholder"; the plan puts orders out of scope. Hidden slot only.
11. Lists have no version, so two people editing the same size list lose one save (S6).

---

## 1. Goals and shared wording

**Goals.** Today answers "what needs me?" in one glance, under 60 words. Every set-up screen is one list plus one sheet. Nothing here changes a customer price by itself. Every screen has empty, loading, error and offline states, a "?" to its Help topic, and works in Practice.

| Today (code) | Mocks say |
|---|---|
| Categories (silver kinds) | **Silver types** (part of Categories) |
| Charge templates | Gone. **Copy charges from…** in the silver type sheet |
| Lists | **Size lists and tags** |
| Staff | **People** |
| Playground | **Practice** |
| Getting started (panel) | **Getting started** (one Today row, full list in Help) |
| Reject | **Send back** |
| Deactivate | **Switch off** (person) / **Retire** (list entry) |
| Purity checked | **Purity checked** (kept) |

Banned on screen, as before: "Calculator", "Piece rate", "Composition", "By piece", "By count", "Dashboard", "Playground", "Reject".

---

## 2. Today (full)

### 2.1 Layout

- **Phone.** Header "Today · Tue 23 Dec · Shop open". Then **Needs you** (notched title rule), up to 6 rows: count box (`.cartouche`, tone), a verb phrase, chevron; 56 px rows. Then **Pick up where you left off** (3 product rows), **At a glance** (one line), **Add product** and **Copy last product**.
- **Computer.** Two columns: Needs you (left, 640 px) and a side panel (right): Approvals waiting (first 3 cards, Round 4 batches included), then Pick up where you left off. At a glance under the title.

### 2.2 Rows per role (ranked; zero rows hidden)

| Rank | Owner | Manager | Editor | Opens |
|---|---|---|---|---|
| 1 | **3 approvals waiting** (a batch counts as 1) | **1 sent back** (problem tone, first) | **1 sent back** | Approvals / Sent for approval |
| 2 | **12 prices out of date** | **12 prices out of date** | | Prices › Rate change |
| 3 | | **2 waiting for Asha** | | Sent for approval |
| 4 | **2 drafts ready to publish** | same | | Products › Drafts (ready) |
| 5 | **4 drafts missing something** | same | **4 drafts to finish** | Products › Drafts |
| 6 | **5 low stock** | same | **5 low stock to count** | Products › Low stock |
| 7 | **Getting started: 3 of 5** (until done, D2) | same, own steps | same, own steps | Help › Getting started |

- "12 prices out of date" names its cause on a second line when there is one: "GST switched on" or "Rounding changed" (A12).
- All clear: "Nothing waiting." Word budget: 60 interface words.

### 2.3 States

| State | Screen |
|---|---|
| Loading | Each row loads on its own: count boxes as stamp outlines, 1.2 s pulse. Never a whole-screen spinner |
| One tile failed | That row reads "Approvals: could not load. Try again". The others show |
| Brand-new shop | The Getting started checklist replaces Needs you (2.4) |
| Offline | Band "Offline. Counts from 10:42." Rows still open their screens with cached data |
| Practice | Band and hatch; counts come from the practice store; "Practice:" toasts |

### 2.4 Getting started (D2 recommendation: the owner's 5 steps)

A checklist of 5 rows, each a tick circle, a label and a link; done rows tick and stay for one visit:

1. **Add a silver type** (Manager: **Ask for a silver type**) → Categories › Silver types, new sheet
2. **Check the size lists** → Size lists and tags
3. **Add your first product** → Quick add
4. **Set its price** (Manager: "Send its price to Asha"; Editor: "Asha or Ravi sets the price", no link, ticks when priced)
5. **Publish it** (Editor: "Asha or Ravi publishes it")

Under it: "Rounding: nearest ₹1 · GST off. **Change**" (Owner only, opens Settings), and "Not sure? **Try it in Practice first.**" plus **Hide this** (shown again from Help). Editor with no silver type: "No silver types yet. Asha adds them first."

---

## 3. Approvals

Owner title **Approvals**; Manager title **Sent for approval**. Editor: not in the menu; a direct link shows the Refused page.

### 3.1 Owner list

- Chips: **All 4 · Prices 2 · Silver types 1 · Offers 1**. Oldest first ("waiting longest").
- **Single request card:** avatar, "Ravi · 10:42", the thing ("RNG-0007, size 7"), the change "₹1,240 → ₹1,290" (`.price`, old struck), **why?** (Round 4 sheet), then **Approve** (filled) and **Send back**.
- **Batch card** (Round 4): "Ravi: 38 prices, 6% more" plus the rate line; **Approve all 38** (confirm sheet, token, chunks of 200), **Look at each**, **Send back**.
- **Silver type request:** "New silver type 'Oxidised 92.5%': ₹86 a gram, 92.5%, oxidised, 3 charges" or a diff list "Making: ₹12 → ₹15 a gram".
- **Send back** opens a small sheet: "Send back to Ravi?" with **Reason (optional)** (one line, the server's limit, counter shown near the end) and **Send back**.
- Sticky foot: **Approve all shown (3)** → sheet: "Approve 3 changes? 2 prices go live at once. 1 silver type is added." with **Approve 3** / Go back. Batches are excluded and the sheet says "Batches have their own button."
- **No longer valid:** "This can no longer be approved: the name is used by another silver type." Only **Send back** shows.
- **From a switched-off person:** a line "Ravi is switched off" on the card (A13). Approve still works, but the confirm says so.
- **Stale:** "The price changed at 10:40 (Asha) after Ravi sent this." Approve is replaced by **Send back** and **Open product**.
- **Step-up:** when Round 7 asks for a fresh code, Approve opens the code sheet first (slot only here).

### 3.2 Manager view

Three chips: **Sent back 1 · Waiting 2 · Approved 7 days**. A sent-back card shows Asha's reason, **Open** (goes to the product or silver type with the field marked) and **Remove** (drops the request). Waiting cards show "Waiting for Asha since 10:42" and **Take back** (withdraws it; confirm in one line).

### 3.3 States

Empty: Owner "Nothing to approve." Manager "Nothing sent." Loading: 3 card skeletons. Error: "Could not load approvals. Try again." Offline: Approve and Send back disabled, "Needs a connection". Approving: the button reads "Approving…", the card strikes to an **APPROVED** line (no stamp change on the card itself), then leaves the list after 2 s. Toast: "Approved. RNG-0007 is ₹1,290 now." No Undo (D5).

---

## 4. Set-up screens

### 4.1 Categories (two parts: **Shop categories · Silver types**)

**Shop categories** (D1 recommendation a): a read-only list in the shop's order: name, "38 products", "Live in the shop". The foot says "Shop categories come from the shop's set-up. To add one, ask the developer." A hidden slot `data-future="shopcat"` holds **Add category** for later.

**Silver types** list rows (64 px): name; line 2 "₹86 a gram · 92.5% · Plain · 3 charges"; right side "38 products". Switched off: in `--ink-soft`, "Switched off". Purity not checked: the word "Purity not checked" in `--needs` (never colour alone).
- Header button **Add silver type** (Owner; Manager: **Ask for a silver type**; Editor: none, list is look only).
- A waiting Manager change shows `.pend` "Change waiting for Asha".

**Silver type sheet** (phone full screen, computer right sheet 480 px):

| Field | Rule |
|---|---|
| Name | Required, 60 characters, unique ("Already used by '92.5% plain'") |
| Rate per gram | Required when **creating**. Later read only: "₹86 since 2 Dec. **Change in Prices**" |
| Purity | Choice (92.5%, 80%, 60%…) |
| Purity checked | Switch, with "?" (customer-facing claim) |
| Finish | Choice (Plain, Oxidised, Rose-gold finish…) |
| Charges | Rows: name, amount, kind (**₹ a gram / ₹ fixed / % of silver**). **Add charge**, remove per row. **Copy charges from…** (another silver type) replaces the rows after a one-line confirm |
| Switched on | Switch |

- Foot: **Save** (Owner) / **Send for approval** (Manager). Toast (Owner): "Saved. No price has changed yet. 38 prices to review." with **Review** → Prices.
- **Switching off** a type in use: "38 products use it. They keep their prices. It can't be picked for new products." with **Switch off**. A type is never deleted.
- Unsaved guard on close: "Charges not saved." with Save / Leave / Stay.
- Version per type: a clash opens Round 3's field conflict sheet.

### 4.2 Size lists and tags

One screen with jump links **Sizes · Occasions · Styles** (Owner and Manager; Editor not in the menu, reads the values in Quick add).
- **Sizes:** one row per list ("Ring sizes: 7, 8, 9, 10, 11, 12", "Anklet length: 10 in, 10.5 in, 11 in"), "Used by 24 products". Tap opens the list sheet: values as rows with **↑ ↓** buttons (44 px; no hidden drag), **Add size**, rename in place, **Retire** on a used value ("Used by 6 products. They keep it; new products can't pick it."). An unused value shows **Remove**. One **Save list** at the foot.
- **Occasions / Styles:** chip lists ("Wedding", "Daily wear"…), **Add**, rename, **Retire**. Retired values sit under "Retired (2)", with **Bring back**.
- Limits: 40 characters a value, 60 values a list, no duplicate in a list (case ignored).
- Clash (S6): "Ravi saved this list at 10:41. Look again." with **Use theirs** / **Keep mine**.

### 4.3 People (Owner only)

Rows: avatar, name, email (mono), role word, state line: **Active · last in 10:42**, **Temporary password, not used yet**, **Switched off**. Own row: "You". Each row's "…": **Change role**, **New temporary password**, **Reset authenticator**, **Switch off** / **Switch on**.

**Add person** (header button) sheet: Name, Email, Role (three segments with one line each: Owner "everything", Manager "prices need your approval", Catalog Editor "products and stock, no prices"). **Add Kiran**. Result sheet: "Give Kiran this temporary password. It shows once." Password in mono with **Copy**, then "Kiran changes it at first sign-in." **Done** wipes it from the screen.

Guards: you cannot change your own role or switch yourself off (items hidden on "You", server refuses); the last active Owner cannot be demoted or switched off ("Asha is the only Owner. Add another Owner first."); a role change or switch-off ends that person's sessions and clears trusted browsers (approved sign-in rules), said in the confirm: "Ravi is signed out everywhere."

### 4.4 History (Owner and Manager)

- Filters as chips that apply at once: **What** (Prices, Products, Silver types, Settings, People, Sign-in), **Who**, **When** (Today, 7 days, 30 days, Pick dates). Kept in the URL.
- Rows: time (mono), avatar, one plain sentence from `describe.ts` ("Ravi asked to change RNG-0007 to ₹1,290."), and a chevron to the thing when it still exists. Batches collapse: "Asha published 38 prices (rate ₹92)" with **Show 38**.
- 50 rows a page, **Show 50 more**. Read only; there is no edit or delete anywhere.
- Empty: "Nothing in this period." Error: "Could not load history. Try again."

### 4.5 Settings (Owner only)

One page with four sections and **one sticky Save** that names what changed ("Save 2 changes"). Sections save together in one action with each section's version.

| Section | Fields and read-back |
|---|---|
| **Prices** | Round to: **₹1 · ₹10 · ₹50** (default ₹1). Way: **Nearest · Always up**. Read-back: "₹1,234.40 becomes ₹1,234". Line: "Rounding is done before GST." |
| **GST** | Switch **Charge GST** (off). When on: Rate (3%), GST number (15 characters, checked shape). Read-back: "₹1,234 shows as ₹1,271 with GST". Switching on, before Save: "142 prices will show with GST added. You review them in Prices before customers see them." |
| **Stock alert** | Low stock at **[ 2 ]** pieces or fewer (moved from Lists). Products can still set their own |
| **WhatsApp** | Switch **Show "Ask on WhatsApp"** (off). Number: +91 and 10 digits. **Test link** opens wa.me with a sample message |
| **Shop look** (D3) | The built themes as 3 swatch rows (Quiet luxury, Warm craft, Modern bold) with **Preview** (shop in a new tab, band "Preview of a look. Customers still see Quiet luxury.") and **Use this look** (confirm, audit-logged). Only built, checked themes appear; no CSS upload |

- After Save: "Saved. No price has changed yet. 142 prices to review." with **Review**. Today's row 2 gains the cause line.
- Leaving with changes: the guard "2 changes not saved."
- **Your screen** (light / dark / match phone) is not here: it is under **You**, for every role, per device.

### 4.6 Help and Practice

- **Help:** a search field, then **Getting started** (the 5-step list, **Show again on Today**), then about 12 topics of at most 120 words each: Add a product, Photos, Sizes and stock, Prices and rounding, Rate change, Offers, Approvals, Silver types, Size lists, People, Practice, Signing in. Each topic ends with **Try it in Practice** (enters Practice on that screen).
- Every screen's "?" opens its topic in a sheet, no page load. Search matches titles and words; no results: "Nothing found. Try 'price' or 'photo'."
- **Practice** stays a mode (design brief 1.5): every Round 5 screen runs on the practice store. Practice People are made up ("Kiran (practice)"), and the temporary password shown is "practice-only". Practice History lists practice actions only. Leaving practice, signing out or idle sign-out clears it (practiceCopiesSignOut).

---

## 5. Roles

| Thing | Owner (Asha) | Manager (Ravi) | Catalog Editor (Meena) |
|---|---|---|---|
| Today rows | 2.2 | 2.2 (sent back first) | 2.2 (no price rows) |
| Approvals | Decides | "Sent for approval": own requests, Take back | Refused |
| Shop categories | Look | Look | Look |
| Silver types | Add, change, switch off | Requests (Ask / Send for approval) | Look only |
| Rate of a silver type | Prices › Rate change | Request with its prices (D2 R4) | No |
| Size lists and tags | Edit | Edit | Not in menu; values in Quick add |
| People | Everything, with guards | Refused | Refused |
| History | All | All (`audit.view`) | Refused |
| Settings, Shop look | Yes | Refused | Refused |
| Help, Practice, You | Yes | Yes (own topics first) | Yes (own topics first) |

Hiding never replaces the server check. Refused page: "This is for the Owner. Ask Asha." plus **Back to Today**.

---

## 6. Data-loss and double-action guards

1. Approve, Approve all, Send back, Save (Settings, silver type, list), Add person, role change, switch off, Use this look: disabled at first tap with "…ing", one-time token per sheet (S3).
2. Versions on silver types, settings sections, lists (S6) and people (role change refused if the role changed meanwhile: "Ravi's role changed at 10:41. Look again.").
3. Unsaved guards on the silver type sheet, list sheet and Settings (back, nav, tab close).
4. Session ended mid-edit: the sheet's fields are kept in sessionStorage for that person and restored after sign-in (A8); never the temporary password.
5. Offline: every save disabled with "Needs a connection"; typed fields kept.
6. The temporary password is never stored in the browser, never in History, and is gone after **Done**.

---

## 7. Loophole checklist per screen (plan section 8)

| Screen | Checks |
|---|---|
| Today | Counts from the same server filters as the target lists; each tile its own boundary; role-filtered rows; zero rows hidden; badge counts batches as 1 |
| Approvals | `pricing.approve` on the server; stale and invalid requests only sent back; switched-off Manager marked; one token per decision; reason length capped and control characters dropped; Approve all shown excludes batches and says so; every decision in History with who, when, note |
| Silver types | Unique name; rate only via Rate change after create; switch off never deletes and keeps product prices; Manager saves are requests; Copy charges confirms replace; saving changes no price |
| Size lists, tags | Used values retired not deleted; duplicates refused; limits; version added (S6); export injection: values starting with `= + - @` stored as text and escaped in any CSV |
| People | Owner only; no self role change or self switch-off; last Owner kept; role change ends sessions and trust; email unique and lower-cased; temporary password once, not logged; reset authenticator and new password audit-logged (step-up in Round 7, A10) |
| History | Read only; no edit or delete route; rows append-only in the database (S8); filters validated; refused attempts, sign-out, authenticator set-up and failed uploads logged (S8) |
| Settings | Owner only; GST on warns and lists out-of-date prices (A12); GST number shape; WhatsApp number shape; rounding ₹1/10/50 only; only registered themes; every change audit-logged |
| Help | Static text; search input capped at 80 characters; links open the right screen for the role or the Refused page |
| Practice | No real write from any Round 5 action (walk asserts); practice people cannot sign in; cleared on exit, sign-out, idle |
| All | 44 px targets, keyboard only, focus visible both modes, one `role=status` line per screen besides toasts, 390 px with no sideways scroll, reduced motion, loading/empty/error/offline per screen |

---

## 8. Screens and states to mock

Every screen at phone 390 × 844 and computer 1280 × 800, light and dark: shots `r5-<mode>-<frame>-<id>.png`.

| id | Screen / state |
|---|---|
| t-01 | Today Owner, all rows, cause line "GST switched on" |
| t-02 | Today Manager (sent back first, waiting 2); t-03 Editor |
| t-04 | Brand-new shop: Getting started 0 of 5 per role; t-05 3 of 5 with rounding line |
| t-06 | All clear; t-07 per-tile loading and one tile failed; t-08 offline; t-09 practice |
| a-01 | Approvals Owner: chips, single, batch, silver type cards |
| a-02 | Send back sheet with reason; a-03 Approve all shown sheet |
| a-04 | No longer valid; stale; switched-off Manager line |
| a-05 | Manager: sent back with reason, waiting with Take back, approved |
| a-06 | Empty, loading, error, offline |
| c-01 | Categories › Shop categories (read only) |
| c-02 | Silver types list (waiting change, switched off, purity not checked) |
| c-03 | Silver type sheet: new (rate typed), existing (rate read only, link), Copy charges confirm |
| c-04 | Switch off in-use confirm; Manager "Send for approval"; Editor look only |
| l-01 | Size lists: list sheet with ↑ ↓, retire in-use, remove unused, duplicate refused |
| l-02 | Occasions and styles with retired; list clash |
| u-01 | People list (all states, You row); u-02 Add person and the one-time password sheet |
| u-03 | Change role confirm "signed out everywhere"; last Owner refusal |
| h-01 | History with filters, batch collapsed and opened; h-02 empty, error |
| s-01 | Settings all sections; read-backs; s-02 GST on warning; s-03 saved toast with Review |
| s-04 | Shop look preview and confirm; s-05 unsaved guard; offline |
| e-01 | Help: search, Getting started, a topic sheet from "?", Try it in Practice |
| e-02 | Refused page (Editor on People, Manager on Settings) |
| f-01 | Hidden slots shown by "Show future" (Orders nav, Add shop category, Count stock) |

---

## 9. Hidden room (not built)

- **Orders:** a nav entry `{ id: 'orders', group: 'Work', action: 'orders.view', flag: 'orders' }` and a Today tile slot, `data-future="orders"`, hidden. Fulfilment and Support roles join with it (0.1.6).
- **RFID:** Help topic slot "Scanning" and a "Tags" line on People's permissions sheet, hidden; Count stock stays the Round 4 slot. Tag changes are History kinds when built.
- **Shop categories add/rename** (D1 b), hidden.

---

## 10. Taps and entries (Owner)

| Task | Today | **Round 5** |
|---|---|---|
| (a) Approve Ravi's single price | 2 taps (Home card) + scroll | **3 taps**: Today row, Approve, Approve in the confirm |
| (b) Send back with a reason | 3 taps + 1 entry | **3 taps + 1 entry**: Send back, (reason), Send back |
| (c) Add a charge to 92.5% plain | 4 taps + 3 entries, 2 loads | **5 taps + 2 entries**, 0 loads: More, Categories, Silver types row, Add charge, (name, amount), Save |
| (d) Add size 13 to Ring sizes | 4 taps + 1 entry | **5 taps + 1 entry**: More, Size lists, Ring sizes, Add size, (13), Save list |
| (e) Add Kiran as Catalog Editor | 3 taps + 3 entries | **5 taps + 2 entries**: More, People, Add person, (name, email), Catalog Editor, Add Kiran, Copy (Done not counted) |
| (f) Switch GST on at 3% | 4 taps + 2 entries, 2 forms | **4 taps + 1 entry**: More, Settings, Charge GST, (GST number), Save 1 change (rate 3% pre-filled) |
| (g) See what Ravi did today | 4 taps + 2 entries | **6 taps** on a phone: More, History, Filters, Who: Ravi, When: Today, Show (3 on a computer) |

---

## 11. Owner test script

All data made up, with the ribbon. Phone first, then computer, then dark.

1. As **Asha**, read Today. Which row is first? Tap **3 approvals waiting**. (1 tap)
2. **Approve** RNG-0007, read the question, **Approve** again, read the toast. **Send back** GFT-0004 with the reason "Check weight", then **Send back**. (4 taps + 1 entry)
3. Only one request is left (a silver type). Tap **Approve all shown (1)**, read the sheet ("Approve 1 change?"), **Go back**. (2 taps)
4. **More › Categories**. Look at Shop categories, then **Silver types › 92.5% plain**. Add a charge "Polish, ₹5 fixed". Save and read the toast: it counts the products using the type. Tap **Review**: you land on Prices. Prices does not show new rows for the new charge yet (a known gap in the mock). (8 taps on a phone, 7 on a computer, + 2 entries)
5. Open **92.5% plain** again and look for the rate: it cannot be typed there. Tap **Change in Prices** and see where it sends you. (5 taps on a phone, 4 on a computer)
6. **More › Size lists and tags › Ring sizes**: add 13, move it up, retire 7 (read the line), **Save list**. (7 taps on a phone, 6 on a computer, + 1 entry)
7. **More › People › Add person**: Kiran. "Catalog Editor" is already chosen. Copy the password, **Done**. Then open "…" on your own row: there is no Change role, and a line says why. (7 taps on a phone, 6 on a computer, + 2 entries)
8. **More › Settings**: the sample is already at ₹10. Set rounding to **₹1**, switch GST on and type the made-up number `33ABCDE1234F1Z5`. Read the warning and **Save 3 changes**. Go back to Today: read the new line "GST switched on". (6 taps on a phone, 5 on a computer, + 1 entry)
9. **Settings › Shop look**: **Preview** Warm craft, come back, do not use it. (2 taps)
10. **More › History**: on a phone tap **Filters**, then Who Ravi, When Today, **Show**. (6 taps on a phone, 3 on a computer). Then clear the filters (tap each chip on a phone; choose Everyone and 30 days on a computer) and tap **Show 38** on Asha's batch row.
11. Tap "?" on Settings: it opens the Settings topic. **Try it in Practice**, change rounding, **Save 1 change**, then **Exit practice**: the rounding you set in step 8 is back. (5 taps)
12. Switch Role to **Ravi** and open **Sent for approval**: Sent back shows first, with your reason "Check weight". Tap **Open**: it goes to the product. Switch to **Meena**: no Approvals, People, Settings or History; open Help. Turn on **Brand-new shop** and read Getting started for each role; Meena sees only "No silver types yet. Asha adds them first."
13. Turn **Brand-new shop** off and switch Role back to **Asha**. Open Settings, change the low stock number, then set Network to **Offline**: Save is off and your typing stays. Set it back to **Online**, open Categories and choose **Leave**.
14. Optional: in **Silver types**, open 92.5% plain and change a field. In the Round 5 menu choose "Silver type saved by someone else", then Save. Is the question clear?

Note the time taken, anything you had to look for, and anything that surprised you.

---

## 12. Mock build notes

- **Files:** `src/r5.js`, `src/r5.css` (tokens only, no hex), `src/walk-r5.mjs` (called from `walk.mjs` after the r4 walk). `build.mjs` inlines `r5.js` after `r4.js` and `r5.css` after `r4.css`.
- **Shared scope.** All files run in one function scope. Put state in `var R5S = S.r5 = {…}` and exports on the existing pattern (`var R5 = {}` declared in `app.js` beside R3/R4). Suffix every top-level name with `5` (`sheet5`, `act5`, `rows5`, `wire5`, `reset5`, `STATE5`). **Do not redeclare** names already taken: `SILVER`, `SILV4`, `ROUND`, `ROUND_T`, `MAXPUB`, `CH`, `REQ`, `LAB`, `plural`, `stepBar`, `stepBar4`, `_sheet`, `_sheet4`, `_act`, `_act4`, `isOwner`, `isMgr`, `isEd`, `pfx`, `ensure`, `note`, `uid`, `open4`, `openProduct`, `counts4`, `todayHTML`, `visitToday`, `todayBadge`, `apN`, `pending`, `stubHTML`, `STUB`. Grep the four files for each new top-level name before adding it.
- **Replace stubs:** remove `cats`, `lists`, `settings`, `staff`, `history`, `help` from `STUB` and route them to r5 renderers, so `titleOf` still works (keep a title map in `R5.titles`).
- **Settings drives the other rounds:** saving rounding sets `ROUND` and `ROUND_T` (r4) and marks r4 rows out of date; GST on sets `R4S.gst`. Silver types read and write the r3 `SILVER` list and r4 rates (`R4S.rates`), no second copy. Approvals extends the existing `S.approvals` and Round 4 batches; `apN()` stays the one count.
- **Reuse:** `.sheet`, `.cartouche`, `.rule`, `.stamp`, `.pend`, `.avatar`, toasts (held while a sheet is open), guard stash and replay, offline and sign-in sheets, Practice snapshot and restore (add `R5S` to it), the Refused page, `findPiece`.
- **Control strip ("Round 5" menu):** Ravi edited this list meanwhile; Asha changed the price meanwhile (stale approval); request no longer valid; Ravi switched off; a Today tile fails; approvals fail to load; only one Owner; Show future: Orders.
- **Walk checks:** banned words; Today ≤ 60 words and 4 rows above the fold on a phone; zero rows hidden; batch counts 1; Approve all shown excludes batches; Send back reason capped; no Undo on approve; rate read only after create; switch off never deletes; retire not delete when used; no self role change; last Owner kept; password not in DOM after Done or in storage; Settings Save names the count; GST warning before save; Editor refused on People, Settings, History, Approvals; Practice writes nothing real; hidden slots hidden by default; 44 px; no sideways scroll at 390; one status line per screen. Add a "Round 5" entry to NOTES.md when built.

---

## 13. Server build notes (the mock cannot prove these)

- **S1. Today counts:** one grouped query per tile, each in its own Suspense boundary with a 300 ms badge budget; counts share the list filters (Round 4 S2).
- **S2. Approvals:** paged, no N+1 (audit C fix 7); request kinds labelled; Take back for the Manager (new action, request owner only); A13 switched-off marker.
- **S3. One-time tokens** for approve, approve all, send back, settings save, staff actions, theme publish.
- **S4. Silver types:** rate field removed from the edit path (create only); Copy charges replaces templates (keep the table, retire the screens); switch off checks use.
- **S5. Settings:** one action saving changed sections with per-section versions; low-stock limit moved here; GST-on computes the out-of-date count and the Today cause; `settings.appearance` added to `permissions.ts` (Owner) with `site_settings.active_theme_id` checked by `isThemeId()` (D3).
- **S6. Lists versions:** add a version per size list and per tag kind; refuse a stale save.
- **S7. Staff:** role change and switch-off end sessions and clear trust; temporary password expiry and step-up go to Round 7 (A6, A10).
- **S8. Audit:** append-only (database rights: insert and select only for the app role); log sign-out, refused attempts, authenticator set-up, failed uploads, settings and theme changes.
- **S9. Practice parity:** every new action has its practice store version in the same release.
- **S10. One source for charges and size lists (review B4; not built in the mock).** A silver type's charges must feed price working: saving a charge changes which prices are out of date, and Prices shows those rows. Size lists must feed Quick add and the product page: a size added or retired on Size lists shows or disappears there. Today the mock keeps separate copies. Cover both with a test.
- **S11. History** is written by the server action, not the screen, so no save, publish, Take back or Remove can be forgotten (review B2).

---

## 14. What the owner must decide

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **Shop categories** (Anklets, Rings…) have no admin screen today | (a) Read-only list in Categories; adding stays a developer job for now. (b) Owner can add, rename, reorder and switch off shop categories | **(a).** The six come from brand content and rarely change; switching one off hides products from shoppers, a risky new power. (b) is a hidden slot, ready when you want it |
| D2 | **Getting started length** (code 8 steps, brief 3, your earlier choice 5) | (a) Your 5 steps: silver type, size lists, first product, price, publish, plus one rounding/GST line. (b) 3 rows. (c) Keep the 8 | **(a).** It is what you chose in November, fits one phone screen, and rounding already defaults to nearest ₹1 |
| D3 | **Shop look switch in Settings** (planned, not built) | (a) Owner-only "Shop look": choose among the built looks, preview, then use; audit-logged. (b) Leave out until a festival look exists | **(a).** Three looks are already built and checked; it is free, and festival looks plug in later without new screens |
| D4 | **How new people join** | (a) As today: you add name, email and role, and hand over a temporary password shown once. (b) Email invite link (free Zoho mail), once email is set up | **(a) now**, (b) later. No email is needed, it works today, and Round 7 adds expiry for temporary passwords |
| D5 | **Undo after approving** | (a) No Undo: approving a price is live at once, like publishing (Round 4). (b) 6 s Undo before it goes live | **(a).** Money stays deliberate and simple: the card shows old and new before the tap, and a wrong price is fixed by another change |

Decided by the agent (changeable on request): rate changed only in Prices after a silver type is created; low-stock limit moves to Settings; one Settings Save for all sections; ↑ ↓ buttons instead of drag; History read only, 50 a page; no Orders page (hidden slot); your own light/dark lives under You.

## Owner decisions, 2026-12-23

Owner said "go with yours": D1 to D5 are taken as recommended in this spec (D1 shop categories read-only; D2 the 5-step guide; D3 Owner-only Shop look: yes; D4 temporary password shown once; D5 no Undo after approving).
