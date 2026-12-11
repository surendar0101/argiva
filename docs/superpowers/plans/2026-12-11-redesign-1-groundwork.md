# Redesign Part 1, Groundwork: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The shop shows the products and photos added in admin, wears a pluggable look, and has an owner-controlled "Ask on WhatsApp" switch.

**Architecture:** Reuse what works. The existing theme system carries the new look; `lib/catalog.ts` keeps its function names but reads the `catalog_*` tables; shop price and availability rules become pure functions in `@argiva/domain`. Screens change only as far as the new data needs, because Parts 2 to 4 restyle them.

**Tech Stack:** Next.js 16, React 19, Drizzle, Postgres, Vitest, Playwright, Style Dictionary tokens.

**Spec:** [2026-12-11-redesign-design.md](../specs/2026-12-11-redesign-design.md). Sections 9 and 10 override the rest.

## Global Constraints

- **Never `git commit` or `git push`.** Where a task ends, stop with the work uncommitted; review ranges are git tree snapshots.
- Commands: `npx --loglevel=error pnpm@12.16.1` (written `pnpm`). Database tests use `E2E_POSTGRES_URL=postgres://argiva:argiva_ci_only@127.0.0.1:55441`, never port 5432. Leave any server on ports 3000 and 3205 alone.
- Subagents: `model: "sonnet"`; `"opus"` only for the one final review.
- Reuse over rework: don't move, rename or restyle anything the task doesn't need. Don't delete the old tables or old pricing code.
- Pricing, approval, sign-in, history and publishing rules don't change.
- The admin must look the same as today.
- Colours only through `--argiva-*`. No hard-coded URLs, phone numbers or prices.
- Migrations only add. Every task ends with `pnpm lint`, `pnpm typecheck` and its tests passing.
- After each task: update `sdd/state.json` and `sdd/redesign.md`.

## Review Focus

1. **A bag saved before the switch** holds old item ids. The site must open normally, not crash. (Task 4)
2. **The same single piece added twice** must stay at quantity 1. (Task 4)
3. **A draft product's photo address, guessed or kept from before unpublishing,** must answer 404. (Task 3)
4. **A published product whose every size has lost its price or stock** must still open, saying so. (Task 2)
5. **A WhatsApp number typed the everyday way** (`98765 43210`, `09876543210`, `+91 98765-43210`) must work, and nonsense must be refused in plain words. (Task 5)

## Files

| File | Job |
|---|---|
| `packages/design-tokens/tokens/themes/chandni/` | The new look: tokens and manifest |
| `apps/web/src/components/layout/shop-look.tsx` | Applies the shop's look to shop pages only |
| `packages/domain/src/shop.ts` | What a shopper sees: options, price, can it be added |
| `apps/web/src/lib/catalog.ts` | Shop queries, now on the new tables |
| `apps/web/src/lib/shop-photos.ts` | Photo addresses for shoppers |
| `apps/web/src/server/photos/public-photo.ts`, `app/photos/[...key]/route.ts` | Serve published photos |
| `packages/domain/src/whatsapp.ts`, `apps/web/src/server/shop-settings.ts` | The switch and its link |
| `apps/web/scripts/sample-shop.ts` | Sample products |

---

### Task 1: A look that plugs in

**Files:**
- Create: `packages/design-tokens/tokens/themes/chandni/{theme,tokens}.json`, `apps/web/src/components/layout/shop-look.{tsx,module.css,test.tsx}`, `docs/looks.md`
- Modify: `packages/config/src/{schema,load}.ts`, `apps/web/src/app/(shop)/layout.tsx`, `packages/ui/src/styles/fonts.ts`, `packages/ui/package.json`, `.env.example`

**Interfaces:**
- Produces: config field `shopLookId: ThemeId` from env `SHOP_LOOK_ID`, default `'chandni'`. `ShopLook({ lookId, children })` renders `<div data-theme={lookId}>` around a `ThemeProvider`.

- [ ] **Step 1:** `pnpm tokens:new chandni --from quiet-luxury`, then set the values. Surface page `#eef1f8`, raised `#ffffff`, muted `#dfe4f3`, inverse `#0e1538`, inverse-raised `#232f66`; text primary `#141c3d`, muted `#55608a`, inverse `#f1f4ff`; action bg `#232f66`, hover `#141c3d`, fg `#ffffff`; action-inverse bg `#f1f4ff`, fg `#141c3d`; focus `#5366c4`. Display font Bellefair, body Figtree. Radius control `2rem`, media `0`. Keep feedback colours. Manifest: label "Chandni", `default: false`, `heroMedia: "rect"`. If the contrast check refuses a pair, darken the text value until it passes.
- [ ] **Step 2:** Write failing tests. Config: `SHOP_LOOK_ID` absent gives `chandni`; `SHOP_LOOK_ID=warm-craft` is accepted; `SHOP_LOOK_ID=nope` is refused. `shop-look.test.tsx`: the wrapper has `data-theme="warm-craft"` when asked for it, and `useThemeManifest().id` inside it is `warm-craft`.
- [ ] **Step 3:** Run `pnpm --filter @argiva/config test` and the web test. Expected: FAIL.
- [ ] **Step 4:** Implement. `(shop)/layout.tsx` wraps `ShopChrome` in `ShopLook`. `<html data-theme>` stays as it is, so admin is unchanged. The wrapper's CSS repeats the body's background, colour and font from the tokens, `min-height: 100vh`, because `body` takes the admin's look. Add `@fontsource/bellefair` and `@fontsource/figtree` (400, 500, 600).
- [ ] **Step 5:** Write the plug-in proof as a test: no file under `apps/web/src/app`, `apps/web/src/components` or `packages/ui/src/components` contains any theme id from `themes` (test files excepted). It reads the files and expects an empty list.
- [ ] **Step 6:** `docs/looks.md`: how to make a festival look (copy Chandni, change values, build, set `SHOP_LOOK_ID`, switch back), what a look can and cannot change today, and that the admin chooser comes later.
- [ ] **Step 7:** Run `pnpm tokens:check`, `pnpm build`, tests. Expected: PASS. Screenshot `/` and `/admin/sign-in` at 390 and 1440: shop is blue, admin matches `sdd/redesign/audit/`.

### Task 2: What a shopper sees, as rules

**Files:** Create `packages/domain/src/shop.ts`, `shop.test.ts`; modify `packages/domain/src/index.ts`.

**Interfaces:**
- Consumes: `SavedPrice`, `PieceState`, `Tracking`, `Offer`, `activeOffer` (existing).
- Produces:

```ts
export interface ShopRow {
  tracking: Tracking;
  showWeight: boolean;
  offer: Offer | null;
  sizes: { id: string; label: string | null; quantity: number; weightCentigrams: number | null; price: SavedPrice | null; offer: Offer | null }[];
  pieces: { id: string; sizeId: string; code: string; state: PieceState; weightCentigrams: number | null; price: SavedPrice | null; offer: Offer | null }[];
}
export interface ShopOption {
  id: string;               // 'size:<uuid>' or 'piece:<uuid>'
  label: string;
  pricePaise: number | null;
  wasPaise: number | null;  // the normal price, only while a lower offer runs
  weightCentigrams: number | null; // only when showWeight
  maxQuantity: number;      // 0 is sold out; a piece is at most 1
}
export interface ShopPrice { paise: number; wasPaise: number | null; from: boolean }
export function shopOptions(row: ShopRow, today: string): ShopOption[];
export function canAdd(option: ShopOption): boolean;      // priced and in stock
export function shopPrice(options: readonly ShopOption[]): ShopPrice | null;
```

- [ ] **Step 1:** Write failing tests, one per rule:
  - By count: one option per size; label is the size, or "One size"; `maxQuantity` is the quantity.
  - By piece: one option per `available` piece; label `"10 in, 12.5 g"` with weights shown, `"10 in, SK-1-2"` without. `sold`, `withdrawn` and `waiting_price` pieces are left out. A size with no available piece gives one option, `id: 'size:…'`, `maxQuantity: 0`.
  - A running offer gives `pricePaise` 70000 and `wasPaise` 80000; an ended or not-lower offer gives 80000 and null.
  - `canAdd` is false with no price, and false with `maxQuantity` 0.
  - `shopPrice`: the lowest among addable options; `from` is true only when addable prices differ; if none can be added, the lowest price known; null when nothing is priced.
  - No sizes and no pieces: `shopOptions` is `[]`, `shopPrice` is null.
- [ ] **Step 2:** Run `pnpm --filter @argiva/domain test`. Expected: FAIL.
- [ ] **Step 3:** Implement. **Step 4:** Run again. Expected: PASS.

### Task 3: Photos reach shoppers

**Files:**
- Create: `apps/web/src/server/photos/public-photo.ts`, `public-photo.integration.test.ts`, `apps/web/src/app/photos/[...key]/route.ts`, `apps/web/src/lib/shop-photos.ts`, `shop-photos.test.ts`
- Modify: `packages/db/src/schema.ts` (`catalog_photos.sample boolean not null default false`) with a generated migration, `apps/web/src/server/admin/publishing.ts`, `apps/web/src/lib/refusal-messages.ts`

**Interfaces:**
- Consumes: `VARIANT` checks, `photoStorage`, `variantWidths` (existing; export `VARIANT` from `photo-files.ts`).
- Produces: `servePublicPhoto(key: string, deps?: { db; storage; production: boolean }): Promise<Response>`; `interface ShopPhoto { src: string; srcSet: string; width: number; height: number; alt: string; sample: boolean }`; `shopPhoto(row: { keyPrefix; width; height; alt; sample }): ShopPhoto` with addresses `/photos/<keyPrefix>/<width>.webp`.

- [ ] **Step 1:** Write failing tests. Published product, recorded width: 200, `image/webp`, `cache-control: public, max-age=3600`, `nosniff`. Draft, archived, unpublished after publishing, inactive shop category, width not stored, malformed key, missing file: each 404 with `no-store`. A sample photo: 200 normally, 404 when `production` is true. `shopPhoto` of a 2000-wide row lists 400, 1200 and 2000 in `srcSet`; of a 900-wide row, 400 and 900.
- [ ] **Step 2:** Run `pnpm test:integration`. Expected: FAIL. **Step 3:** Implement. No sign-in check and no cookies.
- [ ] **Step 4:** Publishing a product with a sample photo is refused when `APP_ENV` is `production`, with reason `sample_photo` and the message "Replace the sample photos before publishing." Test both environments, failing first.
- [ ] **Step 5:** Run unit and integration tests. Expected: PASS.

Cloudflare caching of these addresses waits until just before opening (recorded in Task 7); browsers cache them now.

### Task 4: The shop reads the new products

**Files:**
- Modify: `apps/web/src/lib/{catalog,seo}.ts` and tests, `(shop)/products/[slug]/page.tsx`, `(shop)/search/page.tsx`, `(shop)/collections/[slug]/*`, `components/product/*`, `components/cart/cart-context.tsx`, `packages/ui` `ProductCard`, `apps/web/e2e/{prepare-database,catalog.spec,cart.spec}.ts`, `publishing.integration.test.ts`
- Create: `apps/web/src/lib/catalog.integration.test.ts`

**Interfaces:**
- Consumes: Task 2 and Task 3 exports.
- Produces (same function names as today):

```ts
export interface CatalogProduct {
  id: string; name: string; slug: string;         // slug is the product code in lower case
  price: ShopPrice | null; options: ShopOption[];
  purity: PurityGrade; purityVerified: boolean; finish: FinishType;
  weightCentigrams: number | null;                // when shown and the same for every option
  soldAsPair: boolean; photo: ShopPhoto | null; worn: ShopPhoto | null; // first and second own photo
}
export interface ProductDetail extends CatalogProduct {
  description: string; careInstructions: string | null; returnEligibility: string | null; dimensions: string | null;
  searchTitle: string | null; metaDescription: string | null;
  category: Pick<Category, 'name' | 'slug'>; photos: ShopPhoto[];
}
```

`CartItem` keeps its fields (`variantId` now holds the option id, `imageUrl` the 400 px photo) and gains optional `maxQuantity?: number`.

- [ ] **Step 1:** Write failing integration tests with `catalog_*` rows: only published products in active categories appear; calculator products take purity and finish from their silver category; `purityVerified` null counts as false; `getProductBySlug('sr-1')` finds code `SR-1`, and `SR-1` finds it too; unknown gives null; search matches name, description, category and code, and treats `%` as text; filters by purity, finish and price; a running offer changes the price; rows in the old tables are ignored.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Rewrite the query bodies. Each function makes at most two waits for the database (`Promise.all`), whatever the number of products.
- [ ] **Step 4:** Unit tests, failing first, then fix the screens:
  - `ProductCard` takes `image` (exists) and optional `weightGrams`, `wasPaise`, `from`; with `from` it reads "From ₹1,290"; the old price is struck through with hidden text "Was".
  - Gallery shows every photo, the first eagerly; with none, today's "Photograph coming soon". A sample photo shows the word "Sample".
  - Options that can't be added say "Sold out"; when none can, the page still opens with a disabled button.
  - Adding the same piece twice leaves quantity 1; `updateQuantity` never passes `maxQuantity`.
  - A saved bag with old-style items renders without error.
  - Product details for search engines list the price only when there is one.
- [ ] **Step 5:** Point the browser tests' products at the new tables, keeping names and addresses: codes `TEST-FIXED-CHAIN` (150000), `TEST-SECOND-CHAIN` (250000, oxidised), `TEST-RATE-ANKLET` (no price). Change the publishing test that expects the shop not to change: it now expects the product to appear.
- [ ] **Step 6:** Remove "hidden until stage 4" wording from the admin guide, price step and settings where it is no longer true.
- [ ] **Step 7:** Run unit, integration and `pnpm build && pnpm e2e`. Expected: PASS.

### Task 5: Ask on WhatsApp, Yes or No

**Files:**
- Create: `packages/domain/src/whatsapp.ts` and test, `apps/web/src/server/shop-settings.ts` and integration test, `apps/web/src/components/shop/ask-on-whatsapp.tsx` and test, `apps/web/src/components/admin/whatsapp-form.tsx` and test
- Modify: `schema.ts` with a migration, `app/admin/settings/{page,actions}.tsx`, `refusal-messages.ts`, `history-kinds.ts`, playground `products/values-view.tsx` with its state, `site-footer.tsx`, `contact/page.tsx`, `promise-section.tsx`, `product-detail-client.tsx`, `scripts/check-hardcoded.mjs` and test

**Interfaces:**
- Produces: table `shop_settings` (`id` 1, `whatsapp_enabled` default false, `whatsapp_number` text null, `version`; a check that enabled needs a number). `normaliseWhatsapp(text: string): string | null`; `whatsappLink(number: string, message: string): string`; `getWhatsapp(): Promise<{ number: string } | null>` (null when off); `saveWhatsapp(viewer, { enabled, number, expectedVersion }, deps)`, shaped like `saveSettings`.

- [ ] **Step 1:** Failing domain tests. `98765 43210`, `09876543210`, `+91 98765-43210`, `919876543210` all give `919876543210`; `+44 20 7946 0958` gives `442079460958`; empty, `12345`, `abc` and 16 digits give null. `whatsappLink('919876543210', 'Hi & hello')` is `https://wa.me/919876543210?text=Hi%20%26%20hello`. Implement; exempt `https://wa.me` in `check-hardcoded.mjs`, as `schema.org` is, with a test. Test files keep `allow-hardcoded` where the checker needs it.
- [ ] **Step 2:** Failing integration tests: Owner saves; Manager and Catalog Editor are refused; Yes without a number is refused with "Enter the WhatsApp number first."; a bad number with "That doesn't look like a phone number. Include all 10 digits."; stale version refused; the save appears in History as "WhatsApp setting"; No keeps the number; `getWhatsapp()` is null before any save and when off. Implement, following `settings.ts`.
- [ ] **Step 3:** Failing component tests, then build:
  - Admin Settings: its own form, titled "Ask on WhatsApp", with **Show it in the shop** (Yes / No) and **WhatsApp number**. Hint: "Customers see this number."
  - Shop: "Ask on WhatsApp" on the product page (message: `Hi ARGIVA, I have a question about <name> (<code>).`), footer and contact page. Opens in a new tab.
  - Off: none of these render, no "Details coming soon" for WhatsApp, and the promise text reads "Browse online and complete your purchase securely."
  - Playground: the same form in the practice settings, saved on the device only, starting at No; practice data saved before this change still loads.
- [ ] **Step 4:** Browser test: the Owner turns it on, a shopper sees the link on a product; turned off, it is gone. Run everything. Expected: PASS.

### Task 6: Sample products

**Files:** Create `apps/web/scripts/sample-shop.ts`, `apps/web/src/server/sample-shop.ts` and integration test, `apps/web/scripts/sample-photos/` (the six drawings in `sdd/redesign/looks/assets/`, as PNG); modify `apps/web/package.json`, root `package.json` (`"sample-shop"`).

**Interfaces:** `addSamples(deps: { db; storage; appEnv }, count: number): Promise<{ added: number }>`; `removeSamples(deps): Promise<{ removed: number }>`. Command: `pnpm sample-shop add [--count 12]` and `pnpm sample-shop remove`.

- [ ] **Step 1:** Failing tests: refused when `appEnv` is `production`; refused with no Owner in the database, saying to create one; adds 12 published products across the six categories, coded `SAMPLE-1` onwards, all photos marked sample; running twice adds none; `--count 200` adds up to 200; `remove` removes exactly the `SAMPLE-` products and their photos, and nothing else.
- [ ] **Step 2:** Implement with the existing `processPhoto` and `savedPriceFrom`. Names and weights come from `looks/build.mjs`; prices cycle through ₹890, ₹990, ₹1,290, ₹1,650, ₹3,400 and ₹4,250. Never print the database address's password.
- [ ] **Step 3:** Run tests. Expected: PASS. Run it on a throwaway database and screenshot a collection and a product page.

### Task 7: Keep them apart, and write it down

**Files:** Modify `eslint.config.mjs`, `lib/{product-answer,pricing-answer}.ts`, `README.md`, `apps/web/README.md`, `packages/{domain,design-tokens}/README.md`, `docs/{README,setup,runbook}.md`, `docs/plans/README.md`, `docs/design/imagery.md`, `DESIGN.md`, `PRODUCT.md`; create `docs/adr/0022-shop-core-and-looks.md`.

- [ ] **Step 1:** Lint rule: files in `apps/web/src/lib`, `apps/web/src/server`, `packages/domain` and `packages/pricing` (tests excepted) may not import from `components/`, `app/`, `@argiva/ui` or `*.module.css`. Two existing type imports of `components/admin/form-state` break it: move that types-only file to `lib/form-state.ts` and leave a re-export behind. Prove the rule by adding a bad import, seeing lint fail, and removing it.
- [ ] **Step 2:** Documents. ADR 0022: two layers, pluggable looks, one look at a time; revises ADRs 0011 and 0019. Setup: sample products, WhatsApp. Runbook: changing a look, turning WhatsApp on. Roadmap: Stage 4 replaced, with the new order. Record two items for before opening: Cloudflare caching of `/photos/`, and removing the old tables and old pricing code.
- [ ] **Step 3:** Full check from a clean copy: install, build, lint, typecheck, unit, integration, browser tests, `docker build`. Expected: all pass.
- [ ] **Step 4:** Update the code map (`.ua/`) and `sdd/`. Final review by one `opus` reviewer over the whole change.
