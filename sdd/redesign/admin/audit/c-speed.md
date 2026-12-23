# Admin speed audit (static, read-only)

Scope: how much work each admin page does before it can show anything, found by reading code. Nothing was run. All paths below are under `apps/web/src` unless stated. Numbers are counts of database round trips, read off the code; real time per round trip needs measuring (see the last section).

Budget to judge against (`sdd/redesign/admin/brainstorm-plan.md`, section 3): usable in 1 s on staging, visible reaction in 0.1 s of a tap.

## 1. Headline

Every admin page is fully dynamic, has no loading screen, and does all its database work one step after another. A page makes roughly 6 to 40 round trips in a row. On a phone the user stares at the old page (or a blank one) until the very last one returns. The worst page is Home, the page every person lands on.

Two things multiply the cost everywhere: (a) every read opens its own transaction and re-checks the person again, and (b) each request re-checks the session with three queries before the page starts.

## 2. Per-page table

"Queries" counts the database round trips on the critical path, in order, including the 3 for the session check ("auth"). A transaction adds a BEGIN and a COMMIT round trip on top (not counted below; they add about 2 per service call). N = number of pending approval requests.

| Page | Est. sequential queries | Main cost |
|---|---|---|
| `/admin` Home (`app/admin/page.tsx:25-32`) | about 28 + 3N, in 5 separate transactions | Five unrelated calls awaited one after the other: guide (7), approvals (3 + 3N), products (7), price review (8, takes the global pricing lock). The product list loads every product with all sizes, pieces, offers and photos, just to show a few cards per filter (`home-products.tsx:42`, `SHOWN`). Price review loads every priced size and piece and prices them, only to count (`price-review.ts:211-217`). |
| `/admin/products` (`products/page.tsx:32`) | about 3 + 7 | No paging: whole catalogue plus all sizes, pieces, offers, photos in one go (`product-reads.ts:330-420`). Search is `ilike '%x%'` with `lower(name)` ordering, no index (`product-reads.ts:344-356`). One thumbnail request per card (see photos). |
| `/admin/products/new` | about 3 + 9 | `loadChoices` is three sequential service calls (`open-product.tsx:30-37`). |
| `/admin/products/[id]` | about 3 + 9 + 9 | `getProduct` (9 queries, `product-reads.ts:223-306`) then `loadChoices` (about 9) in sequence; they do not depend on each other. |
| `/admin/products/[id]/photos` | about 3 + 9 | Needs only photos, but `getProduct` loads sizes, pieces, details, pending requests too. |
| `/admin/products/[id]/sizes` | about 3 + 9 + 6 | `getProduct` then `listLists` in sequence. |
| `/admin/products/[id]/price` | about 3 + 9 + 3 + 6 + 6 + (3 + 3N) + 9 = 36 or more | Slowest detail page: product, categories, price suggestions, offers, pending requests (full list scan), choices, all awaited in a row (`price/page.tsx:25-42`). Several are conditional on role/product. |
| `/admin/products/[id]/check` | about 3 + 9 | Same as photos. |
| `/admin/prices` Review | about 3 + 8 (the three calls run in parallel, `prices/page.tsx:65`) | Loads and prices every non-archived product's sizes and pieces, takes the pricing advisory lock (`price-review.ts:204`), so it queues behind any in-flight price save. Parallel calls share a pool of 5. |
| `/admin/prices?tab=many` | about 3 + 8 | Same full load, rendered as one table of every piece-rate price. Unpaginated; heavy payload. |
| `/admin/categories` | about 3 + 3 | Small. |
| `/admin/categories/[id]` | about 3 + 3 + (3 + 3N) + 3 | `pendingFor` runs the whole pending-requests list just to pick one entry (`pending-for.ts:11-12`); `listCategories` loads all categories to find one (`[id]/page.tsx:24`). |
| `/admin/categories/new` | about 3 + 3 | Probably loads templates. Minor. |
| `/admin/categories/templates` | about 3 + 3 | Small. |
| `/admin/categories/templates/[id]` | about 3 + 3 + (3 + 3N) | Same pattern as category detail. |
| `/admin/categories/templates/new` | about 3 + 3 | Minor. |
| `/admin/lists` | about 3 + 6 + 3 | Lists, then low-stock limit, in sequence (`lists/page.tsx:16-17`). |
| `/admin/settings` | about 3 + 2 | Two reads in parallel, not in a transaction (`settings/page.tsx:16`). Fine. |
| `/admin/staff` | about 3 + 2 | Small, a few staff. Fine. |
| `/admin/history` | about 3 + 5 | Paged (`PAGE_SIZE`, `history.ts:194`), good. But it also loads every user for the filter (`history.ts:214`) and runs a name look-up of up to 6 queries after the main one. Index on `created_at, id` exists (`schema.ts:311`); filters on `action` and `user_id` have no index (fine until the log is large). |
| `/admin/help` | about 3 | Static text behind an auth check. Cheapest page; 331 lines of markup. |
| `/admin/playground` | about 3 + 3 | Real category list for the practice screens, then a 449-line client component plus about 10 more practice components (client JS, below). |
| `/admin/guide`, `approvals` | actions only | No page; actions are covered in section 5. |
| `/admin/sign-in` | 0 to 3 | `leaveSignIn` reads the session (`open-admin.ts:106`); no cookie means no query. Fine. |
| `/admin/code`, `/enrol`, `/change-password` | about 3 | `requireStep` (`open-admin.ts:98`). Fine. |
| `/admin/photo-files/...` (route, per image) | about 4 + a storage read | Full session check on every image (`photo-files.ts:44-46`), a photo look-up, then a read from R2 into memory. |

## 3. Top shared causes

1. **Session check costs 3 queries on every request.** better-auth `getSession` reads session and user from the database (`cookieCache` is switched off, `auth.ts:342`), then our own join query reads the same session, user and the 2FA row again (`guard.ts:96-130`). On a refused page the whole check runs twice (`open-admin.ts:54-60`). Photos and server actions pay it too.
2. **Every service call is its own transaction that re-checks the person.** `inTransaction` -> `db.transaction` (BEGIN, work, COMMIT) and `requireActor` does `select ... for share` on the user row (`pricing-shared.ts:82-90`, `125-142`). That is 3 more round trips and a row lock, per call, on top of the page-level check. Home does it five times, price page about six.
3. **Service calls are awaited in sequence, not together.** Examples: `app/admin/page.tsx:25-32`, `price/page.tsx:25-42`, `open-product.tsx:30-37`, `[id]/page.tsx:17-20`. Many are independent (choices vs product). Parallelising is safe only after cause 2 is fixed or the pool is raised, because the pool is 5 (`packages/db/src/index.ts:17`).
4. **Heavy "read everything" queries with no paging.** `listProducts` (every product, size, piece, offer, photo), `readPriced` (every priced size and piece), used by Home, Products, Prices, plus the `or(inArray...)` on offers with long id lists (`product-reads.ts:366-376`). Grows linearly with catalogue size; a phone downloads it all as HTML.
5. **N+1 in pending requests.** `listPendingRequests` loops over each request and runs 1 to 3 more queries per row (`change-requests.ts:118-160`, `priceListing`, `nameTaken`). Called from Home, price page, and, via `pendingFor`, from category and template detail pages, only to find one row.
6. **No loading state, no streaming.** There is no `loading.tsx` or `Suspense` anywhere under `app/admin` (checked). Each page builds `AdminShell` itself (`admin-shell.tsx`), so the menu is not part of a layout (`app/admin/layout.tsx` is a pass-through) and cannot paint early. Result: no visible reaction to a tap until the full server render finishes. This is the main reason it feels slow on a phone, independent of query count.
7. **Cold start plus cold database.** Cloud Run runs `--min-instances 0` with no startup CPU boost (`.github/workflows/deploy.yml:175`), behind a Cloudflare Worker. A first request after idle pays container start, Next boot, `better-auth` and `sharp` load, a new TLS connection to Neon, and Neon's compute wake-up on the free tier. Each layer is likely hundreds of ms to seconds; needs measuring. Docs disagree: runbook says 512 MiB (`docs/runbook.md:327`), deploy says 1Gi.
8. **Mutations redraw broadly.** Almost every action ends with `revalidatePath('/admin', 'layout')` (`products/actions.ts:41`, `prices/actions.ts:45`, `approvals/actions.ts:55,74`, and others). Pages here are dynamic anyway, so this mainly clears the browser's router cache for all admin routes and the action response then re-renders the current page, repeating that page's whole query chain (cause 1 to 5) after the save. So a save = auth (3) + `getProduct` (9) + update transaction + audit + full page re-render (the whole page cost again). Settings also revalidate the whole shop (`settings/actions.ts:31`).
9. **Photos.** Thumbnails are the smallest stored size (400 px WebP, good) with `loading="lazy"` (`thumbnail.tsx:9`), cached `private, max-age=3600` (`photo-files.ts:70`). But every image goes through our server: 3 session queries + 1 photo query + an R2 read buffered fully in memory, per image (`photo-files.ts:44-72`). A list of 30 products fires 30 such requests competing for a pool of 5 connections and a 1 CPU instance (concurrency 80). `keyPrefix` is unique so the look-up is indexed. Photos could be served without the database session check (signed, long-lived URL) or from a Cloudflare cache.
10. **Client JS.** No heavy third-party library (dependencies are small: `better-auth` client not used in admin components, no chart or editor library). The weight is in our own client components: 6,037 lines under `components/admin` flagged `use client`. Biggest: `playground.tsx` (449), `approval-list.tsx` (322), `details-form.tsx` (331), `bulk-table.tsx` (296, imports `@argiva/pricing` and `@argiva/domain` into the browser), `line-editor.tsx` (275), `photos-list.tsx` (258), `staff-card.tsx` (251), `admin-form.tsx` (214). Bundle size is `needs measuring` (run `next build` analysis); nothing here looks alarming by itself. Forms disable the submit button until hydrated (`admin-form.tsx:88`), so on a slow phone the first tap can do nothing: a perceived-speed problem.
11. **Indexes.** Hot read paths mostly use primary or unique keys: `sessions.token`, `catalog_photos.key_prefix` (unique), `catalog_pieces(product_id)`, `catalog_product_sizes` (unique starts with `product_id`), `change_requests(status)` and `(target_type, target_id)`, `audit_logs(created_at, id)`. Gaps, all minor at current size: no index for the products search (`ilike '%x%'`, `lower(name)` sort) and `state` filter; no index on `audit_logs.user_id` or `action`; `catalog_offers` unique constraints do cover the lookups. Not a priority; the cost is round trips, not scans.

## 4. Ranked fix list

Gain is for a phone on a slow network. Effort: S = under a day, M = 1 to 3 days, L = a week or more. Security rule from the plan stays: every check stays on the server.

| # | Fix | Expected gain | Effort |
|---|---|---|---|
| 1 | **Add a shared admin layout with the menu and a `loading.tsx` (skeleton) per page group.** Move `AdminShell` into `app/admin/layout.tsx` (the session check still runs on the server in each page or once in the layout and passed down). | Tap feels instant: menu and title paint at once, content streams in. Biggest perceived win; no data change. | M |
| 2 | **Cache the session check for the duration of one request** with React `cache()` around `getAdminAccess`, and drop the duplicate: use better-auth's result for session+user and fold the 2FA check into one query, or skip the second query. Also remove the double run on the refused path (`open-admin.ts:54-60`). | Saves 2 to 3 round trips on every page, action and photo. | S |
| 3 | **Use one transaction-free read path for pages.** Reads do not need BEGIN, COMMIT and `for share`; do the role check from the already-loaded viewer plus the one session query (the guard already re-reads role from the database). Keep `for share` only on writes. | Removes about 3 round trips per service call (about 15 on Home). | M |
| 4 | **Rebuild Home as a light summary.** Counts only (one SQL `count` per number: drafts, published, waiting for price, low stock, approvals waiting, out-of-date prices) run in parallel, plus 5 to 8 newest rows per card. Replace `countPriceReview` with a cheaper check or compute it lazily. | Home from about 40 round trips to about 5 to 8. Home is the landing page and the budget's main test. | M |
| 5 | **Run independent reads in parallel, and wrap slow bits in `Suspense`.** `Promise.all` for choices + product + offers on product pages, after fix 3 (so there is no pool pressure). Raise pool `max` from 5 only if measured. | Product pages from about 20 to 36 serial trips to about 6 to 10. | S to M |
| 6 | **Page the product list** (for example 20 per page, keyset like History) and push search/filter into SQL, including the `waiting_price` and `low_stock` filters that are now applied after loading. Add a trigram index for search (extension already installed, `0009_search_similarity.sql`). | Stable speed as the catalogue grows; much smaller HTML. | M |
| 7 | **Fix pending-requests N+1 and stop `pendingFor` loading the whole list.** Batch the per-request look-ups (one query per kind with `inArray`), and add a `listPendingFor(targetType, id)` query. | Saves 3N queries on Home, price page, category and template pages. Matters when approvals pile up. | M |
| 8 | **Load only what each product screen needs.** `photos` and `check` pages should not call full `getProduct`; split it into `getProductCore`, `getProductSizes`, `getProductPhotos`. Cache `loadChoices` (categories, lists) briefly per instance (they change rarely; invalidate on the actions that edit them). | Photos/check pages drop from 9 to about 3 queries; choices cost almost nothing. | M |
| 9 | **Make saves cheaper and faster to acknowledge.** After a save, return the new state and use `useTransition`/optimistic UI so the button reacts in 0.1 s; narrow `revalidatePath` to the affected route instead of `/admin` layout so the re-render and the router cache are not thrown away. | The "visible reaction in 0.1 s" budget on saves; avoids a full second page build after each save. | M |
| 10 | **Cold start.** Add `--cpu-boost` and consider `--min-instances 1` for staging/production if free tier allows (check Cloud Run free quota: one idle instance uses billable CPU only with always-on CPU, so measure first). Keep the Neon connection warm with a cheap ping from the Worker or scheduler. Reconcile 512 MiB vs 1Gi in the docs. | Cuts the worst first-load of the day (likely seconds). | S (but free-tier cost check) |
| 11 | **Photos:** cache the image route at the edge and skip the full session check for already-signed URLs, or serve thumbnails through short-lived signed R2 URLs. | Lists with many photos stop hammering the 5-connection pool; faster thumbnails. | M |
| 12 | **Client JS and hydration.** Check bundle sizes after the layout change; lazy-load the playground and bulk table (`next/dynamic`), keep `@argiva/pricing` out of pages that do not need it. Let forms accept the first tap before hydration (plain form POST fallback or no `disabled` until hydrated). | Smaller first load on slow phones; fewer dead taps. | M |
| 13 | **Indexes** for `audit_logs(user_id, created_at)` and `(action, created_at)`, and a trigram index on product name/code. | Small today; protects History and search later. | S |

Suggested order: 2, 3, 1, 4, 5 (together they should bring most pages to 5 to 10 trips and a visible first paint), then 6 to 9, then 10 to 13.

## 5. Server action round trips (summary)

- Each action: session check (3) + the action's own transaction (BEGIN, `requireActor`, work, audit insert, COMMIT) + for product edits a prior `getProduct` (9) (`products/actions.ts:60-70`). Then the page re-renders in the same response (cause 8). Roughly 25 to 60 round trips for one save of product details.
- Rate-limit check on sign-in steps is an extra query pair (`action-limits.ts:38-55`); acceptable there.
- `revalidatePath('/admin', 'layout')` appears in 10 action files; only staff uses a narrow path (`staff/actions.ts:33`).

## 6. To measure on staging

1. Round trip time Cloud Run to Neon pooled endpoint (a `select 1` timed 20 times, warm and after 10 minutes idle). This decides whether the 6 to 40 round trips cost 50 ms or 3 s. Everything above scales with it.
2. Cold vs warm full page load for Home, Products, a product page and the price page: time to first byte, to first paint, to usable; on a throttled phone profile (Slow 4G, 4x CPU slowdown) in Chrome DevTools or Lighthouse.
3. Cloud Run cold start: container start to first response, with and without `--cpu-boost`; Neon wake from suspend.
4. Per-request query count and time: turn on the postgres.js `debug` hook or log in `inTransaction` for one session, load each page, and compare with the table above.
5. Catalogue size at launch (products, pieces, photos): the unpaginated lists scale with it. Time Home and `/admin/products` at 50, 200 and 1,000 products with sample data.
6. HTML and JS transfer size per page (Network tab, gzip): especially Products, Prices "Change many", Home.
7. `next build` route output for First Load JS per admin route and the playground chunk.
8. Photo route: time per thumbnail (session check, R2 read) and behaviour with 30 at once on the 1 CPU instance; check that the Worker does not cache or strip `cache-control: private`.
9. Pool pressure: number of waiting queries when Prices Review (3 parallel calls) and an open Home run together; whether the advisory lock on Home and Prices makes a price save wait (and the reverse).
10. Hydration time on a mid-range Android phone for the product details form and bulk table (time until the submit button is enabled).
