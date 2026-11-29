# @argiva/web

The ARGIVA Silvers website (the shop and the staff admin), built with Next.js 16 and React 19. It reads settings through [`@argiva/config`](../../packages/config/README.md), data through [`@argiva/db`](../../packages/db/README.md), permissions and older shop rules through [`@argiva/domain`](../../packages/domain/README.md), admin prices through [`@argiva/pricing`](../../packages/pricing/README.md), and visuals from [`@argiva/ui`](../../packages/ui/README.md). The admin at `/admin` has sign-in, the authenticator step, approvals on home, silver categories, charge templates, pricing settings, staff, a pricing playground, a getting-started guide and a help page. Checkout and payments are later phases.

## What it serves

| Path | What it returns |
| --- | --- |
| `/` | Storefront home with active collections, brand story and promise sections |
| `/collections` | Active collections |
| `/collections/[slug]` | A collection with available filters and products |
| `/products/[slug]` | Published product details, variant selection and add-to-cart |
| `/search?q=…` | Search across published products and variants |
| `/cart` | Browser-persisted cart; says online checkout is not available yet |
| `/our-story`, `/faq`, `/contact` | Brand and customer information |
| `/policies/[slug]` | Database-backed policy content with a draft notice when its status is `draft` |
| `/admin` | Admin home, for signed-in staff. Menu at the side on a computer, along the bottom on a phone. The Owner sees changes waiting for approval, with old and new values, and approves or rejects them with an optional note; Managers see what is waiting (and are told to send again a request that can no longer be approved). Above it, the getting-started checklist for the person's role, which they can skip and show again. |
| `/admin/playground` | All three admin roles: practise pricing in the browser (see [The playground](#the-playground)). |
| `/admin/help` | All three admin roles: how prices are worked out, with examples computed by `@argiva/pricing`, who can do what, and a button to show the guide again. |
| `/admin/categories`, `/admin/categories/new`, `/admin/categories/[id]` | Silver categories. The Owner saves at once, a Manager's save is sent for approval, a Catalog Editor can only look. Categories are deactivated, never deleted. |
| `/admin/categories/templates`, `…/new`, `…/[id]` | Charge templates, with the same roles. A category copies a template's charges; it is not linked to it. |
| `/admin/settings` | Owner only: rounding, GST on or off, GST rate and GST number. |
| `/admin/sign-in`, `/admin/change-password`, `/admin/enrol`, `/admin/code` | Sign-in (Google button only when Google is configured), the temporary-password change, authenticator set-up (QR code drawn on this server, setup key, backup codes) and the code step. Anyone at the wrong step is sent to the right one. |
| `/admin/staff` | Owner only: add people, change roles, deactivate and reactivate, reset passwords and authenticators. |
| `/sitemap.xml` | Sitemap generated from active categories, published products and stored policy rows |
| `/robots.txt` | Production indexing rules; `/admin` is always disallowed, and so is everything in non-production environments |
| `/api/auth/*` | Sign-in endpoints (Better Auth) for the `/admin` area. The browser calls only the two sign-in addresses (email and Google). Public sign-up and self-service profile, email and password-reset endpoints are switched off. |
| `/api/health` | Liveness check. Always `200` with `{"status":"ok","version":"<APP_VERSION>"}`. |
| `/api/ready` | Readiness check. Runs `select 1` against Postgres. `200` with `{"status":"ok","db":"ok"}` if the database answers within 2 seconds, otherwise `503` with `{"status":"unavailable","db":"down"}`. |

Both API routes send `Cache-Control: no-store`. When the database check fails, the error details are logged on the server only (the error name, not the message), so passwords never reach the response.

The Docker image uses `/api/health` for its health check.

Policy routes only resolve for policy records present in the database. Their seed records are drafts; a draft banner is shown, and legal content must not be treated as owner-approved. No admin publishing interface exists yet. Create the tables and reference data as described in the [runbook](../../docs/runbook.md#storefront-schema-and-content-readiness).

Two rules keep the shop honest:

- A product with no confirmed price (no approved silver rate, or no fixed price) is listed as **Price unavailable**, can't be added to the cart and never matches a price filter.
- A business fact the owner hasn't confirmed shows as **Details coming soon.** (`src/lib/placeholders.ts`).

The cart drawer is a native modal dialog: Escape or the backdrop closes it, and focus returns to where it was.

## How it works

| File | Job |
| --- | --- |
| `src/app/layout.tsx` | The document shared by shop and admin: fonts and global CSS from `@argiva/ui`, the server-rendered theme and site metadata. |
| `src/app/(shop)/`, `src/components/layout/shop-chrome.tsx` | The shop's pages and what surrounds them: header, cart, footer and Organization JSON-LD. The folder name is not part of any address. |
| `src/app/admin/` | Admin pages and server actions (`actions.ts` here and in `staff/`, `categories/`, `categories/templates/`, `settings/`, `approvals/`). Never indexed. |
| `src/components/admin/pricing/` | The pricing screens' parts: the category, template and settings forms, the charge list editor (`line-editor.tsx`), the approval list and the old-and-new table. |
| `src/lib/rupees.ts` | Reads typed rupees, percentages and weights exactly into paise, basis points and hundredths of a gram, or refuses them with a message; the rules are listed in the file. Also writes them for display. Never rounds. |
| `src/lib/pricing-form.ts`, `pricing-answer.ts` | Form boxes to service input, with the message beside the wrong box; service refusals to what the form shows (including when to offer a reload). |
| `src/lib/pricing-labels.ts`, `pricing-limits.ts`, `change-view.ts`, `when.ts` | The words for stored values, the shared limits, a requested change set out for reading, and dates in Indian time. |
| `src/components/admin/playground/` | The playground: `practice-store.ts` (samples, practice publish, copy, device storage and its checks), `explain-change.ts` (the sentence saying why a price changed), and the screen parts. Nothing here imports server code or sends anything; a test enforces it. |
| `src/components/admin/guide/`, `src/server/admin/guide.ts`, `src/app/admin/guide/actions.ts` | The getting-started steps per role, the checklist, and skipping or showing it (`users.guide_dismissed_at`, own record only). |
| `src/components/admin/` | The admin screens' parts: the menu (`sections.ts`), `AdminShell`, the form pattern (`admin-form.tsx`, `use-admin-action.ts`) and each form. |
| `src/proxy.ts` | On `/admin` page loads, sends the existing sign-in cookie back with a fresh 30 minutes, so browsing keeps someone signed in. No database work; the guard still decides. |
| `src/server/admin/open-admin.ts` | How pages and actions use the guard: `openAdminPage`, `openAdminAction`, `requireStep`, `leaveSignIn`. |
| `src/server/admin/qr.ts` | Draws the authenticator QR code locally (`uqr`). |
| `src/server/auth/action-limits.ts` | Per-person limits per minute on code entry, authenticator set-up and password change, counted in `rate_limits`. |
| `src/app/theme-provider.tsx` | Re-exports `ThemeProvider` from `@argiva/ui` as a client component. |
| `src/app/(shop)/page.tsx` | The storefront home page. |
| `src/lib/catalog.ts` | Server-side queries for active categories and published products, including search and product details. |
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
| `src/server/admin/audit.ts` | The add-only audit log. `recordAudit(tx, { userId, action, entityType, entityId, details })` writes in the caller's transaction and refuses detail keys that look like passwords, codes, secrets, tokens or hashes. Sign-ins, code checks, password changes, staff changes and the owner command are recorded; an email nobody has is recorded as `unknown`. |
| `src/server/admin/staff.ts` | The Owner's staff tools, each taking `(viewer, input)`: `addStaff` and `resetPassword` return a one-time `temporaryPassword`; `setRole`, `setActive` (deactivation ends sessions at once) and `resetAuthenticator`; `listStaff` for the screen. Each re-checks in the database that the viewer is an active Owner. The last active Owner can never be deactivated or demoted, also when two Owners act at the same moment (one advisory lock serialises these changes). |
| `src/server/admin/pricing-shared.ts` | What the pricing services share. Every call checks the permission and re-checks in the database that the person is active, has no password change waiting and still has a role that allows it. All pricing changes run one after another (one advisory lock), check the item's version in the update itself and answer `{ ok: false, reason, message }` instead of throwing. Limits: names 80 characters, charge names 60, 20 charges, amounts up to 2,147,483,647 paise, percentages up to 1000%. |
| `src/server/admin/categories.ts`, `templates.ts` | `saveCategory` and `saveTemplate`: applied at once for an Owner (`status: 'applied'`), recorded as a request for a Manager (`status: 'requested'`), refused for a Catalog Editor. Names are unique ignoring capital letters and surrounding spaces. Nothing is deleted, only deactivated; every category rate is kept in the rate history. `listCategories` and `listTemplates` are open to all three admin roles. |
| `src/server/admin/change-requests.ts` | `listPendingRequests` (Owner and Manager) and `decideRequest` (Owner only, optional note). A newer request for the same item replaces the older one, as does a newer request for something new with the same name (ignoring capital letters and surrounding spaces). A Manager saving an item as it is now withdraws their own waiting request (audited); someone else's stays, and the answer says nothing changed and another request is still waiting. The list flags requests that are out of date or whose name is already taken. Approval is refused if the item has changed since the request, or its name has been taken; the request then stays pending to be rejected. |
| `src/server/admin/settings.ts` | `getPricingSettings` (defaults and version 0 until first saved; the caller checks permission) and `saveSettings` (Owner only): rounding, GST on or off, GST rate up to 40%, and a GST number, required to switch GST on. |
| `src/server/admin/owner-command.ts`, `scripts/owner.ts` | The owner command (below). Needs only `DATABASE_URL`. |
| `src/instrumentation.ts` + `src/instrumentation-node.ts` | Startup config check. When the Node.js server starts, it calls `getConfig()` and `requireAuthConfig()` (so `AUTH_SECRET` is required). If a setting is missing or invalid, it prints the list of problems and exits with code 1. The site never starts half-configured. |
| `src/security-headers.ts` | Security headers added to every response (see below). |
| `next.config.ts` | `output: 'standalone'` for the Docker image, compiles the `@argiva/ui` and `@argiva/config` source, hides the `X-Powered-By` header, and applies the security headers. |

### Security headers

Every page and API response gets these headers:

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |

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

The web unit tests cover the storefront routes and interactions, catalog and policy query behavior, SEO output, security headers, health/readiness responses and the admin screens and rules. They use fixtures/mocks and do not require a running database. The integration tests (`*.integration.test.ts`) cover sign-in, the code step, staff, pricing changes, approvals and the owner command against a real throwaway database.

The browser tests in `e2e/` run the production build against throwaway databases: every page and internal link, filters, search, the cart by keyboard, an empty shop and accessibility checks. The `admin-*.spec.ts` files cover the admin at phone and desktop width: sign-in with the code, the temporary password, idle sign-out, refusals (including requests sent straight to a server action by the wrong person), each role's menu, a request and its approval, the playground sending nothing, accessibility of every admin screen and the sitemap. Google sign-in is only tried up to Google's door and back with a refusal; who it lets in is covered by the integration tests.

| File in `e2e/` | Job |
| --- | --- |
| `databases.mjs`, `database-guard.ts` | The required server address, and the refusal to touch anything but a local `_e2e` database. |
| `server-log.spec.ts` | Starts its own built server (port 3203, database `argiva_logs_e2e`), breaks the database during a page, a sign-in request and a server action, and checks that no token or query value is in the server's output. |
| `prepare-database.ts` | Recreates the databases, adds test products and a test Owner, Manager and Catalog Editor. |
| `test-people.ts`, `test-settings.mjs` | Test accounts, authenticator codes and test-only settings. |
| `admin-fixtures.ts` | A separate client address and, where something changes, a separate person for each test, so the sign-in limits never make tests depend on timing. |

## Adding an admin screen

1. Page: start with `const page = await openAdminPage('<action>')`; if `!page.allowed` return `<Refused viewer={page.viewer} />`; otherwise render inside `<AdminShell viewer={page.viewer} current="<id>" title="…">`. Set `export const metadata = { title: '…' }`.
2. Menu: one entry in `src/components/admin/sections.ts`, with the same action.
3. Action (`'use server'`): start with `const gate = await openAdminAction('<action>')`; if `!gate.allowed` return `failed(gate.message)`; call the service with `gate.viewer`; `revalidatePath` after a change.
4. A page that must send nothing once loaded passes `quiet` to `AdminShell`.
5. Form: a client component that takes the action as a prop, runs it with `useAdminAction`, and renders `AdminForm` with `Field`, `SelectField` or `CheckboxField`. An error's `field` is the input's `name`.

## The playground

- Everything is worked out in the browser with `@argiva/pricing`. After the page has loaded it makes no request: no server action, no fetch, and its menu links are not fetched in advance (`AdminShell quiet`). The only server data is the category list that arrives with the page, behind the same check as the Categories screen.
- Practice is kept in the browser's `localStorage` (`argiva.practice.v1`), on that device only, and is not cleared by signing out. Stored data is checked completely; if it cannot be read, or storage is blocked or full, the samples are shown with a warning. It is read only after the page is running, so the server's HTML and the first browser render match.
- Practising sends nothing, so it does not count as activity for the 30-minute idle sign-out.
- Samples: a piece rate toe ring (₹500) and a kada (24.1 g, ₹100 per gram, ₹300 design, ₹20 per gram making). All made up.
- The practice publish list is `comparePrices`: ticked rows save the proposed price, unticked rows keep their saved price, a price typed over a calculated one starts unticked, new piece rate prices start ticked. "Save my own price" saves one calculator piece with its typed price. Each calculator piece remembers the category its saved price came from, so a moved piece is explained by naming the category that prices it now.

Guide ticks: "Create a silver category" when any category exists (Owner), or when the Manager has sent a category request; "Set rounding" when pricing settings have been saved; "Try the playground" when that person has changed something in the playground on that device.

## How it fits with other packages

| Depends on | Used for |
| --- | --- |
| `@argiva/config` | Every setting: version, environment, database URL, optional Instagram profile URL, default theme, sign-in secret, optional Google values and proxy ranges. |
| `@argiva/db` | Tables, migrations and the database connection. |
| `@argiva/domain` | Admin permissions (`can`, `changeMode`) and the shop's older business rules. |
| `@argiva/pricing` | Prices in the admin and the playground. |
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
- [ADR 0016: Pricing](../../docs/adr/0016-pricing-module-and-approval.md) and [ADR 0017: Admin sign-in](../../docs/adr/0017-admin-sign-in.md)
- [ADR 0003: Cloud hosting](../../docs/adr/0003-cloud-hosting.md)
- [ADR 0004: Tech stack](../../docs/adr/0004-tech-stack.md)
- [ADR 0011: Design direction and switchable themes](../../docs/adr/0011-design-direction-themes.md)
- [ADR 0012: Configuration-driven](../../docs/adr/0012-config-driven.md)
- [ADR 0014: Storefront architecture and draft policy rendering](../../docs/adr/0014-storefront-architecture.md)
- [ADR 0015: Migrations on deploy and browser tests](../../docs/adr/0015-migrations-and-browser-tests.md)
