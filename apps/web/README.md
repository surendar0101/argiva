# @argiva/web

The ARGIVA Silvers website (the shop and the staff admin), built with Next.js 16 and React 19. It reads settings through [`@argiva/config`](../../packages/config/README.md), data through [`@argiva/db`](../../packages/db/README.md), permissions and older shop rules through [`@argiva/domain`](../../packages/domain/README.md), admin prices through [`@argiva/pricing`](../../packages/pricing/README.md), and visuals from [`@argiva/ui`](../../packages/ui/README.md). The admin at `/admin` has sign-in, the authenticator step, approvals on Today, products (a searchable list, Quick add, one product page per product, preview, photos and publishing), size lists and tags, silver categories, charge templates, pricing settings, People (staff accounts), history, Practice, a getting-started guide and a help page. Checkout and payments are later phases.

## What it serves

| Path | What it returns |
| --- | --- |
| `/` | Home: opening with a picture per collection, newest pieces, worn picture, shop by price, gift finder, silver guide, packing-video promise, family story |
| `/collections` | Active collections |
| `/collections/[slug]` | A collection with filter and sort, 24 products at a time. The choices are in the address |
| `/shop` | All silver, with the same filters plus collection; also where the price shelves and gift finder lead |
| `/links` | One page for a social profile: newest pieces, collections, WhatsApp and Instagram |
| `/products/[slug]` | A published piece: swipe-and-zoom photos, price, choosing a size or piece, a buy bar, details (what's in it, size guide, care, returns), "goes well with" pieces from the same collection and a closing brand band. The address is the product code in lower case. A missing, draft or retired-collection piece answers 404 |
| `/search?q=…` | Search across published products, forgiving spelling slips; never indexed by search engines |
| `/search-suggestions?q=…` | JSON for the search panel: up to 6 products and 3 collections. GET only, not cached, 2 to 60 characters |
| `/photos/<product>/<photo>/<width>.webp` | One stored size of a photo, only while its product is published in an active category; anything else is the same 404. Sent `private, max-age=3600`: a browser may keep it for up to an hour, a shared cache may not |
| `/cart` | Browser-persisted cart; says online checkout is not available yet |
| `/our-story`, `/faq`, `/contact` | Brand and customer information |
| `/policies/[slug]` | Database-backed policy content with a draft notice when its status is `draft` |
| `/admin` | Today, for signed-in staff. Menu at the side on a computer, along the bottom on a phone. The Owner sees changes waiting for approval, with old and new values, and approves or rejects them with an optional note; prices a Manager sent together are one card, decided as a [batch](../../docs/adr/0027-price-batches.md); Managers see what is waiting (and are told to send again a request that can no longer be approved). Above it, the getting-started checklist for the person's role, which they can skip and show again. Below, the first five drafts, products waiting for a price (Owner and Manager only), products low on stock and published products (Owner and Manager), each linking to the part of the product where it is dealt with. |
| `/admin/playground` | Practice. All three admin roles: practise pricing, and products (`?tab=products`), in the browser (see [Practice](#practice)). |
| `/admin/help` | All three admin roles: how prices are worked out, with examples computed by `@argiva/pricing`, adding and changing a product, all-the-same or one-off pieces, typed or weight-based prices, restocking and low stock, who can do what, and a button to show the guide again. |
| `/admin/products` | The product list: search by name or code, chips, filters, sort, 50 at a time. The choices are in the address |
| `/admin/products/new` | Quick add, a sheet over the list: makes a draft with sizes, stock, price and photos; the Owner can also publish. `?code=` fills the code |
| `/admin/products/[id]` | One product on one page: Photos, Basics, Sizes and stock, Price, More details and the publishing bar. Words and ticks save by themselves; prices, stock, pieces and publishing have their own buttons. The Owner's price applies at once, a Manager's goes for approval. `?piece=<id>` opens a piece |
| `/admin/products/[id]/price` | Offers and charges (from More details, for those who may set prices) |
| `/admin/products/[id]/photos`, `/sizes`, `/check` | Old addresses: they redirect to the matching part of the product page |
| `/admin/preview/products/[id]`, `…/frame` | The preview: a band with tools, and the shop's product page in a frame. Staff only, never cached or indexed |
| `/admin/playground/preview/products/[id]`, `…/frame` | The same for a Practice product, read from the device |
| `/api/admin/products/field` | `POST`: saves one product field ([ADR 0026](../../docs/adr/0026-product-screens-and-preview.md)) |
| `/api/admin/products/preview` | `GET`: how a product stands, for the preview's band |
| `/admin/prices` | Owner and Manager: **Rate change** in three steps, **Change many** typed prices (`?tab=many`) and **Offers** (`?tab=offers`). See [the module](src/modules/prices/README.md) |
| `/admin/history` | The audit log in plain English. The Owner sees everything; a Manager sees prices, products and stock. |
| `/admin/lists` | Size lists, occasions, styles and the overall low-stock limit. Owner and Manager. |
| `/admin/categories`, `/admin/categories/new`, `/admin/categories/[id]` | Silver categories. The Owner saves at once, a Manager's save is sent for approval, a Catalog Editor can only look. Categories are deactivated, never deleted. |
| `/admin/categories/templates`, `…/new`, `…/[id]` | Charge templates, with the same roles. A category copies a template's charges; it is not linked to it. |
| `/admin/settings` | Owner only: rounding, GST on or off, GST rate and GST number; Ask on WhatsApp, Yes or No, and its number. |
| `/admin/sign-in`, `/admin/change-password`, `/admin/enrol`, `/admin/code` | Sign-in (Google button only when Google is configured), the temporary-password change, authenticator set-up (QR code drawn on this server, setup key, backup codes) and the code step. Anyone at the wrong step is sent to the right one. |
| `/admin/staff` | Owner only: add people, change roles, deactivate and reactivate, reset passwords and authenticators. |
| `/sitemap.xml` | Sitemap generated from active categories, published products and stored policy rows |
| `/robots.txt` | Production indexing rules; `/admin` is always disallowed, and so is everything in non-production environments |
| `/api/auth/*` | Sign-in endpoints (Better Auth) for the `/admin` area. The browser calls only the two sign-in addresses (email and Google). Public sign-up and self-service profile, email and password-reset endpoints are switched off, as are those that list or end sessions. |
| `/api/health` | Liveness check. Always `200` with `{"status":"ok","version":"<APP_VERSION>"}`. |
| `/api/ready` | Readiness check. Runs `select 1` against Postgres. `200` with `{"status":"ok","db":"ok"}` if the database answers within 2 seconds, otherwise `503` with `{"status":"unavailable","db":"down"}`. |

Both API routes send `Cache-Control: no-store`. When the database check fails, the error details are logged on the server only (the error name, not the message), so passwords never reach the response.

The Docker image uses `/api/health` for its health check.

Policy routes only resolve for policy records present in the database. Their seed records are drafts; a draft banner is shown, and legal content must not be treated as owner-approved. No admin publishing interface exists yet. Create the tables and reference data as described in the [runbook](../../docs/runbook.md#storefront-schema-and-content-readiness).

Two rules keep the shop honest:

- A product with no confirmed price (none saved in the admin) is listed as **Price unavailable**, can't be added to the cart and never matches a price filter.
- A business fact the owner hasn't confirmed shows as **Details coming soon.** (`src/lib/placeholders.ts`).

The cart drawer is a native modal dialog: Escape or the backdrop closes it, and focus returns to where it was.

## How it works

| File | Job |
| --- | --- |
| `src/app/layout.tsx` | The document shared by shop and admin: fonts and global CSS from `@argiva/ui`, the server-rendered theme and site metadata. |
| `src/app/(shop)/`, `src/components/layout/shop-chrome.tsx` | The shop's pages and what surrounds them: header, cart, footer and Organization JSON-LD. The folder name is not part of any address. |
| `src/app/admin/` | Admin pages and server actions (`actions.ts` here and in `staff/`, `categories/`, `categories/templates/`, `settings/`, `approvals/`, `products/`, `lists/`). Never indexed. |
| `src/modules/products/` | The product screens, for real and Practice: `list/`, `quick-add/`, `page/` (the one product page), `saves/` (saving fields, kept changes) and `preview/`. `desk.ts` is what a screen may ask for. |
| `src/app/api/admin/products/` | `field/` (one field saved) and `preview/` (the preview band's question). |
| `src/lib/kept-database.ts` | Unsaved changes on the device (IndexedDB) and who is signed in there, cleared at sign-out. |
| `src/server/admin/product-list.ts`, `product-fields.ts`, `product-history.ts`, `quick-add.ts`, `stock-table.ts`, `preview.ts`, `once.ts` | The list read, one-field saves, who changed what, Quick add, the size table's one Save, the preview's read and one-time tokens. |
| `src/components/admin/products/`, `src/lib/product-form.ts` | Product parts still shared with the screens above: list and offers forms, charges, piece forms, photo upload steps, and the reading of forms (money to paise, grams to hundredths). `lib/weights.ts` words a bad weight for the service, the form and its preview. |
| `src/components/admin/pricing/` | The pricing screens' parts: the category, template and settings forms, the charge list editor (`line-editor.tsx`), the approval list and the old-and-new table. |
| `src/lib/rupees.ts` | Reads typed rupees, percentages and weights exactly into paise, basis points and hundredths of a gram, or refuses them with a message; the rules are listed in the file. Also writes them for display. Never rounds. |
| `src/lib/pricing-form.ts`, `pricing-answer.ts` | Form boxes to service input, with the message beside the wrong box; service refusals to what the form shows (including when to offer a reload). |
| `src/lib/pricing-labels.ts`, `pricing-limits.ts`, `change-view.ts`, `when.ts` | The words for stored values, the shared limits, a requested change set out for reading, and dates in Indian time. |
| `src/components/admin/playground/` | Practice: `practice-store.ts` (samples, practice publish, copy, device storage and its checks), `clear-practice.ts` (removing practice at sign-out), `explain-change.ts` (the sentence saying why a price changed), and the screen parts. Nothing here imports server code or sends anything; a test enforces it. |
| `src/components/admin/guide/`, `src/server/admin/guide.ts`, `src/app/admin/guide/actions.ts` | The getting-started steps per role, the checklist, and skipping or showing it (`users.guide_dismissed_at`, own record only). |
| `src/components/admin/frame/` | What surrounds a signed-in screen: the menu (`modules.ts`, the side rail and bottom bar), `PageHeader`, loading skeletons, the "You" sheet and light or dark mode ([ADR 0025](../../docs/adr/0025-admin-frame-and-look.md)). |
| `src/app/admin/(signed-in)/` | The signed-in screens and their shared layout. The folder name is not part of any address. The sign-in steps sit outside it. |
| `src/components/admin/` | The admin screens' parts: the form pattern (`admin-form.tsx`, `use-admin-action.ts`) and each form. |
| `src/proxy.ts` | Runs first on every request except `/api/health` and `/api/ready` (its matcher is `/((?!api/health$|api/ready$).*)`). It applies the edge gate (below). Then, on `/admin` page loads, sends the existing sign-in cookie back with a fresh 30 minutes, so browsing keeps someone signed in, and sets the admin's content security policy. No database work; the guard still decides. `isAdminRequest` decides which requests get the admin behaviour: `/admin/**` except `/admin/photo-files/**` and prefetches. |
| `src/server/edge-gate.ts` | The edge gate: when `EDGE_SHARED_SECRET` is set, a request whose `x-argiva-edge` header does not match gets `403 Forbidden` (plain text, `cache-control: no-store`), compared by digest so length cannot leak. Only `/api/health` and `/api/ready` are open. No secret set (local, and wherever Cloudflare is not in front) means no gate. The photo route is gated too, so Next buffers its `PUT` bodies in the proxy up to its 10 MiB limit; that route exists only with the local storage driver, and `MAX_PHOTO_BYTES` is pinned to that limit by `next-config.test.ts`. See [ADR 0020](../../docs/adr/0020-cloudflare-worker-in-front-of-cloud-run.md). |
| `src/server/admin/read.ts` | `readFor`: a page's database read, with no transaction or locks. The person is checked at the same time and the data dropped if they are refused. Writes never use it. |
| `src/server/admin/open-admin.ts` | How pages and actions use the guard: `openAdminFrame` (the layout; guards nothing), `openAdminPage`, `openAdminAction`, `openAdminSessionAction` (photo uploads), `requireStep`, `leaveSignIn`. |
| `src/server/admin/qr.ts` | Draws the authenticator QR code locally (`uqr`). |
| `src/server/auth/action-limits.ts` | Per-person limits per minute on code entry, authenticator set-up and password change, counted in `rate_limits`. |
| `src/app/theme-provider.tsx` | Re-exports `ThemeProvider` from `@argiva/ui` as a client component. |
| `src/app/(shop)/page.tsx`, `src/components/home/` | The home page and its sections. |
| `src/shop-content.ts` | The home page's headline, lead collection, price shelves, suggested searches and pictures ([runbook](../../docs/runbook.md#17-home-page-words-and-pictures-search-and-known-limits)). `scripts/share-image.mjs` redraws the share image. |
| `src/lib/shop-view.ts`, `src/components/catalog/` | Filters, sorting and paging read from the address; the listing, filter sheet and "Show more". |
| `src/components/layout/shop-header.tsx`, `search-slot.tsx`, `src/components/shop/search-panel.tsx` | The header and the search panel, loaded when first needed. |
| `src/app/(shop)/products/[slug]/`, `src/components/product/` | The product page and its parts: `product-gallery.tsx` (photo strip, preload), `photo-zoom.tsx` (zoom dialog, loaded on first tap), `product-summary.tsx`, `variant-selector.tsx`, `product-detail-client.tsx` (the size choice and buy bar state), `sticky-mobile-cta.tsx` (the buy bar), `product-details.tsx`, `goes-well-with.tsx`, `brand-foot.tsx`. Wording is in `src/product-copy.ts` ([runbook](../../docs/runbook.md#18-the-product-page), [ADR 0024](../../docs/adr/0024-product-page.md)). |
| `src/components/shop/use-add-to-bag.ts` | The one add-to-bag path (tile, size sheet and buy bar), using the rules in `@argiva/domain` `shop.ts`. |
| `src/components/shop/product-tile.tsx`, `quick-add.tsx`, `size-sheet.tsx`, `toast.tsx` | Product tile with "+" to add, asking the size when there is more than one. |
| `src/lib/recent-searches.ts` | Recent searches, kept on the shopper's device only. |
| `src/lib/catalog.ts` | Server-side queries for active categories and published products (`catalog_*` tables), including search and product details. At most two waits for the database each; `getProductPage` reads a piece, its neighbours and all their parts in two waits (one for a missing piece). Prices and availability come from `@argiva/domain` `shop.ts`; screens only show them. |
| `src/server/photos/public-photo.ts`, `src/lib/shop-photos.ts` | Photos for shoppers, and their addresses. |
| `src/server/shop-settings.ts`, `src/components/shop/ask-on-whatsapp.tsx` | The WhatsApp switch and its link. |
| `src/components/layout/shop-look.tsx` | Dresses shop pages in `SHOP_LOOK_ID` ([looks](../../docs/looks.md)). |
| `src/server/sample-shop.ts`, `scripts/sample-shop.ts` | Sample products ([runbook](../../docs/runbook.md#sample-products)). |
| `src/lib/policies.ts` | Server-side queries for stored policy content and sitemap slugs. |
| `src/lib/seo.ts` | Metadata and JSON-LD builders with safe script serialization. |
| `src/components/cart/cart-context.tsx` | Validated client cart state synchronized to browser local storage through an external-store snapshot; not an order or payment system. |
| `src/app/api/health/route.ts`, `src/app/api/ready/route.ts` | The two endpoints above. |
| `src/server/health.ts` | The `liveness()` and `readiness()` response logic, kept separate so it can be unit-tested. |
| `src/instrumentation-node.ts` | Run once at server start: `redactServerLogs()` passes everything written with `console.error` and `console.warn` through `redactDatabaseError` (`@argiva/db/redact`), then the settings are checked. The sign-in library's logger (`server/auth/auth.ts`) does the same. Failed queries are logged without their values ([runbook](../../docs/runbook.md#database-errors-in-the-logs)); log errors with `console.error` or `console.warn` only. |
| `src/server/db.ts` | One shared Postgres connection pool (`postgres` package, at most 5 connections, 5 s connect timeout) and `pingDatabase()`. |
| `src/server/auth/auth.ts` | Sign-in settings (`authOptions`, `createAuth`, lazy `getAuth()`): invited people only, 12-character passwords, Google only for added people Google has verified, 30-minute idle sign-out, rate limits and a 15-minute lock after 10 wrong passwords, all counted in the database. |
| `src/server/auth/access.ts` | The invite rule `isSignInAllowed` and the sign-in limits. |
| `src/server/auth/guard.ts` | The single access guard. `requireAdmin(action)` is the only way admin pages and server actions get a `Viewer`; it throws `AdminAccessError(outcome)` otherwise. Checks, in order: session, active, password change, authenticator code (Owner and Manager always, Catalog Editor once set up), permission (`can` from `@argiva/domain`). Role and code state are read from the database on every request. |
| `src/server/auth/mfa.ts` | Authenticator set-up and the code step. `startEnrolment` checks the password (counted towards the password lock) and returns the QR address, the text key and ten backup codes; it can be restarted until the first code is confirmed, never after. `verifyCode` and `verifyBackupCode` mark the current session as code-verified. Wrong codes are counted in the database and lock the step for 15 minutes after 10. The library's own set-up and code endpoints are switched off. Every code check is audited. |
| `src/server/auth/password.ts` | `changeOwnPassword(sessionToken, currentPassword, newPassword)`: the only way to change one's own password (the library's `/change-password` is switched off). One transaction under the person's row lock: re-checks the session, counts a wrong current password towards the lock, needs 12 to 128 characters and a different password, clears the must-change flag, confirms the email, ends the person's other sessions and audits it. Works while the temporary password is in use; a later change needs the authenticator step where the guard needs it. |
| `src/server/admin/audit.ts` | The add-only audit log. `recordAudit(tx, { userId, action, entityType, entityId, details })` writes in the caller's transaction and refuses detail keys that look like passwords, codes, secrets, tokens or hashes. Sign-ins, code checks, password changes, staff changes, the owner command, pricing settings, lists, products, stock, prices and change requests are recorded ([which events](../../docs/runbook.md#the-audit-log)); an email nobody has is recorded as `unknown`. |
| `src/server/admin/staff.ts` | The Owner's staff tools, each taking `(viewer, input)`: `addStaff`, `resetPassword` and `resetAuthenticator` (which replaces the password too) return a one-time `temporaryPassword`; `setRole`, `setActive` (deactivation ends sessions at once); `listStaff` for the screen. Each re-checks in the database that the viewer is an active Owner. The last active Owner can never be deactivated or demoted, also when two Owners act at the same moment (one advisory lock serialises these changes). |
| `src/server/admin/pricing-shared.ts` | What the pricing services share. Every call checks the permission and re-checks in the database that the person is active, has no password change waiting and still has a role that allows it. All pricing changes run one after another (one advisory lock), check the item's version in the update itself and answer `{ ok: false, reason, message }` instead of throwing. Limits: names 80 characters, charge names 60, 20 charges, amounts up to 2,147,483,647 paise, percentages up to 1000%. |
| `src/server/admin/categories.ts`, `templates.ts` | `saveCategory` and `saveTemplate`: applied at once for an Owner (`status: 'applied'`), recorded as a request for a Manager (`status: 'requested'`), refused for a Catalog Editor. Names are unique ignoring capital letters and surrounding spaces. Nothing is deleted, only deactivated; every category rate is kept in the rate history. `listCategories` and `listTemplates` are open to all three admin roles. |
| `src/server/admin/change-requests.ts` | `listPendingRequests` (Owner and Manager) and `decideRequest` (Owner only, optional note). A newer request for the same item replaces the older one, as does a newer request for something new with the same name (ignoring capital letters and surrounding spaces). A Manager saving an item as it is now withdraws their own waiting request (audited); someone else's stays, and the answer says nothing changed and another request is still waiting. The list flags requests that are out of date or whose name is already taken. Approval is refused if the item has changed since the request, or its name has been taken; the request then stays pending to be rejected. Price requests are listed with the product, the size or piece and the old and new price; approving works the price out again and is refused if the price version, what it was worked out from (weight, rate, charges, rounding, GST, method) or the resulting amounts differ from the request. Restocking or selling does not stop approval. A request whose stored price cannot be read is listed as out of date. The list says how many waiting pieces a piece-rate size price would put on sale. |
| `src/server/admin/settings.ts` | `getPricingSettings` (defaults and version 0 until first saved; the caller checks permission) and `saveSettings` (Owner only): rounding, GST on or off, GST rate up to 40%, and a GST number, required to switch GST on. |
| `src/server/admin/lists.ts` | Size, occasion and style lists: `listLists` for all three admin roles; `saveSizeList` and `saveTag` for Owner and Manager. A size value in use is retired, never deleted; adding a retired label again brings it back. Size lists are versioned; occasions and styles are not, so the later save wins. Sizes up to 30 characters, 100 per list. |
| `src/server/admin/products.ts` | Product changes: `createProduct`, `updateProduct`, `copyProduct`, `archiveProduct`, `restoreProduct`, `suggestProductCode`. A Catalog Editor changes drafts only; Owner and Manager also change published products, archive and restore. Restoring gives a draft. Tracking, pricing method and size list cannot change while there are pieces, stock or a price (tracking and method also only on a draft). A copy has no prices, quantities or pieces, and is refused while the shop or silver category is deactivated. A silver category or product charge change that would take away a charge an open piece changes is refused (`orphanedPieces`, `lib/product-charges.ts`). |
| `src/server/admin/stock.ts` | Sizes and counts: `saveSizes` (a details change; a size with pieces or stock cannot be unticked), `setQuantity` (0 to 100000, by count only) and `saveLowStockLimit` (Owner and Manager). All stock changes are refused on an archived product. Only a calculator product counted by size takes a weight per size; changing it clears that size's price and any price waiting for it. Only the Owner may reweigh or remove a priced size (`price_protected`). The audit row records cleared and removed prices. |
| `src/components/admin/products/photos-flow.ts`, `src/app/admin/(signed-in)/products/photo-actions.ts` | Uploading a photo: check the file, ask for a link, `PUT` without cookies, finish; a failed `PUT` gives the upload up, and a busy finish is tried again with the same upload. The screens are `modules/products/page/photos.tsx` and `photo-picker.tsx`. `src/lib/photo-files.ts` holds the limits and the staff-only addresses. |
| `src/server/admin/publishing.ts` | `publishProduct`, `unpublishProduct` (Owner and Manager). Publishing needs everything `missingForPublishing` lists and active shop and silver categories. While published, a product cannot be saved without those details, and its last own photo cannot be removed (replacing is fine); archiving unpublishes it, and restoring gives a draft. The publishing bar and Quick add call them (`publish-actions.ts`), with a mark of the prices seen (`lib/price-mark.ts`); a mismatch publishes nothing. The shop shows published products. |
| `src/server/admin/pieces.ts` | Pieces: `addPieces` (typed weights, or a count for piece rate; up to 100), `movePiece` and `updatePiece`. A new piece-rate piece copies its size's price; others wait for one. Only Owner and Manager undo sold or withdrawn; a piece-rate piece put back without a price takes its size's, if any. Changing a calculator piece's weight or charges clears its price, so on a priced one only the Owner may (`price_protected`). Weights up to 100000 g. Piece codes are never reused. |
| `src/server/admin/prices.ts`, `price-target.ts` | Size and piece prices: `suggestPrice`, `suggestPrices` (all of one product's suggestions in one read) and `savePrice` (Owner applies, Manager's becomes a request, Catalog Editor refused). Only the typed price, the target and its `priceVersion` come in; the rate, charges (product changes, then piece changes), weight, rounding and GST are read from the database, from the product's silver category even if it has been deactivated. Piece rate needs a typed price; a missing weight gives no price. A waiting piece that is priced becomes available; a sold or withdrawn one stays so. A size price on a piece-rate product tracked by piece also prices that size's waiting pieces. Nothing can be priced on an archived product; archiving, or changing tracking or method, sets aside waiting price requests (and clears size weights). Later rate, charge, rounding or GST changes change no saved price. When a charge change names a charge that is gone, the refusal says which charges to save under Offers and charges. |
| `src/server/admin/price-review.ts`, `offers.ts`, `history.ts` | `listPriceReview`, `listPieceRatePrices` and `publishPrices` (up to 200, each in its own savepoint, so one refusal leaves the rest); `saveOffer` and `listOffers`; `listHistory` (what a role may see is decided in the query). |
| `src/server/admin/product-draft.ts` | What a product may be saved with. Codes are up to 30 of A–Z, 0–9 and hyphen, stored in capitals; text boxes up to 4000 characters; at most 20 charges after the product's changes; the shown breakdown keeps only charges the product has. |
| `src/server/admin/product-reads.ts` | `getProduct` (with the price requests waiting for its sizes and pieces) and `listProducts` (used by Today). |
| `src/server/admin/owner-command.ts`, `scripts/owner.ts` | The owner command (below). Needs only `DATABASE_URL`. |
| `src/instrumentation.ts` + `src/instrumentation-node.ts` | Startup config check. When the Node.js server starts, it calls `getConfig()` and `requireAuthConfig()` (so `AUTH_SECRET` is required). If a setting is missing or invalid, it prints the list of problems and exits with code 1. The site never starts half-configured. |
| `src/security-headers.ts` | Security headers added to every response (see below). |
| `next.config.ts` | `output: 'standalone'` for the Docker image, compiles the `@argiva/ui` and `@argiva/config` source, hides the `X-Powered-By` header, and applies the security headers. |

### Security headers

Every page and API response gets these headers:

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; connect-src 'self'` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |

The two preview frame addresses (`…/preview/products/[id]/frame`) may be framed by this site only (`frame-ancestors 'self'`, `SAMEORIGIN`), set by `src/proxy.ts`. Everything under `/admin/preview/` is `private, no-store` and `noindex, nofollow`.

## Run it locally

Run every command from the repo root. We run pnpm through npx; the [runbook](../../docs/runbook.md#how-we-run-pnpm) explains why.

1. Install dependencies (once, and again when `pnpm-lock.yaml` changes):

   ```sh
   npx --loglevel=error pnpm@12.16.1 install
   ```

2. Create your settings file. The dev server reads `apps/web/.env.local`, not a root `.env`. Git ignores it.

   ```sh
   cp .env.example apps/web/.env.local
   ```

3. Start the local database:

   ```sh
   docker compose up -d --wait db
   ```

4. [Create the tables and reference data](../../docs/runbook.md#storefront-schema-and-content-readiness).

5. To use the admin, [create a local Owner](../../docs/runbook.md#sign-in-to-the-admin-on-your-computer). `AUTH_SECRET` must be in your settings file (`.env.example` has a local-only value).

6. Start the dev server on <http://localhost:3000>:

   ```sh
   npx --loglevel=error pnpm@12.16.1 dev
   ```

To run the production-like Docker build instead, see the [runbook, section 1](../../docs/runbook.md#1-local-development).

## Commands

| What it does | Command |
| --- | --- |
| Dev server (port 3000) | `npx --loglevel=error pnpm@12.16.1 dev` |
| Build | `npx --loglevel=error pnpm@12.16.1 --filter @argiva/web build` |
| Unit tests (vitest, `src/` and `e2e/`) | `npx --loglevel=error pnpm@12.16.1 --filter @argiva/web test` |
| Integration tests (real throwaway Postgres; `E2E_POSTGRES_URL` is required, with the port; database `argiva_it_e2e`; includes running the owner command) | `npx --loglevel=error pnpm@12.16.1 test:integration` |
| Browser tests, after a build (`E2E_POSTGRES_URL` is required; ports 3200 to 3203; [how](../../docs/runbook.md#browser-tests)) | `npx --loglevel=error pnpm@12.16.1 e2e` |
| Type check (`next typegen` then `tsc`) | `npx --loglevel=error pnpm@12.16.1 --filter @argiva/web typecheck` |
| Lint (whole repo; this app has no own lint script) | `npx --loglevel=error pnpm@12.16.1 lint` |
| Owner command: first Owner, or reset an Owner's password or authenticator (`DATABASE_URL` only; prints the database host and name first, and a temporary password once) | `DATABASE_URL=… npx --loglevel=error pnpm@12.16.1 owner-account create\|reset-password\|reset-code --email <email> [--name <name>]` (from the repo root or apps/web; a leading `--` is accepted too). The script is not called `owner`: pnpm hands a bare `pnpm owner` to `npm owner`. Special characters in the database user name or password (such as `/ ? # @ : %` and spaces) must be percent-encoded in `DATABASE_URL` (for example `/` as `%2F`); otherwise the command refuses the address without printing or connecting to it. |

The web unit tests cover the storefront routes and interactions, catalog and policy query behavior, SEO output, security headers, health/readiness responses and the admin screens and rules. They use fixtures/mocks and do not require a running database. The integration tests (`*.integration.test.ts`) cover sign-in, the code step, staff, pricing changes, lists, products, stock, prices, approvals and the owner command against a real throwaway database.

The browser tests in `e2e/` run the production build against throwaway databases: every page and internal link, filters, search, the cart by keyboard, an empty shop and accessibility checks. The `admin-*.spec.ts` files cover the admin at phone and desktop width: sign-in with the code, the temporary password, idle sign-out, refusals (including requests sent straight to a server action by the wrong person), each role's menu, a request and its approval, the playground sending nothing, practice cleared at sign-out and when a session has ended, one product of each of the four kinds (piece rate or calculator, by piece or by count), a Manager's price approved by the Owner, a Catalog Editor restocking a live product, accessibility of every admin screen and the sitemap. Google sign-in is only tried up to Google's door and back with a refusal; who it lets in is covered by the integration tests.

| File in `e2e/` | Job |
| --- | --- |
| `databases.mjs`, `database-guard.ts` | The required server address, and the refusal to touch anything but a local `_e2e` database. |
| `server-log.spec.ts` | Starts its own built server (port 3203, database `argiva_logs_e2e`), breaks the database during a page, a sign-in request and a server action, and checks that no token or query value is in the server's output. |
| `prepare-database.ts` | Recreates the databases, adds test products and a test Owner, Manager and Catalog Editor. |
| `test-people.ts`, `test-settings.mjs` | Test accounts, authenticator codes and test-only settings. |
| `admin-fixtures.ts` | A separate client address and, where something changes, a separate person for each test, so the sign-in limits never make tests depend on timing. |

## Adding an admin screen

1. Folder: `src/app/admin/(signed-in)/<name>/`, inside the route group that gives it the menu. The group's layout guards nothing ([why](../../docs/adr/0025-admin-frame-and-look.md)).
2. Page: start with `const page = await openAdminPage('<action>')`; if `!page.allowed` return `<Refused viewer={page.viewer} />`. Then `<PageHeader title="…" />` (the page's only `h1`) and the content. Set `export const metadata = { title: '…' }`. Read through a service that uses `readFor`.
3. Loading file: `loading.tsx` beside the page, returning `<PageSkeleton kind="list" />` (or `form`, `cards`). It also covers the folders below that have none. Never put one at or above `app/admin`.
4. Menu: one entry in `src/components/admin/frame/modules.ts`, with the same action. Its label is the page's heading and title (`modules.test.ts` checks).
5. Browser check: one row in `SCREENS` in `e2e/admin-modes.spec.ts`, which checks the screen in light and dark, on phone and computer.
6. Action (`'use server'`): start with `const gate = await openAdminAction('<action>')`; if `!gate.allowed` return `failed(gate.message)`; call the service with `gate.viewer`; `revalidatePath` after a change.
7. Form: a client component that takes the action as a prop, runs it with `useAdminAction`, and renders `AdminForm` with `Field`, `SelectField` or `CheckboxField`. An error's `field` is the input's `name`.

## Practice

The screen is called Practice; its address, folders and identifiers still say playground.

- Everything is worked out in the browser with `@argiva/pricing`. After the page has loaded it makes no request: no server action, no fetch, and while it is open the menu's links are not fetched in advance (`components/admin/frame/rail.tsx`). The only server data is the category list that arrives with the page, behind the same check as the Categories screen.
- Practice is kept in the browser's `localStorage` (`argiva.practice.v1`), on that device only, until sign-out (below). Stored data is checked completely; if it cannot be read, or storage is blocked or full, the samples are shown with a warning. It is read only after the page is running, so the server's HTML and the first browser render match.
- Both kinds of practice are removed by `clearPractice` (`clear-practice.ts`): when the sign-out form is sent, and when the sign-in page loads (`clear-on-sign-in.tsx`), which covers a sign-out sent before the page was ready, a session that ended by itself and the next person on the device. Signed-in people are moved off the sign-in page, so they lose nothing there. The "tried" notes stay. Each clearing changes `argiva.practice.cleared`; Practice or "Try in Practice" opened earlier in another tab sees that (`use-cleared.ts`), stops, and asks for a reload, so it cannot keep anything again. The baseline it compares with is read once per page (module-level), so a screen left and opened again still knows, and every writer (the prices board, practice products, "Try in Practice") asks the same `check` before saving, so nothing is written back even before the storage event arrives. Any new route that ends a session must lead to the sign-in page.
- Practising sends nothing, so it does not count as activity for the 30-minute idle sign-out.
- Samples: a piece rate toe ring (₹500) and a kada (24.1 g, ₹100 per gram, ₹300 design, ₹20 per gram making). All made up.
- The practice publish list is `comparePrices`: ticked rows save the proposed price, unticked rows keep their saved price, a price typed over a calculated one starts unticked, new piece rate prices start ticked. "Save my own price" saves one calculator piece with its typed price. Each calculator piece remembers the category its saved price came from, so a moved piece is explained by naming the category that prices it now.

The Products tab (`components/admin/playground/products/`) runs the real list, Quick add, product page and preview (`src/modules/products`) on a practice desk, so no product screen is built twice. `practice-desk.ts` gives the screens what they ask for; `practice-list.ts`, `practice-page.ts`, `practice-quick-add.ts`, `practice-saves.ts`, `practice-photos.ts` and `practice-shop.ts` answer from the device by the same rules; `practice-nav.ts` keeps the place after `#/`; `practice-price.tsx` is the offers and charges page. It has a "Try as" switch (Owner, Manager, Catalog Editor), its own lists, silver rate, rounding, GST and approvals, and a Reset. Its data is kept under `argiva.practice.products.v1`, on that device only, until sign-out. "Try in Practice" on a real product's Offers and charges page copies that product there, including its real saved prices and charges (hidden ones too); nothing is sent and nothing real changes. Practice does not ask for or check a GST number.

Security headers: `src/security-headers.ts` holds the policy; the admin's `Content-Security-Policy` is set per response by `src/proxy.ts` (`connect-src 'self'` plus the R2 address when `STORAGE_DRIVER=r2`), other pages get it from `next.config.ts`. `images.localPatterns` keeps the image optimiser off the staff-only photo route.

Practice photos and publishing (`practice-photos.ts`, `photo-actions.ts`, `publish-actions.ts`, `photo-urls.ts`): the same steps as a real upload, but the file is handed over in the browser and held there, up to 5 for the product and for each piece, JPEG, PNG or WebP up to 10 MB. The pictures are shown with object URLs (`PhotoUrls`), are never uploaded and never stored: only each photo's place and description are kept, so after the page is left a stored photo reads "Photo not kept". The preview reads them from the practice tab that opened it. Publish and Unpublish follow the real rules. A real product copied in comes as a draft without photos. Stored practice products are checked completely and dropped with the usual message if not.

Guide ticks: "Create a silver category" when any category exists (Owner), or when the Manager has sent a category request; "Set rounding" when pricing settings have been saved; "Try Practice" when that person has changed something on the Prices tab on that device; "Try products in Practice" the same for the Products tab; "Add your first product" when the shop has any product.

## How it fits with other packages

| Depends on | Used for |
| --- | --- |
| `@argiva/config` | Every setting: version, environment, database URL, optional Instagram profile URL, default theme, sign-in secret, optional Google values and proxy ranges. |
| `@argiva/db` | Tables, migrations and the database connection. |
| `@argiva/domain` | Admin permissions (`can`, `changeMode`) and the shop's older business rules. |
| `@argiva/pricing` | Prices in the admin and Practice. |
| `@argiva/ui` | Components, `ThemeProvider`, fonts (`@argiva/ui/fonts`) and global CSS (`@argiva/ui/global.css`). |
| `@argiva/design-tokens` | Theme CSS and the theme registry, through `@argiva/ui` and `@argiva/config`. |

No other package depends on this app. The Dockerfile builds it with `turbo run build --filter=@argiva/web...`, which builds these packages first.

## Rules for contributors

- Write the test first, then the code.
- Don't read `process.env` here. Get settings from `getConfig()` in `@argiva/config`. ESLint blocks `process.env` everywhere except `@argiva/config` and `src/instrumentation.ts` ([ADR 0012](../../docs/adr/0012-config-driven.md)).
- No hard-coded business URLs, domains, emails, phone numbers or prices in `src/`. The URL check allows standard HTTPS Schema.org vocabulary identifiers used by JSON-LD.
- No hex colours in `src/`. Use the `--argiva-*` CSS variables. `lint:no-hex` checks this.
- This is a newer Next.js than most guides describe. Read [AGENTS.md](AGENTS.md) before changing Next.js code.

## Related docs

- [Runbook](../../docs/runbook.md): local setup, [configuration reference](../../docs/runbook.md#2-configuration-reference), deploys, rollback, [troubleshooting](../../docs/runbook.md#8-troubleshooting)
- [Setup guide](../../docs/setup.md): one-time accounts and cloud setup, the sign-in secret, Google sign-in and the first Owner
- [Admin accounts and sign-in](../../docs/runbook.md#10-admin-accounts-and-sign-in): lockouts, resets, secret changes
- [Products, stock and prices in daily use](../../docs/runbook.md#11-products-stock-and-prices) and [ADR 0018](../../docs/adr/0018-product-and-stock-model.md)
- [ADR 0016: Pricing](../../docs/adr/0016-pricing-module-and-approval.md) and [ADR 0017: Admin sign-in](../../docs/adr/0017-admin-sign-in.md)
- [ADR 0003: Cloud hosting](../../docs/adr/0003-cloud-hosting.md)
- [ADR 0004: Tech stack](../../docs/adr/0004-tech-stack.md)
- [ADR 0011: Design direction and switchable themes](../../docs/adr/0011-design-direction-themes.md)
- [ADR 0012: Configuration-driven](../../docs/adr/0012-config-driven.md)
- [ADR 0014: Storefront architecture and draft policy rendering](../../docs/adr/0014-storefront-architecture.md)
- [ADR 0015: Migrations on deploy and browser tests](../../docs/adr/0015-migrations-and-browser-tests.md)
