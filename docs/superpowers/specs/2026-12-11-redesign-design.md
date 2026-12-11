# ARGIVA redesign: design

Status: **approved by the owner, 11 December 2026**, with the two notes in section 10. Written 11 December 2026; checked by a second reader.
Evidence: [audit](../../../sdd/redesign/audit.md), [teardown](../../../sdd/redesign/teardown.md), [chosen look](../../../sdd/redesign/looks/c.html). Log: [sdd/redesign.md](../../../sdd/redesign.md).

## Why

The shop looks plain and dated, shows no jewellery, and can't take anyone past the cart. The admin is slow and wordy. Nothing is known about what shoppers do. The owner wants a simple, stunning, smooth and modern shop that people remember.

**Success:** a first-time visitor from Instagram, on a phone, understands what ARGIVA is and puts a piece in the bag in under a minute; the owner adds a piece from a phone without help; and the look can be replaced later without touching how the shop works.

## Goals

1. The Chandni look across the shop, with anklets leading.
2. Fewer taps (table below).
3. Design kept apart from the working parts.
4. Real photos reach shoppers, with rules that keep them looking good.
5. Checkout up to the review screen.
6. Know what shoppers do, with their consent.
7. An admin that feels instant.

**Not now:** taking payment, saving orders, holding stock, order screens, customer accounts, reviews, coupons, referrals, film, more than one theme, a page builder, languages other than English, choosing colours or fonts in admin.

**It fails if:** it looks like a template; shoppers see a piece they can't receive; a redesign breaks prices or stock; anything costs money to run; or it invents a claim (BIS, free returns, lifetime exchange, reviews).

## Limits

- ₹0 to run. Next.js, React, Postgres, Cloud Run and Cloudflare R2, as today.
- The database is in Singapore and the site in Mumbai. The database host offers no Mumbai region in its current list, so **every database trip costs time** and must be spent carefully.
- WCAG 2.2 AA. On a mid-range phone on 4G: LCP under 2.5 s, CLS under 0.1, INP under 200 ms, Lighthouse 90+ for speed and accessibility.
- Brand wording starts from today's. No cash on delivery, no preference returns; silver content rules in `docs/brand-content.md` section 5 stand.
- Existing pricing, approval, sign-in, history and publishing rules don't change.
- Every new admin feature also works in the practice playground.
- The shop stays closed to the public throughout.

## Approaches considered

| Choice | Options | Picked |
|---|---|---|
| Home page | Long scroll film; magazine; straight to shop; **one striking screen, then shop** | The last. Film hides 100+ pieces; owner wants simple |
| Look | A Blue cloth; B Rang; **C Chandni with B's opening** | Owner's pick, 11 December |
| Pictures | Page builder; wait for photos; **fixed picture slots with rules** | Slots: always looks designed, simple to use |
| Design and core | Theme engine; **two layers with a one-way rule** | Two layers: a new look means new pages, never new rules |
| Tracking | Own system; Google Analytics with Clarity; **PostHog, Germany** | PostHog: funnels, recordings and free in one tool. Own system is more to build; Google plus Clarity is two tools and two consents |

## 1. Two layers

```
   design  (pages, components, motion, colours)
      |    asks for data, sends actions
      v
   core    (catalogue, price shown, availability, bag, checkout, tracking)
      |
      v
   database, storage
```

- The core never imports from the design. A lint rule enforces this.
- The design never works out a price, an offer, stock or whether something can be bought. The core hands it finished answers, such as "₹1,290, was ₹1,490, 3 left to choose, can be added".
- Shop data functions take plain inputs and return plain data, with no HTML or styling.
- Colours, type, spacing and motion come from `packages/design-tokens`, cut to one theme. The theme-switching code goes.
- **Proof:** the core's tests contain no screen code, and pass unchanged when only the design changes.

What moves: bag logic out of `components/cart/cart-context.tsx`; "can it be bought" out of `product-detail-client.tsx`; shop queries out of `apps/web/src/lib/catalog.ts`. The exact folders are the builder's choice.

**The shop switches to the new product tables** (`catalog_products` and its sizes, pieces, photos, offers) with the rules already agreed for Stage 4: "From ₹…" for pieces sold individually; a piece can be in a bag once; sold-out sizes stay visible with an enquiry link; price unavailable when never priced; the owner's choice of what to show (weight, per pair, breakdown lines); filters appear only when used; the bag moves to the current price with a notice. Old product tables and pricing code are removed only after the switch works.

## 2. The look

The reference is [looks/c.html](../../../sdd/redesign/looks/c.html); this section settles what it leaves open.

- **Idea:** silver is *chandi*, the moon is *chand*. The page begins at night and turns to day as shopping starts.
- **Colour:** night `#0e1538`, dusk `#4a5aa6`, day `#eef1f8`, ink `#141c3d`, action `#232f66`, moonlight `#f1f4ff`. One family of blues; silver is the brightest thing.
- **Type:** Bellefair for headlines, Figtree for everything else, served from our own site.
- **Shape:** round moon, arched product pictures, pill buttons.
- **Signature:** the anklet chain drawn between sections, and the bag as a small bell that swings when something is added.
- **Motion:** 180 ms for touches, 350 ms for sheets, 700 ms for the opening piece. Nothing moves by itself except the gentle sway of the opening piece. All still under reduced motion.
- **Voice:** warm, plain, short.
- **Never:** carousels of banners, pop-ups on arrival, more than one floating button.

**Parts to build:** product card, photo gallery, sticky buy bar, size sheet, filter sheet, bag drawer, search panel, message toast, loading placeholders, empty screens.

## 3. Taps

| Journey | Today | New |
|---|---|---|
| Home to any product | 2 to 3 | 2 |
| Search to product, phone | 5 | 2, plus typing |
| Listing to bag | Not possible | 1, or 2 with a size |
| Product to bag | 1 to 2 | 1, or 2 with a size |
| Bag to review | Not possible | 2 screens |

Moving between pages never reloads the whole site. The bag and wishlist stay on the device; no account needed.

## 4. Shop pages (phone first)

### Home
1. **Opening.** Moon, one piece, "Generations of Silver. A New Story to Wear." Collection names below; tapping one changes the piece and the button ("Shop rings"). Anklets first. All within the first screen.
2. New pieces: six, with one-tap add.
3. One large worn picture.
4. Shop by price: three amounts the owner sets.
5. Gift finder.
6. "What's in your silver?": 92.5, 80, 60.
7. "We film your parcel being packed."
8. The family, in three lines, then Our Story.

A **festival banner** appears under the opening only when the owner schedules one.

### Collection
Name and one line; filter and sort in a sheet; two columns on a phone, three or four on a computer; a large worn picture after every eight pieces, when there is one. 24 pieces load, then "Show more". The address keeps the filters, so a link can be shared.

### Product
Swipe photos, with zoom. Then name, price, silver content and weight together; size or piece; buy bar always in reach. Then Ask on WhatsApp, "what's in it", size guide, care, returns in plain words, packing video promise, and "goes well with" (same collection). Because Instagram visitors land here, the page must make sense alone: the brand line and collections sit at the foot.

No delivery date is shown until a courier is chosen.

### Search
A panel over the page. Results with pictures as you type, forgiving small spelling mistakes. Before typing: recent searches on this device and the owner's suggested words. No results: say so, offer collections and WhatsApp.

### Bag and checkout
- **Bag drawer:** pictures, sizes, quantity, total, notices about changed prices or sold pieces.
- **Screen 1, delivery:** name, phone, email, pincode, address. The pincode fills city and state from a list kept in our own database; typing by hand always works. India only.
- **Screen 2, review:** pieces, address, shipping ("shown before you pay" until the owner sets a fee), total. The final button is switched off and says "Payment opens soon". The core re-checks prices and stock here.
- Details stay in that browser tab only and are never sent to tracking or saved by us.

### Sharing
Links shared on WhatsApp and Instagram show the piece's photo, name and price. An **Instagram page** (`/links`) lists the newest pieces and collections. Google gets product details, without invented ratings.

## 5. Pictures and brand settings

**Slots.** Each has a fixed shape:

| Slot | Shape | If empty |
|---|---|---|
| Product, alone | 4:5 | The piece can't be published (today's rule) |
| Product, worn | 4:5 | Simply left out |
| Opening piece, one per collection | Square, see-through background | The collection's newest product photo, inside the moon |
| Large worn picture, home and per collection | 4:5 phone, 16:9 computer, from one upload | A labelled stock scene on home; left out elsewhere |
| Family | 4:5 | Words only |

**Upload checks**, in plain words: too small (under 1,200 px on the short side), too dark or too bright, blurry. These warn, with how to fix it; only the size stops an upload. A shape preview shows the crop, and the person can move it.

**Samples.** A sample mark on a photo shows "Sample" to shoppers and stops that product being published in production. Staging gets about 12 sample products, using the drawn silver, so every page can be judged before real photos arrive.

**Photo delivery.** Shoppers get photos of published products only, sized for their screen, cached at Cloudflare so most views never reach the server. Unpublishing stops new visitors getting them within an hour.

**Admin, Look:** name, logo, Instagram, WhatsApp number, headline, price shelves, suggested search words, slot pictures, festival banner with dates. Owner only, with preview, and recorded in History. Colours and fonts change in one settings file, by a developer.

The current logo shows large on Our Story; the menu uses the name in text until a clean logo is uploaded.

## 6. Marketing

| Idea | Impact | Effort | When |
|---|---|---|---|
| Good link previews | High | Low | Now |
| Ask on WhatsApp | High | Low | Now |
| "We film your parcel" | High | Low | Now |
| Shop by price | High | Low | Now |
| What's in your silver | Medium | Low | Now |
| Instagram page | Medium | Low | Now |
| Festival banner | Medium | Medium | Now |
| Gift finder | Medium | Medium | Now |
| "Only one like this", when true | Medium | Low | Now |
| New-arrivals list on WhatsApp or email | Medium | Medium | After payment |
| Photo reviews, saved-bag reminders, referrals | High | High | After payment |

The gift finder asks who, occasion and budget, then filters by the owner's occasions and prices. "Who" only changes the wording until products carry that detail.

## 7. Tracking

- **One place:** a single typed function the design calls, such as `track('bag_added', …)`. No screen knows about PostHog.
- **Consent first:** nothing loads until the visitor agrees. A small strip, never covering the page, with equal "Yes" and "No". A footer link changes it. Refusing changes nothing else.
- **Never sent:** name, phone, email, address, pincode, search text that looks like a phone or email. Typing is hidden in recordings; checkout and admin are never recorded.
- **Free limit:** 1 million events and 5,000 recordings a month. No payment card, so reaching it loses data and never costs money.
- Data is kept in Germany, and the privacy policy draft says so. The owner should have a lawyer confirm the DPDP wording before opening.

**Events** (`thing_done`): `page_viewed`, `piece_seen`, `piece_opened`, `photo_swiped`, `photo_zoomed`, `size_guide_opened`, `filter_used`, `searched` (words, number found), `gift_finder_used`, `bag_added`, `bag_removed`, `wishlist_added`, `whatsapp_tapped`, `checkout_started`, `delivery_done`, `review_seen`, `error_shown`. Scroll depth and angry repeated taps come from PostHog itself. Pieces carry code, collection, price band and where they were tapped.

**Admin, Insights:** visitors to bag to review; most seen against most added; searches that found nothing; interest by collection and price; new against returning; where people came from. Refreshed hourly.

## 8. Admin

- **Home:** what needs doing (approvals, drafts, missing photos, low stock), then this week's Insights. The guide shrinks to one line. Order and revenue cards arrive with payment.
- **Products:** one table; change price and stock in place; filter, search, saved views, tick several. 50 at a time, fetched from the server.
- **Add a product:** one screen with photos at the top, the few required answers, the rest folded, and a live preview of the card. Drafts save by themselves.
- **Find anything:** ⌘K on a computer, a search button on a phone: products, screens, actions.
- **Speed:** every tap shows a response within 200 ms; the page frame at once, data after. **At most 5 database trips one after another per screen**, tested. Changing a price shows immediately, and goes back with a reason if refused.
- **Approvals stay:** a Manager's price change in the table becomes a request and says so; Catalog Editors can't edit prices.

**Helpers:** `cmdk` for ⌘K (small, accessible). Charts, motion and drag-and-drop need no library: simple drawings, CSS and the browser do it. Postgres's own similarity search forgives spelling. GSAP and full component kits were left out, as weight for little gain.

## 9. Order of work

Changed by the owner on 11 December: the shop's redesign comes first, everything else after. **Where this section differs from an earlier one, this section applies.**

### Now: the shop

| Part | Delivers | Done when |
|---|---|---|
| 1. Groundwork | Core kept apart from design; shop reads the products and photos added in admin; sample products on staging; one theme; WhatsApp switch | Rules' tests pass; a photo added in admin appears in the shop |
| 2. Home, collections and search | The moonlight look, sharing, gift finder, shop by price | Tap and speed targets met with 200 sample products |
| 3. Product page | Photos, sizes, sticky buy bar, details | A visitor from an Instagram link can choose and add without leaving the page |
| 4. Bag, checkout, practice order | Bag drawer, delivery, review, confirmation | A guest goes from bag to confirmation in 3 screens |

Name, logo, wording, slot pictures and price shelves sit in one settings file for now. The festival banner waits for the admin work.

### WhatsApp switch

Admin Settings gets **Show "Ask on WhatsApp": Yes or No**, and the number. One switch for the whole shop, No at first. It can't be Yes without a valid number. With No, every WhatsApp button and link disappears with no gap left behind. Owner only; recorded in History; also in the playground.

### Practice order

This replaces "the final button is switched off".

- The review screen shows "Payment: coming soon" and a **Place practice order** button.
- It opens a confirmation saying **"Practice order. Nothing has been bought and no payment was taken."** It empties the bag.
- Nothing is saved or emailed, and stock doesn't change. Delivery details are forgotten.
- In production the button is replaced by "Payment coming soon", so a real shopper can never think they have bought something.

### Later, in this order unless the owner changes it

1. Admin redesign and speed (section 8), with admin Look, upload checks and festival banner (section 5).
2. Payment, real orders, stock holding, order emails and admin order screens (roadmap Phases 5 and 6a).
3. Tracking and Insights (section 7).
4. The rest of the roadmap in `docs/plans/README.md`.

Each part has its own plan and ends with tests, phone and computer screenshots against the reference, the Impeccable check, documents and the code map.

## 10. The owner's notes on approval

These override anything above that disagrees.

1. **Pluggable looks.** The style must be easy to change, for example for a festival. So the existing theme system (`packages/design-tokens`, `data-theme`) **stays**, replacing "one theme" and "the theme-switching code goes" in sections 1 and 9. Chandni is added as a look and becomes the default. A festival look can change colours, fonts, pictures, ornament and the opening without editing a page or the core.
2. **Reuse over rework.** Keep what works. Move or rewrite existing code only where the redesign needs it; section 1's moves are done only when a part touches that code.

## Settled details (the writer's calls)

1. **Pincodes:** a file in the repository, made once from India Post's public directory and loaded by a migration. Not maintained in admin. Check its licence first; if it can't be used, the person types city and state. No outside service is called.
2. **Core and screens:** the core is plain TypeScript, with no React. The bag is a small store in the core with a thin React connection in the design. Pages are fetched on the server. The bag is re-checked by one server request when the drawer or review opens, not on every page.
3. **Samples:** the mark is stored on the photo. Publishing is refused, and public photo delivery is refused, when `APP_ENV` is `production`. Sample products come only from a script that refuses to run in production.
4. **Photo delivery:** the site answers a public address for published products' photos, using the 400, 1200 and 2000 px copies already made at upload; the existing Cloudflare Worker caches them for at most an hour. The storage bucket stays private. No paid image resizing. This revises ADR 0019's staff-only rule for published photos only.
5. **Switching tables:** no migration of old products. The old tables hold no products entered by the owner; admin writes only to the new ones. "Shop shows real products" means products from the new tables, which are samples until the owner's are ready. Confirm the old tables are empty on staging before removing them; if not, stop and ask.
6. **Spelling help:** uses Postgres `pg_trgm`, switched on by a migration. If the host refuses it, match in the server over the product names already loaded; 2,000 is small.
7. **A database trip** is one wait for the database. Queries sent together count as one; each step of a transaction counts as one. A test counts them for every admin screen, sign-in checks included.
8. **"Only one like this"** shows only when exactly one piece of a sold-by-piece product is available. The gift finder's "who" has no tags for now.
9. **Consent:** before "Yes", and after "No", PostHog's code isn't loaded, no identifier is made, and no request goes to it. Tests assert zero requests. The privacy policy work is a paragraph added to the existing draft.
10. **Impeccable** is in `.github/skills/impeccable`. It passes when its checker reports nothing new and its audit has no P0 or P1.
11. Dates use India time. Admin Look settings get their own table and appear in History.
12. "Old tests pass" in Part 1 means the rules' tests (prices, stock, permissions, publishing). Tests of screens being replaced are rewritten.

## Left to the builder

Folder names, exact database columns, caching method, animation technique, test layout, and anything here described by its result rather than its method.

## Open, and not blocking

WhatsApp number, shipping fee, price-shelf amounts (₹1,000, ₹2,000 and ₹5,000 until changed), real photos, size guide facts, legal details. Each has a safe empty state.
