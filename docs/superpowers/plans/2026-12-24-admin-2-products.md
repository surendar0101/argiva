# Admin Redesign Part 2, Products: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff find any product at once, add one in a single sheet, edit it on one page that saves by itself, and see it as a customer would before it is public.

**Architecture:** New screens are written against one typed `ProductDesk` interface. The real page fills it with server actions, Practice fills it with the practice store, so no screen is built twice. Text saves go field by field with the value the person started from, so two people clash only on the same field. The list is paged and filtered in the database. The preview has its own read and never touches the shop's public reads.

**Tech Stack:** Next.js 16, React 19, Drizzle and Postgres (`pg_trgm`, already enabled), CSS modules, IndexedDB, Vitest, Playwright. No new packages.

**Spec:** [design](../specs/2026-12-23-admin-redesign-design.md) section 4 (Part 2); [Round 3](../../../sdd/redesign/admin/mocks/round-3/spec.md) Option 1 with its owner decisions; [Round 4](../../../sdd/redesign/admin/mocks/round-4/spec.md) section 2; [Round 6](../../../sdd/redesign/admin/mocks/round-6/spec.md) 3.1, 3.2, 3.5, 4 to 8, 12. Look: [look-spec.md](../../../sdd/redesign/admin/mocks/round-1-2/look-spec.md). Working reference: `sdd/redesign/admin/mocks/round-1-2/src/` (`r3.js`, `r4.js`, `r6.js` and their CSS).

## Global Constraints

- Branch `admin-2-products`. Local commits are allowed for this run; never push, merge or deploy.
- Commands: `npx --loglevel=error pnpm@12.16.1` (written `pnpm`). Database tests: `E2E_POSTGRES_URL=postgres://argiva:argiva_ci_only@127.0.0.1:55441`, never port 5432. Ports 3000 and 3200 to 3207 belong to others: build and serve from a scratchpad copy.
- Read the guide in `node_modules/next/dist/docs/` before using a Next feature (`apps/web/AGENTS.md`).
- Subagents: `sonnet` builds and reviews; `opus` reviews Tasks 4 and 10 and does the one final review. About 60 steps per task.
- Every page starts with `openAdminPage(action)`; every action with a gate from `open-admin.ts`. Hiding a control never replaces the server check.
- Migrations only add. Pricing, stock and publishing rules do not change. Free tier only.
- Prices, offers, stock, publishing, archiving and copying never save by themselves.
- Limits as today: name 80, product text 4000, notes 500, quantity 100000, 100 pieces at once, 5 photos of 10 MB.
- Banned on screen: "By piece", "By count", "Calculator", "Piece rate", "Composition", "draft mode", "render", "viewport", "staging". Stamps: LIVE, DRAFT, NEEDS PRICE, WAITING, PROBLEM.
- WCAG 2.2 AA in light and dark, targets at least 44 px, 390 px and 1280 px wide, reduced motion respected. Hex colours only in `packages/design-tokens`.
- Every new action has its practice version in this part.
- Every task ends with lint, typecheck and its tests passing, and `sdd/state.json` and `sdd/redesign.md` updated.

## Review Focus

1. **Someone else signs in on a shared phone while changes are kept there:** they never see or send them. (Task 5)
2. **The same save arrives twice** (double tap, or a retry after the answer was lost): one product, one copy, one change. (Tasks 1, 4, 9)
3. **A product changes while the list is being paged:** no row is lost or shown twice in the pages already loaded. (Task 2)
4. **A live product's required text is emptied by autosave:** refused with the reason; the typed text stays. (Tasks 4, 6)
5. **A photo fails halfway through Quick add:** the draft is kept and says which photo is missing; it is never published without one. (Task 9)

## Rulings

| Choice | Why | If wrong |
|---|---|---|
| Select mode and the bulk bar wait for Part 3 | Both buttons lead to Part 3 screens (Change many, bulk offers). No dead buttons | Add earlier |
| A field conflict is found by comparing the stored value with the value the person started from | Needs no version per field, and a value changed and changed back is no conflict | Add versions per field |
| "Ravi changed this" comes from History (`product.saved`) | Already recorded with who and when | Store it on the field |
| Quick add holds photos in the browser until Save, then creates the draft and uploads | An upload needs a product, and a product needs a name. No empty drafts from abandoned sheets | Create the draft on the first photo |
| Undo of Archive is allowed for 60 seconds on the server; the toast shows 10 | Slow phones; still short | One constant |
| Undo of Publish is an ordinary unpublish | Same result, already checked and recorded | None |
| Old step addresses (`/photos`, `/sizes`, `/price`, `/check`) redirect to the section on the one page | Saved links and History links keep working | Remove the redirects |
| "Work it out from the weight" uses the existing suggestion; no pricing code is touched | Money rules stay where they are | None |
| The shop tile and the look preview are Parts 3 and 4 | They sit in screens of those parts | Move |

## Files

| Path | Holds |
|---|---|
| `packages/db/src/schema.ts`, `packages/db/drizzle/0010_*.sql` | New columns, `admin_once`, indexes |
| `apps/web/src/server/admin/once.ts` | One-time tokens |
| `apps/web/src/server/admin/product-list.ts` | Paged list, counts, `findPiece` |
| `apps/web/src/server/admin/product-fields.ts` | Field saves with conflicts |
| `apps/web/src/server/admin/stock-table.ts` | One Save for the size table |
| `apps/web/src/server/admin/preview.ts` | The preview's own read |
| `apps/web/src/modules/products/` | `desk.ts`, `list/`, `page/`, `quick-add/`, `saves/`, `preview/` screens and CSS |
| `apps/web/src/app/admin/(signed-in)/products/` | Pages and actions only |
| `apps/web/src/app/admin/preview/products/[id]/` | Band page and inner frame |

---

### Task 1: Tables and one-time tokens

**Files:** Modify `packages/db/src/schema.ts`, `packages/db/src/schema.test.ts`, `server/admin/product-writes.ts` and the callers of `bumpProduct`. Create migration `0010`, `server/admin/once.ts`, `once.integration.test.ts`.

**Interfaces, produced:**
- `catalog_products.updated_by uuid null`, `archived_from text null` (`draft` or `published`), `archived_at timestamptz null`.
- Table `admin_once`: `token uuid` primary key, `user_id uuid`, `action text`, `answer jsonb null`, `created_at timestamptz`.
- `once<T extends object>(tx, input: { token: string; userId: string; action: string }, work: () => Promise<T>): Promise<T>`. The first call does the work and stores the answer in the same transaction. A repeat by the same person for the same action returns the stored answer. Another person's or another action's token stops with `invalid_details`.
- `bumpProduct(tx, row, changes, actorId)` also sets `updatedBy`.

- [ ] **Step 1: Failing tests:** two calls at the same moment with one token do the work once and give the same answer; a failed `work` leaves no token behind, so a retry works; another person's token is refused; tokens older than 24 hours are removed when a new one is stored (at most 50 at a time); `updated_by` is set by a details save, a size save, a photo change and a publish.
- [ ] **Step 2:** Run them (`pnpm --filter @argiva/web test:integration once`). Expected: fail. Add the schema and migration, with indexes: GIN trigram on `lower(name)` and on `lower(code)`, and `(updated_at desc, id desc)`. `change_requests` already has the indexes the list needs. Implement. Expected: pass.
- [ ] **Step 3:** Run the migration twice against an empty and a filled database (`packages/db` tests and the seed). Expected: no error, no row changed.

### Task 2: The list, counts and find by code

**Files:** Create `server/admin/product-list.ts`, `product-list.integration.test.ts`.

**Interfaces, produced:**
```ts
type ListChip = 'all' | 'draft' | 'needs_price' | 'waiting' | 'low_stock' | 'on_offer' | 'live' | 'archived';
type ListSort = 'changed' | 'name' | 'price' | 'stock';
interface ListQuery { q?: string; chip: ListChip; sort: ListSort; categoryIds: string[]; silver: { purity: PurityGrade; finish: FinishType }[]; method?: PricingMethod; noPhoto: boolean; after?: string }
interface ListRow { id; code; name; categoryName; state; needsPrice: boolean; waitingPaise: number | null; sentBack: boolean; price: { fromPaise; toPaise } | null; offer: { percentBasisPoints: number | null; fromPaise; toPaise; startsOn; endsOn; running: boolean } | null; stock: { count: number; pieces: boolean; low: boolean }; missing: PublishItem[]; photo: ShownPhoto | null; changedAt: Date; changedBy: string | null }
listProductPage(viewer, query): Promise<PricingResult<{ rows: ListRow[]; next: string | null; total: number }>>   // 50 rows
countProducts(viewer, query): Promise<PricingResult<{ counts: Partial<Record<ListChip, number>> }>>
findPiece(viewer, codeOrTag: string): Promise<PricingResult<{ found: { productId: string; pieceId: string | null; archived: boolean } | null }>>
```

- [ ] **Step 1: Failing tests:** 120 products come in pages of 50, 50, 20 with none lost or doubled, for all four sorts, with equal sort values; a product changed between pages does not repeat among rows already given; each chip's count equals its rows; low stock, needs price and on offer give the same answers as `hasLowStock`, `isWaitingForPrice` and `activeOffer` for every tracking and state; `%` and `_` match only themselves; an exact code comes first, then codes that start with it, then names; `KADA-3` finds its product and the piece; archived ones appear only under their chip, and `findPiece` names an archived match; a changed or made-up `after` starts again from the first page.
- [ ] **Step 2: Failing role tests:** an Editor's rows have `waitingPaise: null` and `sentBack: false`, the answer to `chip: 'waiting'` is the plain list, and the counts have no `waiting`; a Manager's `sentBack` shows only their own requests.
- [ ] **Step 3:** Implement with `readFor`. Sizes, pieces, offers and photos are read only for the 50 rows. At most 6 trips, 3 of them one after another; prove it with `test/count-trips.ts`.
- [ ] **Step 4:** Time it with 1,000 seeded products: under 150 ms on this computer. Put the figure in the task report.

### Task 3: The Products list screen

**Files:** Create `modules/products/list/*`. Replace `products/page.tsx`, `products/loading.tsx`. Add `loadMoreAction`, `findPieceAction` in `products/list-actions.ts`. Modify `eslint.config.mjs`: screens under `modules/<a>` may not import `modules/<b>`.

**Consumes:** Task 2.

- [ ] **Step 1: Failing component tests:** every row state of Round 4 section 2.5 with its exact words; chips with a count of 0 are hidden except All; "50 of 142 shown" and **Show 50 more**; active filters as removable chips; every empty, error and offline line of section 2.7; an Editor has no Waiting chip.
- [ ] **Step 2:** Implement section 2.1 to 2.5 and 2.7. The address holds `q`, `chip`, `sort` and filters; old `?search=` and `?filter=` still work. The counts load in their own Suspense boundary. The sort is remembered per device. Rows are links with `<LinkPending />`.
- [ ] **Step 3: Browser tests**, phone and computer: type a code and press Enter, the product opens; an unknown code offers **Add it**; open a row on page 2 and go back: same place, row marked; counts fail, the list still works; no sideways scroll at 390 px. Add the list to `admin-modes-screens.ts`.

### Task 4: Field saves, Undo archive, one copy per tap (Opus review)

**Files:** Create `server/admin/product-fields.ts`, `product-fields.integration.test.ts`. Modify `server/admin/products.ts`, `server/admin/open-admin.ts`, `products/actions.ts`.

**Interfaces, produced:**
```ts
type ProductField = keyof ProductDetails;            // never 'tracking', 'method', 'sizeListId' or 'lineOverrides'
interface FieldSave { productId: string; field: ProductField; base: unknown; value: unknown; token: string }
type FieldAnswer =
  | { status: 'saved'; version: number; savedAt: string; others: { field: ProductField; by: string; at: string }[] }
  | { status: 'conflict'; theirs: unknown; by: string; at: string }
  | { status: 'moved'; state: 'archived' | 'published' | 'draft'; by: string; at: string }
  | { status: 'refused'; message: string } | { status: 'signed_out' } | { status: 'unavailable' };
saveProductField(viewer, input: FieldSave): Promise<FieldAnswer>
openAdminSave(action): Promise<{ allowed: true; viewer } | { allowed: false; answer: { status: 'signed_out' } | { status: 'refused'; message } }>
undoArchive(viewer, { id, expectedVersion }): Promise<Saved>
copyProduct(viewer, id, token)
```

- [ ] **Step 1: Failing tests:** two people save different fields from the same starting page, both are kept and each is told of the other; the same field gives `conflict` with their value, name and time; saving the value already stored answers `saved` and writes no History; a repeated token writes once; emptying Care on a live product is refused with "A live product needs care instructions"; an Editor on a live product is refused; an archived product answers `moved`; an ended sign-in answers `signed_out` and does not redirect; a structural field is refused; one History entry per change.
- [ ] **Step 2: Failing tests for archive and copy:** Undo within 60 s puts a live product back live only if `missingForPublishing` is empty, otherwise as a draft; after 60 s it is refused; set-aside prices stay set aside; two copy calls with one token make one copy.
- [ ] **Step 3:** Implement. `saveProductField` locks the product row, compares `canonical` values of that field, then uses the same checks as `updateProduct`: move the shared part into one function that both call.

### Task 5: The saving engine in the browser

**Files:** Create `modules/products/saves/{engine.ts,kept-store.ts,use-field.ts,save-status.tsx}` with tests. Modify `clear-practice.ts` callers so that sign-out also clears kept changes.

**Interfaces, produced:**
```ts
interface KeptChange { person: string; space: 'real' | 'practice'; productId: string; field: ProductField; base: unknown; value: unknown; token: string; at: number }
createSaveEngine({ send, store, person, space, now, wait }): SaveEngine   // no React in it
useField(field): { value; set; blur; state: 'idle' | 'editing' | 'saving' | 'slow' | 'saved' | 'failed' | 'conflict' | 'queued'; retry; keepMine; useTheirs }
```

- [ ] **Step 1: Failing tests with a made-up clock:** text saves 800 ms after typing stops, or on blur; choices at once; one save in flight per field, and later typing replaces the waiting one; retries after 1, 3 and 9 s, then `failed` with the text kept; "Saving…" after 400 ms, "Still saving…" after 8 s; offline changes are kept in order and sent on return; `signed_out` keeps everything and sends it after signing in; **Keep mine** saves against their value.
- [ ] **Step 2: Failing tests for a shared phone:** kept changes of another person are neither returned nor sent, and are removed at the next sign-in; sign-out removes them; if IndexedDB is blocked, saving still works and the page says that changes are not kept on this device.
- [ ] **Step 3:** Implement. One `role="status"` line for the page.

### Task 6: The product page: frame, Basics, More details

**Files:** Create `modules/products/desk.ts`, `modules/products/page/{product-page,section,basics,more-details,conflict-sheet,signed-out-sheet,jump-strip}.tsx`. Replace `products/[id]/page.tsx` and `loading.tsx`; make the step pages redirect.

**Interfaces, produced:** `ProductDesk`: everything a product screen may ask for (`saveField`, `saveTable`, `addPieces`, `movePiece`, `savePrice`, `clearPrice`, `saveOffer`, photo calls, `publish`, `unpublish`, `archive`, `undoArchive`, `copy`, `previewHref`), with `space: 'real' | 'practice'` and `role`.

- [ ] **Step 1: Failing component tests:** section order and columns of Round 3 section 2.2; at most 9 controls with More details closed; **Silver** is one picker that sets purity and finish (or the silver type) together; tags that are missing from the loaded choices stay on the product after a save; the role table of 2.9 for Basics, on a draft and on a live product; every state of 2.3 with its exact words; the conflict sheet underlines what differs and loses neither value.
- [ ] **Step 2:** Implement 2.2, 2.3 and 2.7. "Are the pieces different?" and the price method ask first, use `updateProduct`, and show why they are locked.
- [ ] **Step 3: Browser tests:** two people edit different fields, then the same field; the connection drops and returns; the sign-in ends during an edit and the change survives signing in again; a different person signs in and sees nothing kept.

### Task 7: Photos, sizes and stock, pieces, price

**Files:** Create `server/admin/stock-table.ts` with tests; `modules/products/page/{photos,size-table,piece-table,price,photo-guide}.tsx`. Reuse `photos-flow.ts`.

**Interfaces, produced:**
```ts
saveStockTable(viewer, { productId, expectedVersion, token, rows: { sizeValueId: string | null; ticked: boolean; quantity: number; weightCentigrams: number | null; expectedVersion: number | null; price?: { paise: number; expectedVersion: number } }[] }): Promise<PricingResult<{ version: number; rows: { sizeValueId: string | null; ok: boolean; message?: string }[] }>>
```

- [ ] **Step 1: Failing server tests:** four sizes with stock and prices in one call; one bad price is named and the other rows are saved; a Manager's prices become requests while the stock applies; an Editor's `price` is refused even if sent, and the stock in the same call is saved; a size with stock cannot be unticked; a changed row is named, not overwritten; a repeated token saves once.
- [ ] **Step 2:** Implement with the existing size, quantity and price functions inside one transaction, a savepoint per row.
- [ ] **Step 3: Component tests, then screens:** Round 3 sections 2.4, 2.5 and 2.6 with their exact words; button labels "Save 4 sizes" and "Save stock and send 4 prices"; weights read back before adding; photo refusals in plain words; the photo guide appears the first time **Take photo** is used, then only from its link; Save price is disabled offline with "Needs a connection". Do not build the mock's sample photo link.
- [ ] **Step 4: Browser tests:** reorder photos by keyboard; a Manager sends a price and the line "waiting for" appears; an Editor changes stock on a live product.

### Task 8: Ready bar, publish, menu, leaving the page

**Files:** Create `modules/products/page/{ready-bar,product-menu,leave-guard,undo-toast}.tsx`.

- [ ] **Step 1: Failing component tests:** the words of Round 3 sections 2.8, 2.10 and 2.11 for each role; each missing item is a link that opens, scrolls to and focuses its field; the list comes from `missingForPublishing`; Publish, Copy and Archive are disabled at the first tap; the guard appears only for an unsaved price, an unsaved table or queued changes.
- [ ] **Step 2:** Implement. The toast with Undo stays 10 s and pauses while it has focus or the pointer is on it.
- [ ] **Step 3: Browser tests:** publish and Undo; archive a live product with a waiting price, Undo, it is live and the price still needs sending again; copy with a double tap gives one copy.

### Task 9: Quick add

**Files:** Create `modules/products/quick-add/*`, `products/quick-add-actions.ts`, `server/admin/quick-add.ts` with tests. Replace `products/new/page.tsx` (it opens the sheet over the list). Modify `frame/bottom-bar.tsx`, `frame/rail.tsx`.

**Interfaces, produced:** `quickAdd(viewer, { token, details, sizes, prices }): Promise<PricingResult<{ id: string; version: number; code: string }>>` creates the draft with its stock and prices in one transaction. `careFromLast(viewer, categoryId): Promise<{ care: string; from: string } | null>`. `codeTaken(viewer, code): Promise<boolean>`.

- [ ] **Step 1: Failing server tests:** a repeated token returns the same product; a Manager's price becomes a request; an Editor's price is refused; a taken code is refused and nothing is made; care comes from the newest product in the category that has some, and never from an archived one.
- [ ] **Step 2: Failing component tests:** field order and words of Round 3 section 2.1; Silver is never filled in; the reason beside a disabled button; the button set of each role; the closing sheet with **Keep draft**, **Discard** and **Keep editing**; the empty states of section 4.
- [ ] **Step 3:** Implement. Order on **Save and publish**: create, upload the photos, publish. If a photo fails, stop there: "Saved as a draft. 1 photo did not upload" with **Try again**.
- [ ] **Step 4: Browser tests:** Home to published in 4 taps and 6 entries on a phone; a photo that fails leaves a draft; a double tap makes one product.

### Task 10: Preview, server side (Opus review)

**Files:** Create `server/admin/preview.ts` with tests, `app/admin/preview/products/[id]/{page,frame/page}.tsx`. Modify `lib/catalog.ts` (export `assembleDetail` only) `src/security-headers.ts`, `src/proxy.ts` and their tests.

**Interfaces, produced:** `getPreviewPage(viewer, id, { waiting: boolean }): Promise<PricingResult<{ product: ProductDetail; related: CatalogProduct[]; state: ProductState; missing: PublishItem[]; hasWaiting: boolean; practice: false }>>`.

- [ ] **Step 1: Failing tests:** with a draft's preview open, the public product page, photo, search, suggestions, related and sitemap reads all refuse it; a live product gives the same data as `getProductPage`; a draft without silver, category, price or photo does not fail; an Editor asking for waiting prices gets the plain preview with `hasWaiting: false`; rates, charges, notes and stock above the shop's limit are absent from the answer.
- [ ] **Step 2: Failing header tests:** `private, no-store` and `noindex` on both addresses; the inner frame alone has `frame-ancestors 'self'` and `SAMEORIGIN`; every other address, shop and admin, still has `'none'` and `DENY`; the inner address opened by itself goes to the band page; signed out goes to sign-in.
- [ ] **Step 3:** Implement Round 6 section 12, S1, S2, S3, S5 and S7.

### Task 11: Preview screens

**Files:** Create `modules/products/preview/{band,preview-provider,in-a-list}.tsx`. Modify the shop's product parts only where they need the provider.

- [ ] **Step 1: Failing component tests:** each band message of Round 6 section 3.1; **Add to bag** and links give their message and leave `argiva-cart` and `argiva:recent-searches` unchanged; no Publish or Approve button; the states of section 4 for product preview.
- [ ] **Step 2:** Implement 3.1, 3.2 and 3.5. The tab opens inside the tap and is sent on when the save answers. It refreshes only when the person returns.
- [ ] **Step 3: Browser tests:** preview a draft in one tap; switch to Phone and In a list; close and focus returns to **Preview**; the shop's own product tests and pictures are unchanged.

### Task 12: Practice

**Files:** Modify `components/admin/playground/products/*`. Create `practice-desk.ts` with tests. Remove the old step screens and forms that nothing uses.

- [ ] **Step 1: Failing tests:** `practiceDesk` satisfies `ProductDesk`; the list, Quick add, product page, copy, archive with Undo and preview work on practice data; messages start with "Practice:"; no server action that writes is called; ended practice shows "Practice has ended"; practice saved by the previous version still opens.
- [ ] **Step 2:** Implement, then delete unused old files. The remaining tests must cover what the deleted tests covered: list each deleted test and its replacement in the report.
- [ ] **Step 3:** Run the practice browser tests. Expected: pass.

### Task 13: Findings and small points

- [ ] **Step 1:** A16: a failing test, then the fix, so that a photo of an unpublished product is not served from a cache after unpublishing beyond the time the browser itself keeps it. State the remaining time in the runbook.
- [ ] **Step 2:** `<LinkPending />` on the links listed in `sdd/redesign/admin/part-1-decisions.md`, with one test that walks every admin link.
- [ ] **Step 3:** The dashed disabled main button with its reason (look spec 4.11) as one shared part, used by Tasks 7 to 9.

### Task 14: Documents and final checks

- [ ] **Step 1:** README, `docs/setup.md` (nothing new to set up: say so), `docs/runbook.md` (adding a product, kept changes, preview, Undo), `apps/web/README.md`, an ADR for field saves and the preview frame, `docs/README.md`, the roadmap, the Help screens and Getting started.
- [ ] **Step 2:** The whole suite in a clean Linux copy, as CI does, with the image build and smoke test.
- [ ] **Step 3:** Final Opus review of the whole branch, one round of fixes, a re-check.
- [ ] **Step 4:** Code map, then `sdd/redesign/admin/handover.md`: push steps, the note that this part changes the database, the staging script (Round 3 section 8, Round 4 steps 1 to 4, Round 6 steps 1 to 5, 9 and 10), and what to do if something is wrong.
