# Redesign Part 3, The Product Page: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A visitor who taps an Instagram link lands on one piece, sees it well, chooses and adds it to the bag without leaving the page, and still understands what ARGIVA is.

**Architecture:** The page stays a server component that reads one piece and its neighbours in two database waits. Small browser parts exist only where someone swipes, zooms or taps: the photo strip, the size choice and the buy bar. What can be bought, what is left and whether "Only one like this" shows are rules in `packages/domain`; the page only draws the answers. Existing parts (`ProductGallery`, `ProductDetailClient`, `StickyMobileCta`, `VariantSelector`, `SizeSheet`, `ProductTile`, `AskOnWhatsapp`) are reworked in place, not replaced.

**Tech Stack:** Next.js 16, React 19, CSS modules (scroll-snap, `<dialog>`, `<details>`), Vitest, Playwright. No new libraries.

**Spec:** [2026-12-11-redesign-design.md](../specs/2026-12-11-redesign-design.md), sections 3, 4 (Product, Sharing), 5; sections 9 and 10 override. Visual reference: [c.html](../../../sdd/redesign/looks/c.html) and `c.css` for type, colour, tiles, pill buttons and the bag bell (the reference has no product page, so layout follows the product tile and sheet already built in Part 2). Wording: [brand-content.md](../../brand-content.md) only.

## Global Constraints

- **Never `git commit` or `git push`.** Work stays uncommitted on `redesign-part-3`; review ranges are git tree snapshots.
- Commands: `npx --loglevel=error pnpm@12.16.1` (written `pnpm`). Database tests: `E2E_POSTGRES_URL=postgres://argiva:argiva_ci_only@127.0.0.1:55441`, never port 5432. Leave servers on 3000 and 3205 alone.
- Subagents: `model: "sonnet"`; `"opus"` only for the one final review. Each task is sized to finish in about 60 agent steps; if a run goes past that, start a fresh agent for the fix.
- Looks are swappable through tokens only: no look or theme id in a page or component; nothing under `src/lib`, `src/server`, `packages/domain` or `packages/pricing` imports design code (lint). The core never imports design.
- Every colour through `--argiva-*`. No hard-coded URLs, phone numbers, prices, or Instagram address: they come from config, settings or `shop-content.ts`. The admin looks the same as today.
- Wording comes from `docs/brand-content.md` only. Never invent a policy, price, certification, hallmark, rating, review or delivery date. Silver is described only by `generateCompositionLabel`. Policies marked "(proposed)" are shown as written and linked to the full policy page; the owner confirms them before opening (see questions).
- Pricing, stock, publishing and sign-in rules don't change. Migrations only add (this part expects none). Free tier only. Reuse what works; no new npm libraries without a stated reason (none expected).
- WCAG 2.2 AA (including 2.4.11 focus not obscured by the buy bar, 2.5.8 target size), tap targets at least 44 px, all motion under `prefers-reduced-motion`. Phone first: 390 px, then 1440 px.
- Speed: LCP under 2.5 s on a phone with real-size photos, CLS under 0.1, INP under 200 ms, at most two database waits one after another per page. A missing or unpublished product answers 404: **no `loading.tsx` in `products/[slug]`** (it makes Next answer 200 first).
- Every task ends with `pnpm lint`, `pnpm typecheck` and its tests passing, and `sdd/state.json` and `sdd/redesign.md` updated (validate the JSON).

## Review Focus

1. **Price, stock and what can be added** (opus reviewed with the final review): the buy bar, the size choice and the sheet use `canAdd` and `quickAdd` only; no second copy of the rule; a null price never shows a button that works. (Tasks 1, 4, 5)
2. **A sample photo reaching the public in production:** page, preview tags, structured data and sitemap never carry one. (Task 9)
3. **A piece already in the bag, or a size sold out while the page is open:** quantity never passes what exists; the message says it is already there; the chosen size can't silently change to another. (Tasks 4, 5)
4. **Missing facts:** no photo, no weight, no care text, no collection neighbours, no WhatsApp number, price unavailable, one size only: each section is left out or says so, with no empty frames or gaps. (Tasks 3, 6, 7)
5. **The buy bar hides nothing:** it never covers the focused field, the footer links or the toast; it does not move the page when it appears. (Task 5)
6. **Odd addresses:** `/products/..%2f`, an unknown code, a draft, a retired collection: 404 or the normal page, never an error page. (Tasks 2, 8)

## Rulings

| Choice | Why | If wrong |
|---|---|---|
| One read function for the page: the piece, its same-collection neighbours and all their parts come in two waits (first the listing queries together, then one parts read for every id) | The spec's limit is two waits; today `getProductBySlug` already uses both, so "goes well with" needs the reads merged, not added | Fall back to the neighbours loading after the page through a streamed section |
| A piece with several sizes has none chosen at first; the bar says "Choose a size" and opens the size sheet from Part 2. A piece with one addable choice is chosen already | "1 tap, or 2 with a size" without buying the wrong size by accident; reuses `SizeSheet` and `quickAdd` | Preselect the first addable size, as today |
| Adding shows the toast and swings the bell; the bag drawer does not open | The visitor stays on the page; matches the list's one-tap add. Part 4 rebuilds the drawer | Reopen the drawer after adding |
| Photos are a scroll-snap strip with a position counter; zoom is a native `<dialog>` showing the 2000 px copy, panned by scrolling and pinch, with a "Close" button | No library; works with a keyboard and screen reader; honours reduced motion | Add a gesture library only if pinch proves unusable in the browser tests |
| Details are native `<details>` blocks: the text is in the HTML without JavaScript, so search engines read it | Fast, accessible, no state to keep | None |
| Size guide is built from facts we hold (each size's weight, the piece's dimensions); with none, the block is left out. No generic chart | Nothing may be invented; size facts are an open owner item | Add the owner's chart in `shop-content.ts` |
| Care and returns: the product's own text if the owner wrote it, else the brand text from brand-content sections 7 and 8 in short form with a link to the policy page | Always something true to say; never a made-up promise | None |
| "Goes well with": up to four other published pieces of the same collection, addable ones first; hidden if none | Spec says same collection; no tag data exists yet | Later by occasion |
| In production, structured data and the preview image use only non-sample photos; elsewhere samples are allowed (staging is already `noindex`) | Matches the spec's "published, non-sample only in production" | None |
| The page keeps the `ProductPageProps` and `/products/[slug]` address; breadcrumbs stay | Existing links and sitemap keep working | None |

---

### Task 1: Rules the page needs, in the core

**Files:** Modify `packages/domain/src/shop.ts`, `shop.test.ts`; `packages/domain/src/index.ts` if a name is new.

**Interfaces, produced:**

```ts
/** True only for a sold-by-piece product (every option id starts 'piece:') with exactly one option that canAdd. */
export function onlyOneLikeThis(options: readonly ShopOption[]): boolean;
/** What the page starts with: the option already chosen, or none when the shopper must pick. */
export function startingChoice(options: readonly ShopOption[]): ShopOption | null; // 'one' from quickAdd → that option; 'choose' or 'none' → null
/** The bar's label and whether it works: 'Add to bag' | 'Choose a size' | 'Sold out' | 'Price unavailable'. */
export function buyBarState(options: readonly ShopOption[], chosen: ShopOption | null): { label: string; action: 'add' | 'choose' | 'none' };
/** The price line: a chosen option's price, else 'From ₹…' across the addable ones, else null. */
export function priceToShow(options: readonly ShopOption[], chosen: ShopOption | null): ShopPrice | null;
```

- [ ] **Step 1:** Failing tests in `shop.test.ts`:

```ts
expect(onlyOneLikeThis([piece('a', 1), piece('b', 0)])).toBe(true);              // one available of several pieces
expect(onlyOneLikeThis([piece('a', 1), piece('b', 1)])).toBe(false);             // two available
expect(onlyOneLikeThis([piece('a', 0)])).toBe(false);                            // none available: sold out, not "only one"
expect(onlyOneLikeThis([size('s', 1)])).toBe(false);                             // sold by size, never says it
expect(onlyOneLikeThis([piece('a', 1, { pricePaise: null })])).toBe(false);      // cannot be added
expect(startingChoice([size('s', 5)])?.id).toBe('size:s');                       // one addable size is chosen already
expect(startingChoice([size('s', 5), size('m', 5)])).toBeNull();                 // several: shopper picks
expect(startingChoice([size('s', 0), size('m', 5)])?.id).toBe('size:m');         // sold-out ones don't count
expect(buyBarState([size('s', 5), size('m', 5)], null)).toEqual({ label: 'Choose a size', action: 'choose' });
expect(buyBarState([size('s', 0)], null)).toEqual({ label: 'Sold out', action: 'none' });
expect(buyBarState([size('s', 5, { pricePaise: null })], null)).toEqual({ label: 'Price unavailable', action: 'none' });
expect(priceToShow([size('s', 5, { pricePaise: 100 }), size('m', 5, { pricePaise: 200 })], null)).toEqual({ paise: 100, wasPaise: null, from: true });
expect(buyBarState([], null).action).toBe('none');                               // no options: nothing throws
```

- [ ] **Step 2:** Run. Expected: FAIL. Implement as pure functions beside `quickAdd` and `canAdd`; reuse `shopPrice` inside `priceToShow`. The test file has no screen code.
- [ ] **Step 3:** `pnpm --filter @argiva/domain test`, lint, typecheck. Expected: PASS, and no existing domain test changed.

### Task 2: One read for the page, in two waits

**Files:** Modify `apps/web/src/lib/catalog.ts` and its tests (`catalog.test.ts`, the integration test that counts waits).

**Interfaces, produced:**

```ts
export interface ProductPageData { product: ProductDetail; related: CatalogProduct[]; collections: Category[] }
/** The piece, up to four other published pieces of its collection, and the active collections. Null when missing, unpublished or in a retired collection. Two waits. */
export const getProductPage = cache(async (slug: string, db?: Database): Promise<ProductPageData | null> => { /* ... */ });
export const RELATED_LIMIT = 4;
```

`getProductBySlug` stays (the sitemap and tests use it); `getProductPage` shares its listing and `readParts` helpers.

- [ ] **Step 1:** Failing integration tests: an unknown code, a malformed slug (`..%2f`, 200 characters, `'; drop table`), a draft and a retired collection's product each return `null`; a published piece returns itself and not itself in `related`; `related` holds only the same collection's published pieces, at most 4, addable ones first, then newest; a collection of one piece gives `related: []`; the query count for a found piece is two waits and for a missing one is one wait (count as the existing catalogue tests do); `collections` is the cached `getCategories` result (no extra wait when already read for the footer).
- [ ] **Step 2:** Implement. Wait 1: the listing query for the code, and in the same `Promise.all` the neighbours' listing (same category as a subquery on the code, `code <> this`, limited a little over four, published, collection active). Wait 2: one `readParts` over the piece's id and the neighbours' ids together. Assemble with the existing `assembleProduct`; sort the neighbours in memory. Photo, worn photo and price come from the existing assembly.
- [ ] **Step 3:** Tests pass, including the existing catalogue and product tests unchanged.

### Task 3: Photos that swipe and zoom

**Files:** Modify `components/product/product-gallery.{tsx,module.css}` and `product-gallery.test.tsx`; create `components/product/photo-zoom.{tsx,module.css}`, `photo-zoom.test.tsx`; modify `lib/shop-photos.ts` and its test.

**Interfaces, produced:**

```ts
// shop-photos.ts
export function photoAlt(name: string, photo: { alt: string }, index: number, total: number): string; // the owner's alt when written, else "{name}, photo {n} of {total}"
export function zoomSrc(photo: ShopPhoto): string; // the widest stored size in srcSet, else src
// product-gallery.tsx
export function ProductGallery({ name, photos }: { name: string; photos: ShopPhoto[] }): ReactNode; // client part only for the counter and zoom
```

- [ ] **Step 1:** Failing tests. Strip: each photo is a slide inside a region named "{name} photos"; the first image has `loading="eager"` and `fetchPriority="high"`, the rest `loading="lazy"`; every image has `width`, `height` and non-empty alt (`photoAlt` fallback when the stored alt is empty, and alt never repeats "image of"); a counter reads "1 of 3" and follows scrolling (`aria-live="polite"` off, so it does not chatter); a Sample label shows on a sample photo; with one photo there is no counter; with none, a labelled placeholder ("Photograph coming soon") of the same 4:5 shape so nothing shifts. Zoom: each photo is a button named "Zoom {alt}"; it opens a dialog holding the `zoomSrc` image; Escape and "Close" close it and focus returns to the button; arrow keys step to the next and previous photo; with `prefers-reduced-motion` nothing animates. Unit test for `photoAlt` and `zoomSrc`.
- [ ] **Step 2:** Implement. Phone: horizontal `scroll-snap-type: x mandatory`, one 4:5 slide at 100% width, `aspect-ratio` set so height is reserved; computer: first photo large with the rest as a column of thumbnails that scroll the strip (buttons, 44 px). Zoom dialog: image `max-width: none` at 2x the screen in a scrolling container (`touch-action: pan-x pan-y pinch-zoom`), `overscroll-behavior: contain`. The strip works without JavaScript (scroll, swipe); the counter and zoom need it.
- [ ] **Step 3:** Tests pass; the existing gallery tests change only where markup changed.

### Task 4: Name, price, silver and weight together, and the choice

**Files:** Modify `components/product/product-detail-client.{tsx,module.css}`, `variant-selector.{tsx,module.css}`, `product-detail-client` tests (in `page.test.tsx`, split into `product-detail-client.test.tsx` if clearer); create `components/product/product-summary.{tsx,module.css}` with a test.

**Interfaces, produced:**

```ts
export function ProductSummary({ product, chosen }: { product: ProductDetail; chosen: ShopOption | null }): ReactNode; // server-safe: name, price, composition label, weight, finish
// ProductDetailClient keeps its props, adds: onlyOne: boolean via onlyOneLikeThis(product.options)
```

- [ ] **Step 1:** Failing tests: the `h1` is the name, followed by the price, the composition label (`generateCompositionLabel`: "92.5% silver" with the badge tone only when verified, and "80% silver and 20% other metals"-style wording only through that function), and the weight, all inside one group, in that order; weight is shown only when the product shows weight (`weightCentigrams` for the chosen size, else the shared one); a price with an offer shows "Was ₹x" struck through and the current price; a null price says "Price unavailable" with no buy button that works; a several-size piece with none chosen shows "From ₹…"; the size choice is a radio group whose rows are at least 44 px tall, sold-out sizes stay listed, disabled, marked "Sold out", and with sold-out only the page says "Sold out" and the WhatsApp link stays; one option only shows no choice at all (the piece "One size" is not asked about); "Only one like this" appears exactly when `onlyOneLikeThis` says so and never beside a size product; a changed selection updates price and weight; the chosen option never silently changes when options reload (it clears if it is no longer addable).
- [ ] **Step 2:** Implement with `startingChoice`, `priceToShow` and `buyBarState` from Task 1; delete the local `firstChoice` and the inline price code. Keep `FINISH_LABELS` and the facts list; move silver, weight and price into `ProductSummary` so they sit together under the name. The visible heading for the choice is "Choose a size" for sizes and "Choose a piece" for pieces. `AskOnWhatsapp` stays beside the buy area and renders nothing when the number is null (no gap).
- [ ] **Step 3:** Tests pass; the old "first size preselected" assertions are rewritten to the new ruling.

### Task 5: The buy bar and one add rule

**Files:** Modify `components/product/sticky-mobile-cta.{tsx,module.css}`; create `components/shop/use-add-to-bag.ts` and `use-add-to-bag.test.tsx` (extracted from `quick-add.tsx`); modify `quick-add.tsx` to use it; add a test file `sticky-mobile-cta.test.tsx`.

**Interfaces, produced:**

```ts
// use-add-to-bag.ts: the add-and-say logic that lives inside quick-add.tsx today, unchanged in behaviour
export function useAddToBag(product: { slug: string; name: string; imageUrl: string }): (option: ShopOption) => void;
// sticky-mobile-cta.tsx
export function StickyMobileCta(props: { price: ShopPrice | null; state: { label: string; action: 'add' | 'choose' | 'none' }; onPress: () => void }): ReactNode;
```

- [ ] **Step 1:** Failing tests. Hook: adding a piece twice says "{name} is already in your bag" and the count stays 1; a size with 3 left stops at 3 with "All 3 of {name} are already in your bag"; success says "{name} added to your bag" (same words as the list's +). Bar: a `group` named "Purchase" with the price and one button; `action: 'add'` adds; `'choose'` opens the size sheet and choosing a size adds and returns focus to the bar's button; `'none'` is disabled and carries the reason in its text; the button is at least 44 px high; tapping Add once puts one piece in the bag (1 tap) and a size piece takes the bar tap plus one size tap (2 taps), asserted by counting user events. The existing `quick-add` tests pass unchanged.
- [ ] **Step 2:** Implement. Phone: fixed to the bottom, safe-area padding, solid on `--argiva-*` surface with a top edge, above the toast stack's position (toast moves above the bar through a CSS variable the bar sets, no other component edited); `scroll-padding-bottom` on the page equals the bar's height so a focused field is never hidden (2.4.11); the page reserves the bar's height at the foot so nothing shifts. From 60 rem the bar stops being fixed and sits in the details column (`position: sticky` beneath the summary). The bar's button says what the shopper will get; it never opens the drawer (see Rulings).
- [ ] **Step 3:** Tests pass; run `cart.spec.ts` quickly in a browser to check the bell count rises once.

### Task 6: What's in it, size guide, care and returns, in plain words

**Files:** Create `apps/web/src/product-copy.ts`, `product-copy.test.ts`, `components/product/product-details.{tsx,module.css}`, `product-details.test.tsx`.

**Interfaces, produced:**

```ts
/** Wording copied from brand-content.md sections 5, 6, 7 and 8. Each entry names its source section in a comment. */
export const productCopy: {
  careDefault: readonly string[];        // section 8, the five care lines
  tarnishNote: string;                   // section 8, "Silver may naturally tarnish ..."
  damaged: string;                       // section 7, "contact ARGIVA within 2 days of delivery ..." (proposed)
  noPreferenceReturns: string;           // section 7, Exchanges (proposed)
  packingVideo: string;                  // section 6, order packaging
  contactHelp: string;                   // section 7, "contact us for additional photographs ..."
  restOfMetals: (silverPercent: string) => string; // section 5: the remainder is other metals; never 925 for 80 or 60
};
export function ProductDetails(props: { product: ProductDetail; chosen: ShopOption | null }): ReactNode;
```

- [ ] **Step 1:** Failing tests. `product-copy.test.ts` reads `docs/brand-content.md` and asserts every string in `productCopy` appears in it word for word (so no wording can be invented), and that nothing says "free", "BIS", "hallmark", "certified", "lifetime", "days to deliver" or a delivery date. `ProductDetails`: blocks "What's in it", "Size guide", "Care", "Returns", "Packing video", each a `<details>`, first one open on a computer; "What's in it" lists the composition label, the finish, the explanation that the rest is other metals for 80 and 60 (and no "925" for them), weight, dimensions when held, and the product's own description as "About this piece"; "Size guide" lists each size with its weight (and dimensions) only when at least one size has a weight or the product has dimensions, otherwise the block is not rendered; "Care" shows the product's `careInstructions` when set, else the five default lines and the tarnish note; "Returns" shows `returnEligibility` when set, else the damaged-parcel and no-preference-return sentences with a link "Read the full returns policy" to the policy page; "Packing video" shows the promise; a draft with empty description shows no empty heading.
- [ ] **Step 2:** Implement with native `<details>/<summary>` (summary is a 44 px target, with a visible focus ring); text is in the server HTML. Wording stays plain; no delivery date or shipping charge appears (brand-content section 6: "shown before the order is confirmed").
- [ ] **Step 3:** Tests pass.

### Task 7: Goes well with, and a foot that makes sense alone

**Files:** Create `components/product/goes-well-with.{tsx,module.css}`, `components/product/brand-foot.{tsx,module.css}` with tests.

**Interfaces, produced:**

```ts
export function GoesWellWith({ pieces, collectionName }: { pieces: CatalogProduct[]; collectionName: string }): ReactNode; // null when empty; uses ProductTile
export function BrandFoot({ collections }: { collections: Category[] }): ReactNode; // brand line, three-generation line, collections, Instagram
```

- [ ] **Step 1:** Failing tests. "Goes well with": heading "Goes well with this", up to four `ProductTile`s, two across on a phone and four from 80 rem, absent (no heading) with none; a neighbour that cannot be added still shows as "Sold out" without a +. Foot: the tagline "Modern Silver. Timeless Stories." (from `lib/seo.ts` `TAGLINE`), one sentence of the positioning statement from brand-content section 1, a link per collection with its brand-content name to `/collections/{slug}`, "Shop all silver" to `/shop`, "Get to know ARGIVA" to `/our-story`, Instagram only when the address is configured (the same source the site footer uses), and no empty list when there are no collections.
- [ ] **Step 2:** Implement. Both are server components; the foot is a calm night-to-day band using the look's tokens (`--argiva-color-sky-*` from Part 2) so a visitor who arrived from Instagram sees whose shop this is.
- [ ] **Step 3:** Tests pass.

### Task 8: Assemble the page

**Files:** Modify `app/(shop)/products/[slug]/page.tsx`, `page.module.css`, `page.test.tsx`.

**Interfaces:** Consumes Tasks 1 to 7. The page does `const [data, whatsapp] = await Promise.all([getProductPage(slug), getWhatsapp()])` so the settings read rides along with the first wait. `generateMetadata` calls the same cached `getProductPage`. No `loading.tsx` is added.

- [ ] **Step 1:** Failing tests: an unknown or draft slug calls `notFound()` (and metadata returns `robots: noindex`); the page's order is breadcrumbs, gallery and summary, choice, Ask on WhatsApp, buy bar, details, "Goes well with", brand foot; WhatsApp link appears only with a valid number, and with the number null no element, gap or heading for it remains; a piece with no photos still renders; the page imports no look or theme id (lint); the product and breadcrumb JSON-LD scripts are present once each. The existing assertions in `page.test.tsx` (WhatsApp message, price per size, sold-out, JSON-LD breadcrumbs) are kept or updated only where markup moved.
- [ ] **Step 2:** Implement. Layout: one column on a phone (gallery, then summary, then choice, details); from 60 rem two columns with the gallery on the left and the summary, choice and bar sticky on the right; max width and spacing from tokens. The page reserves the buy bar's height (Task 5). Breadcrumb links stay `next/link`.
- [ ] **Step 3:** Tests pass; `pnpm build` succeeds.

### Task 9: Search engines and sharing

**Files:** Modify `lib/seo.ts` and `seo.test.ts`, `app/sitemap.ts` if a field is missing, and the page's `generateMetadata`; no new files.

**Interfaces, changed:**

```ts
export function buildProductJsonLd(product: ProductDetail, baseUrl: string, isProduction: boolean): Record<string, unknown>;
// Offer: one Offer per priced size, or an AggregateOffer {lowPrice, highPrice, offerCount} when several; never a rating, review, hallmark or priceValidUntil.
```

- [ ] **Step 1:** Failing tests: in production the JSON-LD `image` lists only non-sample photos and is omitted when none (outside production it lists all); every URL is absolute from `baseUrl`; `sku` is the product code; `material` is the `generateCompositionLabel` text; no `aggregateRating`, `review`, `gtin`, `hasMerchantReturnPolicy` or delivery fields exist (a test walks the object and fails on those keys); availability is `InStock` only for an addable option and `OutOfStock` otherwise; a product with no price has no `offers`. Preview: `og:image` is the first non-sample photo at 1200 px with width, height and alt (the existing `buildProductMetadata`, now checked with `isProduction` true and false), its description starts with the price when there is one ("From ₹…" for several sizes), an all-sample product in production falls back to `share.jpg`, `twitter:card` is `summary_large_image`, the canonical is the product's own address, and a sample-only product in production is `noindex` and left out of the sitemap (already true in `getSitemapProducts`; assert it).
- [ ] **Step 2:** Implement. Alt text: use `photoAlt` from Task 3 in JSON-LD `image` descriptions via `ImageObject` (`url`, `caption`) rather than bare URLs, so photos carry their descriptions.
- [ ] **Step 3:** Fetch a product from the built server and read the HTML: title, description, canonical, Open Graph and JSON-LD match; record in `sdd/redesign.md`.

### Task 10: Speed

**Files:** Modify `components/product/product-gallery.tsx` and `.module.css`, the page, `app/layout.tsx` only if the font preload is missing; add `apps/web/e2e/product-speed.spec.ts`.

- [ ] **Step 1:** Failing tests: the first photo carries `fetchPriority="high"`, correct `sizes` ("(min-width: 60rem) 50vw, 100vw") and an `srcSet` with the stored 400, 1200 and 2000 widths; later photos are lazy and have `decoding="async"`; every image and the placeholder reserve their shape (`width`, `height` or `aspect-ratio`) so nothing shifts; the page preloads the first photo (React `preload(src, { as: 'image', imageSrcSet, imageSizes, fetchPriority: 'high' })`); the client JavaScript for the page contains no zoom code until the first photo is tapped (zoom is `dynamic`-loaded); the product page route adds no more than one client chunk beyond the cart. Playwright spec on a throttled phone profile with real-size sample photos: LCP element is the first photo, LCP under 2.5 s, CLS under 0.1, and the server logs show at most two database waits for the page (reuse `server-log.spec.ts` helpers).
- [ ] **Step 2:** Implement what is missing; load the zoom dialog only after the first tap; keep the buy bar from adding layout shift (reserved height, no late insertion).
- [ ] **Step 3:** Run the spec. Expected: PASS. Record the numbers in `sdd/redesign.md`.

### Task 11: Browser tests, accessibility and screenshots

**Files:** Modify `e2e/catalog.spec.ts`, `e2e/accessibility.spec.ts`, `e2e/cart.spec.ts`, `e2e/pages.spec.ts`; create `e2e/product.spec.ts`.

- [ ] **Step 1:** Failing browser tests at 390 px: opening `/products/{code}` directly (as from Instagram) shows name, price, silver content and weight together above the fold with the buy bar visible; one tap on the bar puts a one-choice piece in the bag and the bell reads 1 while the visitor is still on the page; for a size piece, tapping the bar opens the sheet and one more tap adds (2 taps); a piece already in the bag says so and the count stays; swiping the strip moves to photo 2 and the counter follows; tapping a photo opens the zoom and Escape closes it; with the WhatsApp switch No there is no WhatsApp link anywhere on the page, and with Yes the link's message names the piece; a sold-out piece shows "Sold out" and a disabled bar; a piece that is the last of its kind shows "Only one like this"; the foot shows the brand line and collections and a link reaches `/collections/{slug}`; `/products/no-such-piece` and a draft answer HTTP 404 (not 200); no `loading.tsx` exists in the route.
- [ ] **Step 2:** Accessibility (axe) for a size piece, a one-piece product, a sold-out piece and a piece with no photos, at 390 and 1440 px, with and without `prefers-reduced-motion` (no animation runs, the strip still scrolls). Keyboard: Tab reaches gallery, size choice, bar, details and tiles in reading order; focus is never hidden under the bar; the zoom traps focus and returns it.
- [ ] **Step 3:** Run `pnpm test:e2e` for these specs plus `empty-shop.spec.ts`. Expected: PASS. Take screenshots of the page at 390 and 1440 px (one-choice, sizes, sold out, no photos, last-of-its-kind) into `sdd/redesign/part-3/` and compare with c.html for type, colour, pill buttons and tile shape; fix spacing and colour differences.

### Task 12: Check and documents

- [ ] **Step 1:** Fill a test database with 200 sample products. Check and record in `sdd/redesign.md`: taps (Instagram link to bag: 1, or 2 with a size; home to product: 2); Lighthouse phone for a one-choice and a size product, speed and accessibility 90 or more, LCP under 2.5 s, CLS under 0.1, INP under 200 ms; database waits per page (at most 2; 1 for a missing piece).
- [ ] **Step 2:** Prove it's pluggable: run with `SHOP_LOOK_ID=warm-craft`; the product page, the buy bar and the foot look whole with no colour left over from Chandni; set it back. Check the core's tests (`packages/domain`) have no screen code and pass untouched by design changes.
- [ ] **Step 3:** Impeccable check (`.github/skills/impeccable`) on the product page: checker reports nothing new, audit has no P0 or P1. WCAG 2.2 AA and reduced-motion results recorded.
- [ ] **Step 4:** Documentation: `README.md` (shop pages list), `docs/README.md`, `docs/setup.md` (nothing new for the owner unless a question below changes it; say so), `docs/runbook.md` (product page: where its wording comes from, how to hide Ask on WhatsApp, how to add a size guide, what "Only one like this" means, why sample photos never reach previews in production), `docs/looks.md` (the foot band uses sky tokens), `docs/design/imagery.md` (photo sizes used: 400, 1200, 2000), package and app READMEs touched (`packages/domain`, `apps/web`), ADR 0024 (product page in two waits; add-to-bag rule shared; sample photos kept out of public previews in production), the `sdd/` logs and `sdd/state.json`.
- [ ] **Step 5:** Final review (`opus`), one fix round (`sonnet`), then a clean-copy run of install, build, lint, typecheck, unit, integration, browser tests and the Docker build.
- [ ] **Step 6:** After the owner commits: refresh the code map (`.ua/`) for Parts 1 to 3 together (deferred from Part 2 for cost).

## Questions for the owner

Nothing blocks the build; each has a safe default.

1. **Returns and care wording** on the product page is from brand-content sections 7 and 8, section 7 being "(proposed)". Default: shown as written with a link to the policy page. Confirm or edit the policy before the shop opens.
2. **Size guide facts** (ring sizes in mm, anklet lengths, bangle sizes): none are held. Default: the guide shows each size's weight and the piece's dimensions when entered, and is left out when there are none. Send the facts when ready.
3. **After tapping Add:** default is a message and the bell, staying on the page. Say so if you would rather the bag open.

## Not in this part

Bag drawer rebuild, delivery and review screens, practice order (Part 4); payment, real orders, stock holding and order emails; admin screens and admin Look settings (slot pictures, festival banner); tracking and Insights; reviews and ratings; delivery dates; wishlist; share buttons; Cloudflare caching changes for photos.
