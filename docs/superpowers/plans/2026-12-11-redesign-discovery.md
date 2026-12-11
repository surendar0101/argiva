# ARGIVA redesign: plan up to the design choice

## Context

The shop looks plain and dated, buying takes too many taps, the admin is tedious, there is no customer analytics, and there is no checkout. The goal is a simple, striking jewellery shop with the calm and speed of the Apple Store, at ₹0 running cost. It does not copy the MacBook Air page: long scroll storytelling suits one product, not 100+, and it hides the jewellery.

**Approving this plan approves steps 1 to 5 only.** They produce research, documents and three sample screens. No shop code changes until you pick a direction and approve a written design.

## What you decided

- Plan and build up to the checkout screen; decide the payment type later. Bag, then delivery details (guest, pincode fills city and state), then review. The last button is switched off on staging until then. Taking payment, holding stock, saving orders and the admin's order screens all wait for that decision.
- Keep the name. Use the current logo for now, replaceable by a setting (no trademark yet).
- One excellent design instead of three switchable themes.
- Keep the design separate from the shop's working parts.
- Start with stock pictures. Your own photos replace them later, following a guide I write.

- No opening film for now. Simple, stunning and eye-catching, with marketing built in.
- Four messages to carry: three generations, modern everyday pieces for young women, honest purity and weight, meaningful gifts.

- **Build on today's site; it isn't all scrap.** The audit also lists what works and stays. Starting list: the wording, collection names and order, purity and weight facts, the slide-out cart, filters, the sticky buy button, accessibility work.
- **Wording starts from today's site** and is improved along the way, not rewritten first.
- **Smooth, interactive and modern:** instant response to every tap, no full page reloads, gentle transitions, swipeable photos.
- **Design changes often; functionality rarely.** The core is robust, well tested, and untouched by a redesign. Its tests must pass unchanged when only the design changes.

## The home page

**One idea joins the four messages: silver handed on.** The headline starts as today's: **"Generations of Silver. A New Story to Wear."** The one in the sketch below is an alternative to try in one of the three looks. Each message has one job:

| Message | Where it works |
|---|---|
| Three generations | The headline, a short family section, Our Story |
| Modern, young | The pictures: pieces worn with jeans, kurtas and office wear |
| Honest silver | Purity and weight beside every price |
| Gifts | The reason to buy today: gift finder and festival banner |

```
+--------------------------+
| ARGIVA         search bag|
| [                      ] |
| [  one huge photo:     ] |
| [  silver, worn today  ] |
|  Three generations       |
|  of silver.              |
|  Now it's your turn.     |
|  [ Shop new in ]         |
| (o)   (o)   (o)   (o)  > |
| Anklet Ring Chain Ear    |
+------ first screen ------+
| New in                   |
| [photo]      [photo]     |
| 92.5 · 4.2g  92.5 · 6g   |
| Rs      [+]  Rs      [+] |
| [ worn photo, full     ] |
| [ width: College to    ] |
| [ work               > ] |
| Under Rs X | Rs Y | Rs Z |
| [ Find a gift: 3 taps  ] |
| What's in your silver?   |
| Three generations      > |
+--------------------------+
```

What makes it stunning without film: one huge picture with very large type, sections that change colour as you scroll, and one signature, a fine anklet chain drawn between sections with a small bell that moves on add to cart. Still for anyone who has reduced motion on.

## Marketing, in priority order

**At launch, all free**
1. **Shop by price:** "Under ₹X" shelves; you set the amounts.
2. **Gift finder:** who, occasion, budget, then matching pieces.
3. **"What's in your silver?"** A plain guide to 92.5, 80 and 60.
4. **"We film your parcel being packed."** Already your policy, and unusual. A headline promise, not small print.
5. **Festival banner** you schedule in admin.
6. **Instagram link page** and good previews when a link is shared.
7. **Ask on WhatsApp** on every piece (needs your number).
8. **"Only one like this"** on pieces sold individually, shown only when true.

**After real orders:** photo reviews, saved-bag reminders with consent, refer a friend.

**Never:** fake countdowns, invented reviews, pop-ups on arrival, spin-the-wheel.

## Is the photo idea right? Yes, with four corrections

| Your idea | Verdict | What I'll do |
|---|---|---|
| The site adapts to whatever you upload | Half right. No layout makes a poor photo look premium | Each picture position is a **slot** with a fixed shape, minimum size and rules. Admin checks the photo on upload and says what to fix |
| Start with stock jewellery | Right for scenery. Wrong for items on sale: buyers would be shown a piece they won't receive, and Indian e-commerce rules require images to match the goods (confirm before launch) | Stock is allowed in story scenes. Stock on a product is labelled "sample", shows on staging only, and blocks publishing on the live shop |
| Not having a camera is a problem | It isn't. A phone, window light and white card are enough | A beginner's photo guide, with a pass/fail example for each shot |
| Design can change at any time without touching the core | Right. But a new look still means rebuilding the visible pages; only colours, fonts, logo, pictures and wording change by settings | Separate the two layers. No theme engine or page builder now |

### How a slot adapts

```
You upload              The page shows
good photo         ->   large photo with gentle movement
nothing yet        ->   stock scene (story areas)
                        no product for sale (shop areas)
film, later        ->   can fill the same place, no redesign
```

### Ways considered

1. **Fixed slots, as above (my pick).** Always looks designed, and simple to use.
2. **Free page builder in admin.** Most flexible, but a large build, and it is easy to make ugly pages.
3. **Wait for real photos.** Most truthful, but nothing moves until then.

## Keeping design and core separate

- **Core:** catalogue, prices, cart, checkout, orders and analytics. No colours, layout or page code in it. `packages/domain` and `packages/pricing` already work this way.
- **Design:** pages, components, motion and tokens. It asks the core for data and never works out a price or stock itself.
- **To fix:** cart logic sits inside a screen component (`components/cart/cart-context.tsx`), the product screen decides for itself what can be bought (`product-detail-client.tsx`), and shop queries live in the web app (`lib/catalog.ts`).
- A lint rule stops the core importing design code.
- Brand settings (name, logo, colours, fonts, slot pictures) sit in one place.

## Steps

**1. Record decisions.** Update `sdd/state.json` and start `sdd/redesign.md`. Mark roadmap Stage 4 as replaced. Note which old rules change: no-stock rule (`docs/design/imagery.md`), three themes (ADR 0011), old look (`DESIGN.md`), word-for-word copy.

**2. Audit today's site.**
- Run a fresh copy with the existing browser-test setup (`apps/web/e2e`: test database, sample products, test staff). The server already on port 3000 dates from 9 December, before Stage 3, so it isn't used.
- Screenshot every shop and admin screen at 390 and 1440 px into `sdd/redesign/audit/`.
- Count taps for each journey in your brief; record "not possible" where a step doesn't exist.
- Measure admin speed: page weight, database queries per page, response times. Report causes; fix nothing yet.
- Run the Impeccable audit and critique. Rank problems by severity, and list what works and should stay.

**3. Competitor teardown.** Visit the nine jewellers and both Apple pages in a real browser, and say which ones blocked me. One page: 10 patterns to adopt, 5 to avoid.

**4. Photo guide, first version**, in `docs/photo-guide.md`. Written for a beginner with a phone: household set-up, two must-have shots per piece (alone, then worn), mistakes to avoid, how to upload. Slot shapes are added after you pick a direction. Also a list of stock pictures with source and licence.

**5. Three looks for the same home page.** The layout above, drawn three clearly different ways (fonts, colours, picture style, motion, tone), phone and desktop, as throwaway pages with stock scenes. If one looks like a template, I redo it before showing you.

⛔ **Stop.** You get a short summary, the screens and one batch of questions: the remaining brand questions (hero pieces, WhatsApp number, customer sources) and your pick of direction.

## After your pick (each gets its own approval)

| Order | What | Needs from you |
|---|---|---|
| 1 | Written design: tap targets, page layouts, analytics choice, marketing list to prioritise | Approval |
| 2 | Core separation, brand settings, design system | Nothing |
| 3 | Photo slots, upload checks, photos shown in the shop | First phone photos, if ready |
| 4 | Home, listing, product page, search | Nothing |
| 5 | Cart and checkout, up to the review screen | Shipping fee, or "to be confirmed" |
| 6 | Analytics and consent banner | Nothing |
| 7 | Admin redesign, every new feature also in the practice area. Order and revenue cards come with payment | Nothing |
| Later | Payment and orders, before the shop opens | Your choice of payment types |

Each part is tested, checked against the speed and accessibility targets in your brief, and documented. I never commit or push.

## Two things to know

- **Logo:** the file is a picture on a cream background with fine metal shading. It will blur at menu-bar size, so the menu uses a clean text version of the name; the full logo appears large where it looks good.
- **Trademark:** changing the logo later is easy. Changing the *name* is not: it is in your web address, email and Instagram. Please do the free IP India search (class 14) before spending on packaging or ads.

## How we'll know steps 1 to 5 are done

- Every shop and admin page in `apps/web/src/app` has a phone and desktop screenshot.
- Every journey in the brief has a tap count or "not possible".
- Every teardown claim comes from a page I opened.
- `git status` shows changes only in `docs/` and `sdd/`.
- `sdd/state.json` is valid JSON and shows the current step.
