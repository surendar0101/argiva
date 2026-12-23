# Round 6 spec: Preview as customer

Date: 2026-12-23. Author: senior UX review. Status: **spec for the mock build; nothing built yet.** No product code is touched by this round.

Inputs read: [brainstorm plan](../../brainstorm-plan.md) (section 4, section 8), [audit](../../audit/README.md) and [a-loopholes](../../audit/a-loopholes.md), [design brief](../round-1-2/design-brief.md), [look spec](../round-1-2/look-spec.md) (4.10), [Round 3](../round-3/spec.md), [Round 4](../round-4/spec.md) and [Round 5](../round-5/spec.md) specs with their owner decisions, [build notes](../round-1-2/src/NOTES.md), `sdd/state.json`. Real code read: the shop's product and home pages, `lib/{catalog,seo,shop-photos}.ts`, `server/photos/*`, `components/product/*`, `cart-context.tsx`, `robots.ts`, `sitemap.ts`, `security-headers.ts`, `proxy.ts`, `server/admin/product-reads.ts`, `price-step.tsx`, `domain/{shop,permissions}.ts`.

**Scope, as the plan says.** Round 6 is "where the button sits, what the preview shows, how it is marked as a preview"; the owner decides "Behaviour". The loophole to close: "drafts never leak to the public shop, search engines or sitemap." The plan does **not** ask for previews of the home or collection pages with a draft placed in them, so there are none. They appear only when previewing a **shop look**, which Round 5 promised (D5).

**Already decided, not asked again:** previews in production: yes. The band's look, and a shop area that stays light in dark mode. Opens in a new tab. On a phone, the product page has Preview in the Ready bar only. All three roles may preview products.

---

## 0. Rules from the code

| Rule | Source |
|---|---|
| The shop reads only published products in an active category. A draft's shop address gives "not found" | `catalog.ts` `listPublished` |
| A draft's photos are refused by the public photo address. Staff get them from `/admin/photo-files`, signed in, never in a shared cache | `public-photo.ts`, `photo-files.ts` |
| Admin pages are `noindex`, and `/admin` is disallowed in robots. The sitemap lists published products only | `admin/layout.tsx`, `robots.ts`, `sitemap.ts` |
| **The bag and recent searches are saved per browser for the whole site**, so a preview that reuses the shop page as it is would write to the real bag | `cart-context.tsx` (`argiva-cart`), `recent-searches.ts` |
| **No page may be shown inside another** (`frame-ancestors 'none'`, `X-Frame-Options: DENY`), so a phone-size view on a computer needs one narrow exception | `security-headers.ts` |
| A live product's text and photo edits go live as they save. Only prices and offers can wait | Round 3, `change-requests.ts` |
| No photo shows "Photograph coming soon"; no price shows "Price unavailable" and a disabled button | `product-gallery.tsx`, `product-summary.tsx`, `shop.ts` |
| No analytics exist today | code search |

### 0.1 Where the code, the state and the earlier rounds disagree

1. **Editors can see waiting prices today.** `getProduct` sends them to every role and the Price step draws them, and `listOffers` does the same for waiting offers. Rounds 3 and 4 say an Editor does not see them. Preview must not copy this; fix the source too (S6).
2. **The shop wears Chandni** (`SHOP_LOOK_ID`; redesignLook), but the Round 5 mock and spec say customers see "Quiet luxury" and list three looks. There are four. Quiet luxury is the admin's current look. Fixed in this round's mock build.
3. The Round 5 mock shows a look preview as a **sheet**; its spec says a new tab. This spec: new tab.
4. Look spec 4.10 calls the shop white. Chandni's page is a pale moonlit blue. Same rule (light, never follows the admin mode), different value.
5. `theming` in the state plans `?previewTheme=` on shop pages. Dropped: it would put a preview switch on public addresses. Looks are previewed under `/admin/preview` only.

---

## 1. Goals

1. See exactly what a customer would see, in **one tap**, before anything is public.
2. Never wonder whether this is the shop or a preview.
3. Nothing done in a preview changes anything: no bag, no price, no stock, no public page.
4. Use the shop's real page parts, so the preview cannot drift from the shop.

Words: **Preview** (button), **Close preview**, **Waiting prices**, **In a list**. Banned on screen: "draft mode", "render", "viewport", "staging".

---

## 2. Where Preview sits

| Place | Control | Opens |
|---|---|---|
| Product page, phone | **Preview** in the Ready bar | Product preview |
| Product page, computer | **Preview** in the header and the Ready bar | Same |
| Price "why?" sheet (Rate change, Change many, Approvals) | A **shop tile** in the sheet: "How customers will see it" (3.3) | Nothing; it is already there |
| Put on offer sheet | The same tile, for the first ticked product | Nothing |
| Settings › Shop look (Owner) | **Preview** on each look | Look preview (3.4) |

Not on: list rows (open the product first), Quick add (save the draft first), Silver types, Size lists.

---

## 3. Screens

### 3.1 Product preview

A new tab. One **band** on top, the real shop page under it. No admin menu, bars or toasts.

**Band, line 1** (always there, cannot be dismissed): the message on the left, **Close preview** on the right.

| Product | Message |
|---|---|
| Draft, ready | "Preview. Customers cannot see this yet." |
| Draft, not ready | "Preview. Customers cannot see this yet. Missing: photo, price." |
| Live | "Preview. This product is live: customers see this page now." |
| Archived | "Preview. This product is archived. Customers cannot see it." |
| Any, **Waiting prices** on | "Preview with waiting prices. Customers do not see these." |
| Practice | "Preview. Practice only. Customers never see this." |

**Band, line 2** (tools, 44 px):
- **Page | In a list** (D3).
- **Phone | Computer**: on a computer only. Opens on Computer; the choice is kept for the tab. Phone shows a 390 px wide page, centred, with its own scroll.
- **Waiting prices**: an on/off button, off at first. Only for Owner and Manager, and only when this product has a waiting price or offer (D1).

**The page.** The shop's own product page: header, photos, name, price, silver, sizes, buy bar, details, "Goes well with this", footer.

| Part | In a preview |
|---|---|
| Photos, zoom, sizes, "What's in it" and other folds | Work |
| Add to bag, and + on tiles | Look normal. A tap says "Preview only. Nothing is added to a bag." |
| Menu, search, bag, links, Ask on WhatsApp | Look normal. A tap says "Links are off in a preview." |
| Bag count | Always empty. The person's own bag is neither read nor changed |
| "Goes well with this" | Live products only, never other drafts |
| Price | The approved price, with a running offer. Never a typed, unsaved price |

The tap message appears in one status line at the bottom of the band (`role=status`) for 4 s, not as a shop message.

### 3.2 In a list

The same product as a tile, the way collection and search pages show it, beside up to 3 live products from the same collection. Two columns on a phone, four on a computer. It shows how the first photo crops, whether the name wraps, and "From ₹590". With no live neighbours it stands alone.

### 3.3 The shop tile for prices that are not published yet (D2)

In the "why?" sheet, under the sums:

> **How customers will see it**
> [photo] Toe ring pair
> ~~₹620~~ **₹558** · 60% silver
> "Not published yet."

- Drawn on the spot from the numbers already on the sheet. No page, no address, nothing saved.
- It is the shop's real tile in the shop's colours, light in both admin modes. It is a picture: no +, no link.
- A rate change shows only the new price, as the shop will. The old price is struck through only for an offer.
- Offer sheet: under it "1 of 6 products". A future start: "From 25 Dec." in place of "Not published yet."
- Can't work out: no tile. The sheet already says why.

### 3.4 Shop look preview (Owner)

A new tab. Band: "Preview of a look: Warm craft. Customers still see Chandni." Tools: **Home | Collection | Product**, and Phone | Computer on a computer.
- Uses live products only: Home, the lead collection (Anklets), and its newest product. No live products: "Publish a product to see this page."
- No **Use this look** button here. That stays in Settings with its confirm, so looking can never publish.
- For the look in use: "Preview. Customers see this look now."
- Links and bag are off, as in 3.1.

### 3.5 Opening and leaving

- **Open.** One tap. Text still saving: the button says "Saving…", then the preview opens with the saved words. If the save fails, the preview does not open: "Could not save. **Try again** · **Preview the last saved version**".
- **Unsaved price or sizes** (these never save by themselves) use the Round 3 guard: "Price not saved. The preview shows saved prices only." with **Preview anyway** / **Stay**.
- **One tab.** Preview again reuses the same preview tab.
- **Coming back to the tab** refreshes it and keeps the chosen size and tools: "Updated 10:42."
- **Close preview** closes the tab and returns to the product. If the browser will not close it, the tab goes to the product page (or Settings for a look).

---

## 4. States

| State | What shows |
|---|---|
| Loading | The band at once, then page-shaped grey blocks. After 8 s: "Still loading…" |
| Error | Band stays. "Could not load the preview. **Try again**" |
| One part fails (related pieces) | That part is left out, as in the shop |
| Offline, already open | Page stays. Status line: "Offline. This is from 10:42." Tools that need the server are disabled |
| Offline, not open yet | On the product page Preview is disabled: "Needs a connection" |
| Signed out or 8 h over | The page is cleared: "You are signed out. **Sign in** to see this preview." It comes back to this preview |
| Role changed or refused | "This is for the Owner. Ask Asha." with **Back to Today** |
| Changed meanwhile | Refreshes when you return: "Updated 10:42." |
| Published meanwhile | The band changes to the live message |
| Archived meanwhile | The band changes to the archived message; the page stays |
| Waiting price decided meanwhile | The button goes off and hides: "Asha approved the price. This is the price now." or "The waiting price was sent back." |
| Not found | "This product can't be found. **Close preview**" |
| No photo | The shop's "Photograph coming soon"; the band lists "photo" as missing |
| Sample photo | Left out, as on the live shop. Status line: "Sample photos are not shown to customers." |
| No price | The shop's "Price unavailable", button disabled. If only some sizes lack one, those cannot be added |
| No sizes, or none in stock | As the shop: "No sizes are available right now." or "Sold out" |
| No name yet | "Name missing" in the title's place, in soft ink; the only words the preview adds to the page |

---

## 5. Roles

| Thing | Owner (Asha) | Manager (Ravi) | Catalog Editor (Meena) |
|---|---|---|---|
| Preview a draft, live or archived product | Yes | Yes | Yes |
| Page / In a list, Phone / Computer | Yes | Yes | Yes |
| Approved prices and running offers | Yes | Yes | Yes (read only in the list already, Round 4 D5) |
| **Waiting prices** button | Yes | Yes | No. Not shown, and **not sent to the browser** |
| Shop tile in price sheets | Yes | Yes | No (no price sheets) |
| Shop look preview | Yes | Refused | Refused |
| Preview in Practice | Yes | Yes | Yes |
| A customer, or anyone signed out | Sign-in page, nothing about the product | | |

The preview carries only what the shop page carries. Rates, charges, notes, who changed what and stock above the shop's own limit never reach it, for any role. A refused `waiting` request from an Editor returns the plain preview; it does not reveal that a price is waiting.

---

## 6. What Preview must never do

1. **Show a customer a draft.** No secret link, no public address, no preview switch on shop pages (D4).
2. **Touch the real bag,** recent searches, stock or orders.
3. **Be indexed, or offer itself for sharing.** `noindex`, no share picture, no product details for search engines, not in the sitemap.
4. **Be kept.** `private, no-store`. Back after sign-out shows the sign-in page.
5. **Count.** When analytics come, preview and look pages never load them.
6. **Publish.** There is no Publish, Approve or Use button in a preview.
7. **Change the public code path.** The shop's reads keep "published only"; the preview has its own read.
8. **Keep someone signed in.** No background refresh; it asks only when the person returns or taps.

---

## 7. Loophole checklist (plan section 8)

| Area | Check |
|---|---|
| Access | Role checked on the server for the page, its inner frame, refreshes and photos. Guessed ids need sign-in first. Editor cannot get waiting prices by editing the address |
| Sign-in | 8 h and idle rules apply; Back after sign-out shows nothing; a role change takes effect at the next request |
| Money | Waiting prices are labelled and off at first; typed prices never shown as real; prices come from the same rules as the shop (`shopOptions`, `activeOffer`) |
| Stale | Refresh on return; decided, archived and published meanwhile all have words |
| Inputs | Product text is escaped as in the shop. Unknown id, look, view or size falls back or says not found |
| Visibility | Every state in section 4 has words; one status line |
| Device | 390 px with no sideways scroll; 44 px; keyboard: band first, then the page; focus returns to **Preview** on close; frame has a title for screen readers |
| Practice | Never reads or opens real data |
| Leaks | Public product, photo, search, suggestion, related and sitemap reads all refuse the draft while its preview is open |

---

## 8. Practice

- Same buttons, same page parts, filled from the practice store on this device. The two bands stack: Practice, then Preview, with their two different looks.
- "Goes well with this" shows practice products only. Nothing is asked of the real product tables.
- The look preview works for the Owner with made-up products.
- Leaving Practice or signing out while a preview is open: "Practice has ended. **Close preview**".

---

## 9. Screens and states to mock

Phone 390 × 844 and computer 1280 × 800, light and dark: `r6-<mode>-<frame>-<id>.png`.

| id | Screen / state |
|---|---|
| v-01 | Draft, ready |
| v-02 | Draft, missing photo and price |
| v-03 | Live |
| v-04 | Waiting prices on, Owner; the same product as Editor (no button) |
| v-05 | In a list, with neighbours; alone |
| v-06 | Computer: Phone size |
| v-07 | Add to bag tapped; a link tapped |
| v-08 | Loading, error, offline, signed out |
| v-09 | Archived meanwhile; price approved meanwhile; not found |
| v-10 | "Saving…", failed save, and the unsaved price guard |
| v-11 | Practice, two bands; Practice ended |
| p-01 | "why?" sheet with the tile (rate change); in Approvals |
| p-02 | Offer sheet with the tile, now and future start |
| k-01 | Look preview: Home, Collection, Product; look in use; Manager refused |

---

## 10. Owner test script

Made-up data. Phone first, then computer, then dark.

| # | Do | Taps |
|---|---|---|
| 1 | As **Asha**, open the draft RNG-0012 and tap **Preview**. Without reading twice: can customers see this? | 1 |
| 2 | Tap **Add to bag**, then the shop's menu. Read both messages | 2 |
| 3 | Tap **In a list**. Does the photo crop well? **Close preview** | 2 |
| 4 | Open a draft with no photo and no price and preview it. Is it clear what is missing? | 1 |
| 5 | Open GFT-0004 (live, Ravi's price waiting). **Preview**, then **Waiting prices** on, then off | 3 |
| 6 | Prices › Rate change › step 2, tap **why?** on a row. Look at the tile. Is that enough to judge the price? | 1 |
| 7 | Put 2 products on a 10% offer and look at the tile. Do not start the offer | 0 extra |
| 8 | Settings › Shop look: **Preview** Warm craft, look at **Collection** and **Product**, close | 4 |
| 9 | On the computer: preview any product, tap **Phone**, then **Computer** | 3 |
| 10 | Switch to **Meena** and preview GFT-0004: there is no Waiting prices button | 1 |
| 11 | Turn **Practice** on and preview a product. Could you mistake it for the real shop? | 1 |
| 12 | In the Round 6 menu: "Archived meanwhile", "Signed out", then Network **Offline** | 3 |

Note anything you had to look for and anything you doubted. **Main task cost:** see a draft as a customer = 1 tap, back = 1 tap. Today it is not possible without publishing.

---

## 11. Mock build notes

- **Files:** `src/r6.js`, `src/r6.css` (tokens only, no hex), `src/walk-r6.mjs` (called from `walk.mjs` after the r5 walk). `build.mjs` inlines `r6.js` after `r5.js` and `r6.css` after `r5.css`.
- **Shared scope.** All files run in one function scope. State in `var R6S = {…}`; exports on `var R6 = {}` beside R3 to R5 in `app.js`. **Every new top-level name ends in 6** (`fresh6`, `act6`, `sheet6`, `input6`, `band6`, `shopPage6`, `tile6`, `look6`, `STATE6`, `snap6`, and the wrappers `_act6`, `_sheet6`, `_bc6`, `_wire6`, `_reset6`, `_pc6`).
- **Do not redeclare:** `SILVER`, `SILV4`, `ROUND`, `ROUND_T`, `CH`, `REQ`, `LAB`, `META`, `CAPS`, `SCRIPT`, `STEPS`, `CHIPS`, `SHAPES`, `PARTS`, `NOUN`, `BIG`, `LOOKS5`, `uid`, `miss`, `sect`, `fld`, `tile`, `note`, `rank`, `capture`, `dirty4`, `whyBody`, `offP`, `priceTxt`, `photoTile`, `isOwner`, `isMgr`, `isEd`, `pfx`, `ensure`, `plural`, `openProduct`, `lookName5`, `btn5`, `dis5`, `off5`, `refused5`, `busy5`, `run5`, `log5`. Grep `app.js` and every `r*.js` before adding a name.
- **Replace** `previewHTML(f)` in `app.js` with a call to `R6`; keep the route `preview`, the act `preview`, `.pband`, `.app--preview` and `.shop`, because older walks use them. The mock stays in the frame; a line under the frame says "The real admin opens a new tab."
- **Reuse:** `offP` and the list's price rules for the tile (no second sum), `whyBody` (append the tile), the Round 4 offer sheet, `S.approvals` for waiting prices, the Round 3 guard and Saving states, sign-in and Refused sheets, Practice snapshot.
- **Fix with it:** `LOOKS5` gains `['chandni', 'Chandni']` first and it is the look in use; `r5-look` opens the new page, not a sheet; the "Quiet luxury" check in `walk-r5.mjs` changes to Chandni.
- **Shop colours:** `--shop-*` stay the same in both modes. Add Chandni values there, in the theme file only.
- **Control strip ("Round 6" menu):** archived meanwhile, published meanwhile, Asha approves the waiting price, preview fails to load, slow load, save fails, signed out, not found, no live neighbours.
- **Build in two parts of about 60 steps:** (A) product preview, band, tools, states, roles, Practice. (B) price tile in the sheets, look preview, remaining states, walk and shots, NOTES entry.
- **Walk checks:** each band message for each state; band always present; no `.topbar`, `.bottombar`, `.rail` or `.toasts` in a preview; Add to bag changes no state; no Publish, Approve or Use button; Editor's page source contains neither the waiting amount nor the word "waiting"; typed price absent; the tile's price equals the row's New price; look preview changes no look; Manager refused; Practice writes nothing real; shop area same colours in both modes; banned words; 44 px; no sideways scroll at 390; one status line.

---

## 12. Server build notes (the mock cannot prove these)

- **S1. Address.** `/admin/preview/products/<id>` and `/admin/preview/look/<look>`, by id, never by shop address. Under `/admin` they inherit the sign-in, `noindex`, robots and proxy rules. `openAdminPage('products.view')`; looks need the new Owner-only `settings.appearance` (Round 5 S5), and the look must pass `isThemeId()`.
- **S2. Own read.** A new `getPreviewPage(viewer, id)` in `server/admin`. It reuses the pure `assembleProduct` and `assembleDetail` (the second needs exporting). Do **not** add a "show drafts" option to `listPublished`, `getProductPage` or any other public read. A draft can lack silver, finish or category, which `assembleProduct` assumes are set: handle that in the preview read.
- **S3. Frame.** The band page holds the shop page in a frame, so phone size triggers the real phone layout and the shop page stays untouched. Allow framing by **our own site only** (`frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`) on that one inner address; everything else stays `DENY`. The inner address opened by itself redirects to the band page. **Opus review** for this header change.
- **S4. Bag and links.** A preview provider supplies an empty in-memory bag and turns actions off. It never touches `argiva-cart` or `argiva:recent-searches`. `CartProvider`, `RememberSearch` and link prefetch are not mounted.
- **S5. Photos.** Build addresses with `/admin/photo-files`, never by loosening `/photos`. Apply the live shop's sample rule. Staff photos stay `private`, one hour in that browser (known, audit).
- **S6. Editor data.** Waiting prices and offers are read only when the role has `products.price`, and left out of the reply otherwise. Fix `getProduct` and `listOffers` the same way, with a test per role.
- **S7. Headers.** `Cache-Control: private, no-store`; no search-engine data, canonical or share tags; page title "Preview", not the product name.
- **S8. Open after save.** Open the tab inside the tap (or the browser blocks it), then send it to the preview once the save answers. On failure, close it and show the message. **Refresh** only on return to the tab, never on a timer.
- **S9. Tests.** Draft open in preview while public product, photo, search, suggestions, related and sitemap all refuse it; bag storage unchanged after Add to bag; signed-out and per-role access; headers; the preview and the shop give the same page for a live product.
- **S10. Practice** builds the page in the browser from the practice store and ships in the same release. It listens to the "practice cleared" key.
- **Cost:** no new service, no storage; one extra page read per preview. Free tier holds.

---

## 13. What the owner must decide

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **Waiting prices in a preview** | (a) Asha and Ravi can switch them on, clearly labelled; Meena never sees them. (b) Approved prices only, for everyone | **(a).** It helps you judge Ravi's price on the real page before approving. It is off at first, so nobody mistakes it for the live price |
| D2 | **Prices and offers not published yet** (rate change, change many, offers) | (a) A small shop tile inside the "why?" and offer sheets. (b) A full page preview for each | **(a).** Only the price changes, so the tile shows all there is to see, with no extra page to open 38 times |
| D3 | **"In a list" view** | (a) Yes, one tap in the band. (b) Product page only | **(a).** Customers meet a piece in a list first, and a badly cropped photo shows only there |
| D4 | **Showing a draft to someone without a sign-in** (family, a friend) | (a) No. Show it on your phone or send a screenshot. (b) A secret link that ends after a day | **(a).** A link can be forwarded, and then a draft and its price are out. You can add (b) later if you miss it |
| D5 | **Shop look preview** | (a) Home, one collection and one product, with your live products. (b) One sample page | **(a).** A look changes the home page most, so one sample would hide the main difference |

Decided by the agent (changeable on request): one preview tab, reused; it refreshes when you come back; links and bag look normal but are off; no Publish or Use button in a preview; no Preview button on list rows; previews are not written to History, because nothing changes.

## Owner decisions, 2026-12-23

Owner said "go with yours": D1 to D5 are taken as recommended in this spec (D1 waiting prices for Owner and Manager only, off at first; D2 small shop tile in the sheets; D3 "In a list": yes; D4 no link without a sign-in; D5 look preview shows home, one collection, one product).
