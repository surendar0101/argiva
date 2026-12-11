# Redesign Part 2, Home, Collections and Search: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A shopper lands on the moonlit home page, finds a piece in two taps, and adds it to the bag without leaving the list.

**Architecture:** The core gains one pure module that reads filters from the address and applies them; `lib/catalog.ts` keeps reading the database. Pages stay server-rendered, with small browser parts only where someone taps. Everything a festival look may change is a token, an ornament in the look's manifest, or a line in one content file.

**Tech Stack:** Next.js 16, React 19, CSS modules, native `<dialog>`, Postgres `pg_trgm`, Vitest, Playwright. No new libraries.

**Spec:** [2026-12-11-redesign-design.md](../specs/2026-12-11-redesign-design.md), sections 2, 3, 4 (Home, Collection, Search, Sharing) and 6; sections 9 and 10 override. Visual reference: [c.html](../../../sdd/redesign/looks/c.html) and `c.css`.

## Global Constraints

- **Never `git commit` or `git push`.** Work stays uncommitted on `redesign-part-2`; review ranges are git tree snapshots.
- Commands: `npx --loglevel=error pnpm@12.16.1` (written `pnpm`). Database tests: `E2E_POSTGRES_URL=postgres://argiva:argiva_ci_only@127.0.0.1:55441`, never port 5432. Leave servers on 3000 and 3205 alone.
- Subagents: `model: "sonnet"`; `"opus"` only for the one final review.
- Wording comes from `docs/brand-content.md` or c.html. Never claim BIS, free returns, reviews or delivery dates. Silver is described only by `generateCompositionLabel`.
- Colours only through `--argiva-*`; no look named in a page or component; nothing under `src/lib`, `src/server`, `packages/domain` or `packages/pricing` imports design code (lint).
- Pricing, stock, publishing and sign-in rules don't change. The admin looks the same as today.
- WCAG 2.2 AA, tap targets at least 44 px, everything still under `prefers-reduced-motion`. Phone first: 390 px, then 1440 px.
- At most two waits for the database, one after another, per shop page. Links are `next/link`; no full page reloads.
- Every task ends with `pnpm lint`, `pnpm typecheck` and its tests passing, and `sdd/state.json` and `sdd/redesign.md` updated.

## Review Focus

1. **A tampered or old address** (`?max=abc`, `?silver=99`, the same filter twice, `show=-5`): ignored, page opens. (Task 2)
2. **A shop with no products, photos or collections:** home still looks finished, with no empty frames. (Task 6)
3. **Tapping + twice, or on a single piece already in the bag:** quantity never passes what exists, and the message says it is already there. (Task 4)
4. **Going back from a product** returns to the same filters and place in the list. (Task 5)
5. **Typing fast in search:** a slow early answer never replaces a later one; `%`, quotes and emoji are harmless. (Task 7)

## Rulings

| Choice | Why | If wrong |
|---|---|---|
| Home reads all published products, then picks from them in memory | One read gives new pieces, price shelves and pictures; a few hundred products is small | Replace with narrower queries |
| Filtering happens on the server, from the address | Links can be shared, the back button works, little code in the browser | None likely |
| A missing collection must still answer 404, so `loading.tsx` is not used there; links show they are working instead | A loading file makes Next answer 200 first | None |
| The large worn picture between products waits for admin Look | No collection has one yet, and the spec leaves it out when empty | Small addition |
| "Cart" becomes "bag" in wording only; `/cart` keeps its address | Matches the look; Part 4 rebuilds the bag | Wording change |

---

### Task 1: What a look and the content file control

**Files:**
- Modify: `packages/design-tokens/tokens/themes/*/{tokens,theme}.json`, its build and validate scripts and README; `docs/looks.md`; `sdd/redesign/stock-pictures.md`
- Create: `apps/web/src/shop-content.ts`, `shop-content.test.ts`, `apps/web/public/images/shop/*`, `apps/web/scripts/share-image.mjs`

**Interfaces, produced:**
- Tokens in all four themes: `color.sky.{top,middle,bottom}`, `color.orb.{core,edge}`, `color.tile.{from,to}`, `radius.tile`. Manifest: `ornaments.opening: 'orb' | 'plain'`.
- Content:

```ts
export interface Picture { src: string; alt: string; width: number; height: number; sample: boolean; credit?: { text: string; href: string } }
export const shopContent: {
  name: string;                         // 'ARGIVA'
  headline: string;                     // 'Generations of Silver. A New Story to Wear.'
  leadCollection: string;               // 'anklets'
  priceShelvesRupees: readonly number[]; // [1000, 2000, 5000]
  suggestedSearches: readonly string[]; // ['anklets', 'rings', 'jhumkas', 'gifts']
  openings: Readonly<Record<string, Picture>>; // by collection slug
  wornPicture: Picture | null;
};
```

- [ ] **Step 1:** Failing tests. Token validation refuses a theme with no `opening` and one with no `sky` colours. `shop-content.test.ts`: every picture file exists under `public`; every sample picture has `sample: true`; price shelves are positive and ascending; `leadCollection` has an opening.
- [ ] **Step 2:** Add tokens. Chandni: sky `#0e1538`, `#1d2a66`, `#4a5aa6`; orb `#ffffff`, `#94a2d4`; tile `#dfe4f3`, `#f8f9fd`; `radius.tile` `12rem 12rem 0 0`; `opening: "orb"`; add `"page:home"` to `dividerScope`. Other themes: sky and orb from their own inverse and page colours, tile from muted and raised, radius `0`, `opening: "plain"`. Add contrast pairs: inverse text on each sky colour.
- [ ] **Step 3:** Copy the six drawn pieces and `walk2.webp` into `public/images/shop/`. Openings by slug: anklets→anklet, rings→ring, earrings→jhumka, chains-and-pendants→pendant, bangles-and-bracelets→kada, silver-gifting→hoops, all `sample: true`. The worn picture carries its Wikimedia credit. Check `node e2e/start-server.mjs` also serves `public` (standalone output doesn't copy it) and fix it if not.
- [ ] **Step 4:** `share-image.mjs` draws `share.jpg` (1200×630, under 300 KB) with sharp: the night sky, the moon, the anklet. Run it and keep the picture.
- [ ] **Step 5:** `pnpm tokens:check && pnpm build`, tests. `docs/looks.md` gains: what a festival look can now change (sky, orb, tile shape, opening) and the content file.

### Task 2: Filters and lists, as rules

**Files:** Create `apps/web/src/lib/shop-view.ts`, `shop-view.test.ts`; modify `apps/web/src/lib/catalog.ts` and its tests.

**Interfaces, produced:**

```ts
// catalog.ts
interface CatalogProduct { /* existing */ categorySlug: string; categoryName: string; publishedAt: Date | null; occasions: string[] } // occasion names, retired ones left out
export function getShopProducts(db?: Database): Promise<CatalogProduct[]>;  // all published, two waits
export const getCategories; // wrapped in React cache, so page and footer share one read

// shop-view.ts
export type Sort = 'new' | 'price-up' | 'price-down';
export interface ShopQuery { silver?: PurityGrade; finish?: FinishType; occasion?: string; collection?: string; minRupees?: number; maxRupees?: number; inStock: boolean; sort: Sort; show: number; giftFor?: string }
export const PAGE_SIZE = 24;
export function parseShopQuery(params: Record<string, string | string[] | undefined>): ShopQuery;
export function shopQueryString(query: ShopQuery): string;   // '' when nothing is set
export function filterChoices(products: CatalogProduct[]): { silver: PurityGrade[]; finish: FinishType[]; occasions: string[]; collections: { slug: string; name: string }[]; minRupees: number | null; maxRupees: number | null; anySoldOut: boolean };
export function shopPageOf(products: CatalogProduct[], query: ShopQuery): { items: CatalogProduct[]; total: number; more: number };
export function homeViewOf(products: CatalogProduct[], categories: Category[], shelvesRupees: readonly number[]): { newest: CatalogProduct[]; shelves: number[]; occasions: string[]; collections: { category: Category; photo: ShopPhoto | null }[] };
```

Address names: `silver`, `finish`, `occasion`, `collection`, `min`, `max`, `stock=1`, `sort`, `show`, `for`.

- [ ] **Step 1:** Failing tests in `shop-view.test.ts`:

```ts
expect(parseShopQuery({ max: 'abc', silver: '99', show: '-5', sort: 'x' })).toEqual({ inStock: false, sort: 'new', show: 24 });
expect(parseShopQuery({ silver: ['80', '60'] }).silver).toBe('80');           // first one wins
expect(parseShopQuery({ show: '999999' }).show).toBe(240);                    // whole pages, at most ten
expect(parseShopQuery({ occasion: 'x'.repeat(500) }).occasion).toBeUndefined(); // longer than 60 is ignored
expect(shopQueryString(parseShopQuery({ silver: '92.5', show: '48' }))).toBe('silver=92.5&show=48');
```

  Also: `max` keeps a product priced exactly at it and drops one with no price; `stock=1` keeps only products with an option `canAdd` accepts; 'new' orders by `publishedAt` newest first, then name; price sorts put unpriced last; 30 products give `items` 24, `more` 6; home gives six newest, addable ones only; a shelf with no product under it is left out; a collection with no product still appears, with `photo: null`; with no products every list is empty and nothing throws.
- [ ] **Step 2:** Run. Expected: FAIL. Implement. `getProductsByCategory` keeps its name and drops its unused `filters` argument; the old `CatalogFilters` type goes once Task 5 stops using it.
- [ ] **Step 3:** Integration tests: a retired occasion isn't returned; an unpublished product isn't; `getShopProducts` makes two waits (count as the existing catalogue tests do).

### Task 3: Header, bag bell and messages

**Files:** Create `components/layout/shop-header.{tsx,module.css,test.tsx}`, `components/layout/tap-link.tsx`, `components/shop/toast.{tsx,module.css,test.tsx}`; modify `shop-chrome.tsx`, `cart-drawer.tsx`, cart page, product page and footer wording, e2e cart and accessibility specs; delete `storefront-header.tsx`.

**Interfaces, produced:** `useToast(): { say(message: string): void }` from a `ToastProvider` in the chrome. `ShopHeader({ categories })`. `TapLink` is `next/link` plus `data-pending` from `useLinkStatus`, styled as a soft pulse within 100 ms. `components/layout/search-slot.tsx` renders a link to `/search` for Task 7 to replace.

- [ ] **Step 1:** Failing tests: the bag is a `<button>` named "Your bag, 2 items" ("1 item", "0 items") that opens the drawer; the toast is `role="status"` and clears after 2.5 s; on a phone the menu button opens a dialog with the collections, Our Story, FAQ and Contact, and Escape returns focus; each nav link is a `next/link`.
- [ ] **Step 2:** Implement. 60 px, sticky, on the sky's top colour, as c.html: name, collections across on a computer, search, bell. The bell swings once when the count rises, not on page load. The document-wide click handler for `/cart` goes, so "View bag" in the drawer works as a plain link.
- [ ] **Step 3:** Wording: "Your Cart" → "Your bag", "Add to Cart" → "Add to bag", "View Cart" → "View bag". Update e2e names to match. Add a skip link to the page's main content if none exists.
- [ ] **Step 4:** Tests, then `cart.spec.ts` and `accessibility.spec.ts` in a browser. Expected: PASS.

### Task 4: Product card with one-tap add

**Files:** Modify `packages/ui/src/components/ProductCard/*`, `packages/domain/src/shop.ts` and test, `apps/web/src/lib/card-props.ts`; create `components/shop/{product-tile,quick-add,size-sheet}.{tsx,module.css}` with tests.

**Interfaces, produced:**

```ts
// domain/shop.ts
export function quickAdd(options: readonly ShopOption[]): { kind: 'none' } | { kind: 'one'; option: ShopOption } | { kind: 'choose'; options: ShopOption[] };
// ui ProductCard: new optional props; without them it works as today
link?: ElementType;      // default 'a'
action?: ReactNode;      // sits on the picture's lower edge
soldOut?: boolean;       // says "Sold out"
// web
export function ProductTile({ product }: { product: CatalogProduct }): ReactNode; // server component
export function QuickAdd({ product }: { product: { slug; name; imageUrl; options: ShopOption[] } }): ReactNode;
```

- [ ] **Step 1:** Failing tests. Domain: nothing addable → `none`; one addable among sold-out ones → `one`; two → `choose`, listing sold-out ones too. `QuickAdd`: + adds and says "Moon pendant added to your bag"; a piece already there says "Moon pendant is already in your bag" and stays at 1; with sizes the sheet opens, sold-out sizes are disabled and marked, choosing adds and closes, Escape returns focus to +; + is named "Add Moon pendant to your bag". Card: `soldOut` shows "Sold out" and no +.
- [ ] **Step 2:** Implement. Tile as c.html: arched tile, whole photo visible (4:5, `contain` for samples, `cover` for real photos), + centred on the lower edge, name, silver and weight, price. One link covers the card; + sits above it, never inside it. On a computer, hovering fades to the worn photo when there is one.
- [ ] **Step 3:** Use `ProductTile` on the collection and search pages in place of their two copies of the card code. Existing tests pass, updated only where the card's markup changed.

### Task 5: Collection, all silver, and collections pages

**Files:** Modify `collections/[slug]/*`, `collections/page.*`; create `app/(shop)/shop/page.*`, `components/catalog/{listing,filter-sheet,show-more}.*` with tests; delete `collection-results.*` and `filter-bar.*`; update `catalog.spec.ts`.

**Interfaces:** Consumes Task 2 and `ProductTile`. Produces `/shop`, taking the same address as a collection plus `collection`, `occasion` and `for`.

- [ ] **Step 1:** Failing tests: `/shop?for=mother` is headed "Gifts for your mother" for mother, sister or friend, "A gift for yourself" for `myself`, and "All silver" otherwise; the filter sheet offers only choices the products have; applied filters show as removable chips; nothing found says "Nothing matches yet." with "Clear filters"; `/shop?max=1000` from an empty shop opens.
- [ ] **Step 2:** Implement `Listing`: title, one line, count, "Filter and sort" button, tiles two across on a phone, three from 48 rem, four from 80 rem. The sheet is a `<dialog>` holding a plain GET form, so it works without JavaScript; with it, submitting uses `router.push` with `scroll: false`. "Show 24 more" is a link changing `show`, also `scroll: false`, using `replace`.
- [ ] **Step 3:** `/collections` becomes picture tiles: the collection's opening or newest photo, name, one line, plus "All silver".
- [ ] **Step 4:** Browser tests on phone and computer: filter to one, open a product, go back, and the filter is still applied and the product still in view; an unknown collection answers 404; sharing the address in a new window shows the same list.

### Task 6: Home

**Files:** Rewrite `app/(shop)/page.*`; create `components/home/{opening,new-pieces,worn,price-shelves,gift-finder,silver-guide,packed-on-film,family}.*` with tests; delete `collection-grid.*`, `heritage-section.*`, `promise-section.*`.

**Interfaces:** Consumes `homeViewOf`, `shopContent`, `ProductTile`, `Divider`, `useThemeManifest().ornaments.opening`.

- [ ] **Step 1:** Failing tests. Opening: the first collection is `leadCollection`; choosing Rings changes the picture and the button to "Shop rings" linking to `/collections/rings`; a collection with neither opening nor photo shows its name with no broken picture; sample openings aren't used when `APP_ENV` is `production`. Gift finder: a GET form to `/shop` with `for`, `occasion`, `max`; no occasion question when none is in use. Silver guide: 92.5, 80 and 60, each "x% silver and y% other metals". Empty shop: new pieces, shelves and gift finder are absent; opening, silver guide, film promise and family remain.
- [ ] **Step 2:** Implement in the spec's order, as c.html:
  1. Opening, filling the first screen (`100svh` less the header): sky, moon when `opening` is `orb`, one piece swaying, headline, "Shop anklets", collection names in a row. Only the first picture loads at once (`fetchPriority="high"`); the rest load when idle. The change takes 700 ms and is announced to screen readers through the button's text.
  2. "Find your everyday silver.": six newest, "Shop all" to `/shop`. The sky turns to day behind them.
  3. Chain divider. 4. Worn picture with its credit: "Some pieces become part of your everyday style."
  5. Shop by price. 6. "A little silver. A lot of meaning." with the gift finder.
  7. "What's in your silver?" 8. "We film your parcel being packed." with brand content section 6's words.
  9. "A legacy that deserves to shine." in three lines, "Get to know ARGIVA".
- [ ] **Step 3:** `empty-shop.spec.ts` and `accessibility.spec.ts` pass for `/`, with and without reduced motion. Screenshot 390 and 1440 beside c.html; fix differences in spacing, type size and colour before finishing.

### Task 7: Search

**Files:** Create migration `0009_*` (`create extension if not exists pg_trgm`), `app/search-suggestions/route.ts`, `components/shop/search-panel.*`, `lib/recent-searches.ts`; modify `catalog.ts`, `search/page.*`; tests, and `search.spec.ts` in e2e. `proxy.ts` only if the new route needs it.

**Interfaces, produced:** `GET /search-suggestions?q=` → `{ products: { slug; name; price: ShopPrice | null; thumb: string | null; sample: boolean }[]; collections: { slug; name }[] }`, at most 6 and 3, `cache-control: no-store`. Under 2 or over 60 characters answers empty lists, without asking the database.

- [ ] **Step 1:** Failing integration tests: "ankelt" finds "Ghungroo anklets", "jhumkas" finds jhumkas, "zzzz" finds nothing, an exact name comes first, a draft never appears, `%` finds nothing rather than everything, and `'; drop table` is harmless.
- [ ] **Step 2:** Implement with `word_similarity(query, name) >= 0.35` added to today's `ilike` matches, ordered by exact start, then similarity. If the host refuses the extension, stop and report.
- [ ] **Step 3:** Failing panel tests: opens from the header with the cursor in the box; waits 200 ms after typing; a late answer to an earlier word is dropped (`AbortController`); arrows and Enter choose, Escape closes and returns focus; before typing it shows up to five recent searches from this device, then `suggestedSearches`; "Clear" forgets them; no result says "Nothing found for “x”." with collections, and WhatsApp when on; a failed request says "Search isn't working right now." and links to `/search?q=`.
- [ ] **Step 4:** Implement as a `<dialog>`: a full screen on a phone, a top panel on a computer. The header's search is a link to `/search`, so it works without JavaScript. The search page gets tiles and the same no-result help.
- [ ] **Step 5:** Browser test: home to a product through search in two taps plus typing.

### Task 8: Search engines and sharing

**Files:** Modify `lib/seo.ts`, pages' `generateMetadata`, `sitemap.ts`; create `app/(shop)/links/page.*`; tests.

**A fault found while planning:** the site-wide settings tell search engines every page's true address is `/`. Collection, story and policy pages inherit it, so Google would drop them. This task fixes it.

- [ ] **Step 1:** Failing tests: the root metadata has no `canonical`; home, each collection, `/shop`, `/collections`, `/our-story`, `/faq`, `/contact`, `/links` and each policy name their own address, without filters; `/search` says not to index; a product's preview carries its first photo at 1200 px with its size and alt, and its price in the description when it has one; other pages carry `share.jpg`; product JSON-LD carries real photos only, never a sample; staging stays unindexed.
- [ ] **Step 2:** Implement. `/links`: name, tagline, newest six, collections, WhatsApp when on, Instagram. Add `/shop` and `/links` to the sitemap.
- [ ] **Step 3:** Search engines, tests first. Each collection, `/shop`, story and help page has its own title and description (collections use their brand-content text), one `h1`, and its text in the HTML without JavaScript. Collections add breadcrumb and item-list JSON-LD, listing only the pieces on the page, with no ratings. "Show more" is a real link, so Google can reach every piece; the sitemap lists every published piece with its last change and leaves out sample products in production. The organisation JSON-LD keeps to confirmed facts (no address or phone until the owner gives them).
- [ ] **Step 4:** Fetch `/`, a collection and a product from the built server and check the preview tags in the HTML.

### Task 9: Check and documents

- [ ] **Step 1:** Fill a test database with 200 sample products. Check, and record in `sdd/redesign.md`: taps (home to product 2; search to product 2; list to bag 1, or 2 with a size); Lighthouse phone for home, a collection and search, speed and accessibility 90 or more, LCP under 2.5 s, CLS under 0.1; database waits per page.
- [ ] **Step 2:** Prove it's pluggable: run with `SHOP_LOOK_ID=warm-craft`; home, a collection and search look whole. Then set it back.
- [ ] **Step 3:** Impeccable check on the changed pages: no P0 or P1. Screenshots of every changed page at 390 and 1440 into `sdd/redesign/part-2/`.
- [ ] **Step 4:** Documentation: `README.md`, `docs/README.md`, `docs/setup.md` (before opening: Google Search Console with the sitemap, and a Google Business Profile, both free), `docs/runbook.md` (content file, sample pictures, search extension), `docs/looks.md`, `docs/design/imagery.md`, package and app READMEs, ADR 0023 (search by similarity; filters in the address), `sdd/`.
- [ ] **Step 5:** Final review (`opus`), one fix round, then a clean-copy run of install, build, lint, typecheck, unit, integration, browser tests and the Docker build.
- [ ] **Step 6:** After the owner commits: refresh the code map (`.ua/`), covering Parts 1 and 2 together.

## Not in this part

Product page (Part 3), bag and checkout (Part 4), admin Look settings, festival banner, tracking, Cloudflare caching of photos.
