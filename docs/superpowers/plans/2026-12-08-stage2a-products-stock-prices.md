# Stage 2a: products, stock and prices — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owner and staff can enter products with sizes, pieces or counts and approved prices, and practise all of it in the playground.

**Architecture:** Product rules are pure functions in `@argiva/domain`, used by both the server services and the browser-only playground. New `catalog_*` tables sit beside the old product tables. Admin services follow the stage 1 pattern (`requireActor`, one transaction, advisory lock, version check, audit).

**Tech Stack:** TypeScript 6, Next.js 16.4.6, Drizzle 0.45, Postgres 17, Zod, Vitest, Playwright.

**Spec:** [Stage 2 design](../specs/2026-12-08-stage2-products-stock-design.md) (part 2a and the practice area).

## Global Constraints

- **No `git commit` or `git push`** (repository rule). "Checkpoint" steps run the checks instead.
- Money is integer paise; weight is integer centigrams; percentages are basis points. Prices come only from `calculatePrice` in `@argiva/pricing`.
- Additive migrations only. Do not change `categories`, `products`, `product_variants` or any shop code.
- Every service checks the role in the database (`requireActor`) and audits each change with `recordAudit` in the same transaction.
- Nothing is pre-filled: no sizes, occasions, styles, products or prices (practice samples excepted).
- The playground sends nothing to the server.
- Styling uses `--argiva-*` tokens; phone and computer equally; WCAG 2.2 AA; plain English.
- Settings only through `@argiva/config`. No new owner setup in 2a.
- Test first. After each task update `sdd/state.json` and `sdd/stage-2-products-stock.md`.
- Commands use `npx --loglevel=error pnpm@12.16.1`, written `pnpm` below. Integration and browser tests need `E2E_POSTGRES_URL` pointing at a throwaway Postgres, never the owner's database.
- 2a has no publish button. Rules for published products are still enforced and tested by setting the status in test data.

## Decisions made in this plan (owner may change)

1. A new piece **copies** the size price. Changing a size price later does not change pieces that already have one (bulk changes are stage 3).
2. Piece-rate pieces **waiting** because their size had no price take it, and become available, when that size price is saved or approved.
3. Marking sold lowers nothing else: by-piece changes the piece state; by-count staff lower the quantity.

## Review Focus

1. The same "add pieces" form is sent twice: the second is refused as out of date and no duplicate appears (Task 4).
2. Weights typed as `24.1, 24,6`, blank lines, `0`, `-1` or `24.123`: refused naming the bad entry; nothing is saved (Tasks 1 and 4).
3. A size with pieces or stock is unticked: refused with the reason (Task 4).
4. A piece is sold or withdrawn while its price request waits: approval saves the price and does not bring the piece back (Task 5).
5. A product code is changed and later reused by another product: piece codes never collide or repeat; numbering skips taken codes (Task 4).

## File structure

| Path | Responsibility |
|---|---|
| `packages/domain/src/products.ts` | Pure product, piece, price-record and stock rules |
| `packages/domain/src/permissions.ts` | New actions |
| `packages/db/src/schema.ts`, `packages/db/drizzle/0004_*.sql` | New tables |
| `apps/web/src/server/admin/lists.ts` | Size, occasion and style lists |
| `apps/web/src/server/admin/products.ts` | Product details, copy, archive, listing |
| `apps/web/src/server/admin/stock.ts` | Sizes, quantities, pieces, states |
| `apps/web/src/server/admin/prices.ts` | Save, request and approve prices |
| `apps/web/src/lib/product-form.ts` | Reading form values |
| `apps/web/src/app/admin/lists/`, `…/products/` | Screens and server actions |
| `apps/web/src/components/admin/products/` | Product screen components |
| `apps/web/src/components/admin/playground/products/` | Practice products (store and screens) |

---

### Task 1: Product rules and permissions

**Files:** Create `packages/domain/src/products.ts`, `products.test.ts`. Modify `permissions.ts`, `permissions.test.ts`, `index.ts`, `package.json` (add `"@argiva/pricing": "workspace:*"`), `README.md`.

**Interfaces — Produces:**

```ts
type Tracking = 'piece' | 'count';
type PricingMethod = 'piece_rate' | 'calculator';
type ProductState = 'draft' | 'published' | 'archived';
type PieceState = 'waiting_price' | 'available' | 'sold' | 'withdrawn';
interface SavedPrice { beforeGstPaise: number; finalPaise: number; handSet: boolean; input: PriceInput }
function savedPriceFrom(input: PriceInput): { ok: true; price: SavedPrice } | { ok: false; reason: string };
function priceBasisKey(input: PriceInput): string;          // stable; ignores typedPricePaise
function newPiece(method: PricingMethod, sizePrice: SavedPrice | null): { state: PieceState; price: SavedPrice | null };
function stateAfterPricing(current: PieceState): PieceState; // waiting_price -> available; others unchanged
function mayMovePiece(role: string, from: PieceState, to: PieceState): boolean;
function mayEditDetails(role: string, state: ProductState): boolean;
function structureLocked(state: ProductState, pieceCount: number, sizesInUse: boolean): boolean; // sizesInUse: any size has stock or a price
function hasLowStock(/* see packages/domain/src/products.ts */): boolean; // only non-archived products with stock to run low
function parseWeights(text: string): { ok: true; centigrams: number[] } | { ok: false; entry: string };
function nextPieceCode(productCode: string, from: number, taken: ReadonlySet<string>): { code: string; next: number };
function isLowStock(available: number, limit: number): boolean; // available <= limit
```

New `AdminAction` values: `products.view` (all three roles), `products.edit` (all three; live products further limited by `mayEditDetails`), `stock.edit` (all three), `products.price` (owner, manager), `products.manage` (owner, manager: archive, publish), `lists.manage` (owner, manager).

- [ ] **Step 1: Failing tests.** Include:

```ts
expect(newPiece('piece_rate', price800)).toEqual({ state: 'available', price: price800 });
expect(newPiece('piece_rate', null)).toEqual({ state: 'waiting_price', price: null });
expect(newPiece('calculator', price800)).toEqual({ state: 'waiting_price', price: null });
expect(stateAfterPricing('sold')).toBe('sold');
expect(mayEditDetails('catalog_editor', 'draft')).toBe(true);
expect(mayEditDetails('catalog_editor', 'published')).toBe(false);
expect(mayMovePiece('catalog_editor', 'available', 'sold')).toBe(true);
expect(mayMovePiece('catalog_editor', 'sold', 'available')).toBe(false);   // only owner, manager undo
expect(mayMovePiece('owner', 'waiting_price', 'available')).toBe(false);   // only pricing does this
expect(parseWeights('24.1\n24.6, 25')).toEqual({ ok: true, centigrams: [2410, 2460, 2500] });
for (const bad of ['0', '-1', '24.123', 'abc']) expect(parseWeights(bad)).toEqual({ ok: false, entry: bad });
expect(parseWeights('24.1, 24,6')).toEqual({ ok: false, entry: '24,6' });   // never read as two weights
expect(nextPieceCode('KDA', 1, new Set(['KDA-1']))).toEqual({ code: 'KDA-2', next: 3 });
expect(priceBasisKey({ ...calc, typedPricePaise: 1 })).toBe(priceBasisKey({ ...calc, typedPricePaise: 2 }));
expect(priceBasisKey({ ...calc, ratePaisePerGram: 1 })).not.toBe(priceBasisKey(calc));
```

  Also: every role/action pair in the permissions table test, including `catalog_editor` refused `products.price`.
- [ ] **Step 2:** `pnpm --filter @argiva/domain test` fails.
- [ ] **Step 3:** Implement. `parseWeights` splits on new lines, semicolons and a comma followed by a space (a comma between digits is a bad entry), ignores blank entries, allows at most 2 decimals and at most 100 entries.
- [ ] **Step 4:** Tests pass; `pnpm typecheck` passes. README documents each rule.

### Task 2: Database tables

**Files:** Modify `packages/db/src/schema.ts`, `README.md`; generate `drizzle/0004_*.sql` with `pnpm --filter @argiva/db db:generate`. Test: extend the schema tests in `packages/db/src/`.

**Produces** (Drizzle exports; ids uuid, times with time zone, money `bigint` number mode):

| Export | Columns of note |
|---|---|
| `sizeLists`, `sizeValues` | name unique; values: `listId`, `label`, `position`, `retired`; unique (`listId`,`label`) |
| `occasions`, `styles` | name unique, `retired` |
| `catalogProducts` | `code` unique; `categoryId` → `categories`; `state` default `draft`; `tracking`; `method`; `silverCategoryId` null; `purity`,`purityVerified`,`finish` null; `sizeListId` null (null = one size); detail text fields; `soldAsPair`; `shownFields` jsonb; `lineOverrides` jsonb; `lowStockLimit` null; `nextPieceNumber` default 1; `version` default 1 |
| `catalogProductSizes` | `productId`, `sizeValueId` null for one size, `quantity` default 0, `weightCentigrams` null, price columns, `version`, `priceVersion`; unique (`productId`,`sizeValueId`) with nulls not distinct |
| `catalogPieces` | `productId`, `sizeId`, `code` unique, `weightCentigrams` null, `state`, `lineOverrides`, price columns, `version`, `priceVersion`; foreign key (`sizeId`, `productId`) to sizes |
| `catalogProductOccasions`, `catalogProductStyles` | join tables |
| `stockSettings` | single row, `lowStockLimit` default 1 |

Price columns: `priceBeforeGstPaise`, `priceFinalPaise`, `priceHandSet`, `priceInput` jsonb, `pricedBy`, `pricedAt`; a check constraint makes the first four all set or all empty. Checks: `quantity >= 0`; calculator products have `silverCategoryId`; piece-rate products have `purity` and `finish`. Extend `changeTargetTypeEnum` with `'size_price'`, `'piece_price'`.

- [ ] **Step 1:** Failing tests: each check constraint rejects a bad row; the migration only creates (reuse the additive-migration test).
- [ ] **Step 2:** Fail. **Step 3:** Schema and migration. **Step 4:** `pnpm --filter @argiva/db test` and `pnpm typecheck` pass (add the two new target types to `KINDS` handling as a refusal until Task 5).

### Task 3: Lists and product details

**Files:** Create `server/admin/lists.ts`, `products.ts`, `lists.integration.test.ts`, `products.integration.test.ts`. Modify `server/admin/pricing-shared.ts` (new refusal messages and the two unique constraint names), `audit.ts` (`list.saved`, `product.saved`, `product.copied`, `product.archived`, `product.restored`).

**Consumes:** `requireActor`, `inTransaction`, `takePricingLock`, `refuse`, `stop` from `pricing-shared`; Task 1 rules.

**Produces** (all return `PricingResult`, take `deps: PricingDeps = defaultDeps()` last):

```ts
listLists(viewer); saveSizeList(viewer, { id?, expectedVersion?, name, values: { id?, label, retired }[] });
saveTag(viewer, 'occasion' | 'style', { id?, name, retired });
createProduct(viewer, ProductDraft); updateProduct(viewer, { id, expectedVersion, ...ProductDraft });
copyProduct(viewer, id); archiveProduct(viewer, { id, expectedVersion }); restoreProduct(viewer, { id, expectedVersion });
getProduct(viewer, id): ProductView;           // details, sizes, pieces, pending price requests
listProducts(viewer, { search?, filter?: 'draft' | 'waiting_price' | 'low_stock' | 'archived' });
suggestProductCode(viewer, categoryId): string; // category initials and next number
```

`ProductDraft` holds every field in the spec's "Product" bullet plus `tracking`, `method`, `silverCategoryId` or `purity/purityVerified/finish`, `sizeListId`, `occasionIds`, `styleIds`, `lineOverrides`, `shownFields`. A draft may save with only name, code, category, tracking, method and silver filled. Limits: name 80, code 30 (`A–Z 0–9 -`), text fields 4000.

- [ ] **Step 1:** Failing integration tests: each role against each function (editor refused lists, archive, and editing a published product); duplicate code and name refused; stale version refused; used size value is retired not deleted; copy keeps details, silver, sizes and charges and has **no** prices, quantities or pieces, state `draft`, name ending ` (copy)`, new code; changing `tracking` or `method` refused when `structureLocked`.
- [ ] **Step 2:** Fail. **Step 3:** Implement. **Step 4:** `pnpm test:integration` passes.

### Task 4: Sizes, quantities and pieces

**Files:** Create `server/admin/stock.ts`, `stock.integration.test.ts`. Add audit actions `stock.sizes_saved`, `stock.quantity_changed`, `stock.pieces_added`, `stock.piece_changed`, `stock.settings_saved`.

**Produces:**

```ts
saveSizes(viewer, { productId, expectedVersion, sizes: { sizeValueId: string | null, weightCentigrams?: number }[] });
setQuantity(viewer, { sizeId, expectedVersion, quantity });         // 0..100000
addPieces(viewer, { productId, expectedVersion, sizeId, weights?: string, count?: number }); // exactly one; count (1..100) is piece rate only
movePiece(viewer, { pieceId, expectedVersion, to: PieceState });
updatePiece(viewer, { pieceId, expectedVersion, weightCentigrams?, lineOverrides? });
saveLowStockLimit(viewer, { limit });                              // owner and manager
```

Rules: `addPieces` uses `newPiece` and `nextPieceCode`, and bumps the product version and `nextPieceNumber`. `saveSizes` is a details change (`mayEditDetails`); quantities and pieces are stock changes (`stock.edit`). Changing a calculator piece's weight or charges clears its price and returns an `available` piece to `waiting_price`; this needs `mayEditDetails` or a draft.

- [ ] **Step 1:** Failing tests: Review Focus 1, 2, 3 and 5; editor adds pieces to a published product (piece rate with size price → `available`, calculator → `waiting_price`); editor cannot undo sold; calculator pieces without weights refused; counts refused on a by-piece product and the reverse.
- [ ] **Step 2–4:** Fail, implement, pass.

### Task 5: Prices and approval

**Files:** Create `server/admin/prices.ts`, `prices.integration.test.ts`. Modify `change-requests.ts`, `pending-for.ts`, `lib/change-view.ts`, `components/admin/pricing/approval-list.tsx` and their tests.

**Produces:**

```ts
type PriceTarget = { type: 'size' | 'piece'; id: string };
suggestPrice(viewer, target): PricingResult<{ result: PriceResult }>;   // saved rounding and GST, silver category rate, lines + product then piece overrides
savePrice(viewer, { target, expectedVersion, typedPricePaise?: number }): Promise<SaveResult>; // omitted = take the suggestion
```

Owner: applied (`price.saved` audit). Manager: `change_requests` row with `targetType` `size_price`/`piece_price`, `after = { name, productId, price: SavedPrice, basisKey }`. `decideRequest` approval recomputes the input and refuses with `stale` if `priceBasisKey` or the target's `priceVersion` differs from the request's `baseVersion` (`version` guards stock and details; `priceVersion` goes up on every saved-price change, including clearing it; restocking or selling never cancels a waiting price). Applying a piece price uses `stateAfterPricing`. Applying a size price on a piece-rate product also prices that size's `waiting_price` pieces (plan decision 2). Piece-rate targets require `typedPricePaise`.

- [ ] **Step 1:** Failing tests: Owner applies; Manager requests and old price stays; Editor refused; approve, reject, replace-with-newer; approval refused after a rate, charge, rounding, GST or weight change; a rate change leaves every saved price unchanged; Review Focus 4; decision 1 and 2.
- [ ] **Step 2–4:** Fail, implement, pass. Approvals screen shows product, size or piece, old and new price.

### Task 6: Lists and product screens

**Files:** Create `app/admin/lists/{page.tsx,actions.ts}`, `app/admin/products/{page.tsx,new/page.tsx,[id]/page.tsx,[id]/sizes/page.tsx,[id]/price/page.tsx,[id]/check/page.tsx,actions.ts}`, `lib/product-form.ts`, `components/admin/products/*`, tests beside them. Modify `components/admin/sections.ts` (Products: `products.view`; Lists: `lists.manage`).

**Consumes:** Tasks 3–5; `openAdminPage`, `openAdminAction`, `AdminShell`, `useAdminAction`, `PricingFormState`, `lib/rupees`.

- [ ] **Step 1:** Failing component and action tests: every action refuses a wrong role with `Your role does not allow this.`; a refusal keeps typed values; editor sees prices read-only; bad weight message names the entry and says to use a dot for grams; the composition label shown comes from `generateCompositionLabel`.
- [ ] **Step 2:** Fail. **Step 3:** Build the four steps (details, sizes and pieces, price, check), each openable directly, saved as draft. The price step edits charge changes for the product and for a piece, and has a **Try in playground** button that copies the product into practice. The check step lists what is missing and says publishing arrives with photos and that shoppers see nothing until stage 4. **Step 4:** Pass, including axe checks.

### Task 7: Home, low stock, guide text and help

**Files:** Modify `app/admin/page.tsx`, `app/admin/help/{page.tsx,examples.ts}`, `app/admin/settings/` (low-stock limit), tests.

- [ ] **Step 1:** Failing tests: home lists drafts, items waiting for a price and low stock (by count per size, by piece per product, product limit overriding the default); each role sees only what it may act on.
- [ ] **Step 2–4:** Fail, implement, pass. Help explains by piece and by count, the two pricing methods and the restocking rule with a worked example.

### Task 8: Practice products (data and rules)

**Files:** Create `components/admin/playground/products/practice-products.ts` and `.test.ts`.

**Consumes:** Task 1 rules and `@argiva/pricing` only — no server imports.

**Produces:** a store under its own key `argiva.practice.products.v1` (stage 1 practice data is untouched), with samples (a piece-rate toe ring by count, a calculator kada by piece, both made-up), and pure actions: `saveList`, `saveProduct`, `copyProduct`, `archive`, `saveSizes`, `setQuantity`, `addPieces`, `movePiece`, `savePrice`, `decideRequest`, `setLowStockLimit`, `copyRealProduct(view: ProductView)`, `reset`. Each takes `tryAs: 'owner' | 'manager' | 'catalog_editor'` and answers `{ ok: true, state } | { ok: false, message }`.

- [ ] **Step 1:** Failing tests: all four product kinds; each role's refusals match `can`, `mayEditDetails` and `mayMovePiece`; Manager price waits then approves or rejects; restocking rule both ways; unreadable stored data shows samples with a message; no `fetch` is called.
- [ ] **Step 2–4:** Fail, implement, pass.

### Task 9: Practice screens

**Files:** Create `components/admin/playground/products/*.tsx` and tests; modify `app/admin/playground/page.tsx`, `playground.tsx` (tabs: Prices, Products), `components/admin/guide/steps.ts`.

- [ ] **Step 1:** Failing tests: every Task 8 action reachable on screen; **Try as** switch changes what is offered; PRACTICE shown on every view; Reset restores samples.
- [ ] **Step 2–4:** Fail, implement, pass. Guide gains "try products in the playground", then "add your first product", per role.

### Task 10: Browser tests

**Files:** Create `apps/web/e2e/admin-products.spec.ts`, `admin-practice-products.spec.ts`; extend `admin-forbidden.spec.ts`, `admin-screens.spec.ts`.

- [ ] **Step 1:** Tests on phone and computer: enter one product of each of the four kinds; Manager price request then Owner approval; editor adds a piece; direct requests for forbidden actions refused; practice sends no request other than page loads; axe on every new screen.
- [ ] **Step 2:** `pnpm build && pnpm test:integration && pnpm e2e` pass.

### Task 11: Documentation, verification and code map

**Files:** `README.md`, `docs/setup.md` (state that 2a needs no setup), `docs/runbook.md` (products, stock, approvals, low stock), app and package READMEs, new `docs/adr/0018-product-and-stock-model.md` (revises ADR 0006), `docs/adr/README.md`, `docs/decisions.md`, `docs/README.md`, `docs/plans/README.md`, `.ua/`.

- [ ] **Step 1:** Write docs; check every relative link resolves.
- [ ] **Step 2:** On a clean copy: `pnpm install --frozen-lockfile`, `build`, `lint`, `typecheck`, `test`, `test:integration`, `e2e`, and the Docker image migrate, seed and `scripts/smoke.mjs` on an empty database. All pass.
- [ ] **Step 3:** Whole-change review; fix findings; write `sdd/stage-2a-handover.md`. Update the code map after the owner commits.
