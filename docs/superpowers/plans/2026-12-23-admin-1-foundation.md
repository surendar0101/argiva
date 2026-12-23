# Admin Redesign Part 1, Foundation: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every signed-in admin screen sits in the new frame, in light or dark, reacts to a tap at once, reads the database less, and stops sending waiting prices to Catalog Editors.

**Architecture:** A route group gives signed-in screens one shared layout with the menu; each page keeps its own server check. Admin tokens are scoped to the admin wrapper and also set the `--argiva-*` colours there, so the old screens take the new look without being rewritten. The session is read once per page render, and page reads run without locks and side by side.

**Tech Stack:** Next.js 16, React 19, Drizzle, CSS modules, Vitest, Playwright. New packages: `@fontsource-variable/schibsted-grotesk`, `@fontsource-variable/martian-mono` (fonts only; the look spec asks for them).

**Spec:** [2026-12-23-admin-redesign-design.md](../specs/2026-12-23-admin-redesign-design.md), sections 2, 3 and 4 (Part 1). Values: [look-spec.md](../../../sdd/redesign/admin/mocks/round-1-2/look-spec.md) sections 1, 2, 4.8, 4.13, 4.14, 5. Menus: [design-brief.md](../../../sdd/redesign/admin/mocks/round-1-2/design-brief.md) 1.2. Working reference: `sdd/redesign/admin/mocks/round-1-2/src/` (`theme-hallmark.css`, `base.css`, `app.js`).

## Global Constraints

- **Never `git commit` or `git push`.** The owner commits. Work stays uncommitted on branch `admin-1-foundation`.
- Commands: `npx --loglevel=error pnpm@12.16.1` (written `pnpm`). Database tests: `E2E_POSTGRES_URL=postgres://argiva:argiva_ci_only@127.0.0.1:55441`, never port 5432.
- Read the guide in `node_modules/next/dist/docs/` before using a Next feature (`apps/web/AGENTS.md`).
- Subagents: `sonnet` builds and reviews; `opus` reviews Tasks 2 and 3 and does the one final review. About 60 steps per task.
- Every page keeps `openAdminPage(action)` and every action `openAdminAction(action)`. The layout never replaces them.
- Pricing, stock, publishing and sign-in rules don't change. No migration. Free tier only.
- The shop looks exactly as before. Admin tokens never apply outside the admin wrapper.
- Hex colours only in `packages/design-tokens`. No inline copies of the look in components.
- WCAG 2.2 AA in both modes, targets at least 44 px, 390 px and 1280 px wide, reduced motion respected.
- Short, plain English on screen.
- Every task ends with `pnpm lint`, `pnpm typecheck` and its tests passing, and `sdd/state.json` and `sdd/redesign.md` updated.

## Review Focus

1. **A role changed or a person switched off while the frame stays on screen:** the old menu may still show, but every page and action refuses at once. (Tasks 3, 9)
2. **A signed-out person opening a deep link:** a real redirect to sign-in, never a flash of the frame or a skeleton. (Task 9)
3. **An Editor's page source:** no waiting amount, requester or date, including through "Try in Practice". (Task 2)
4. **Going from the admin to the shop in the same tab in dark mode:** the shop keeps its own colours. (Task 6)
5. **Browser storage blocked or holding a wrong value:** the mode falls back to the device setting, with no error. (Task 6)

## Rulings

| Choice | Why | If wrong |
|---|---|---|
| Reads check the person in the database **alongside** the data, and drop the data if refused | Keeps today's second check without a wait of its own | Check first, one trip more |
| The mode is set on the admin wrapper, not on `<html>` | The shop shares `<html>`; look spec 5.1 was written for the mock | None |
| Inside the wrapper, admin tokens also set `--argiva-color-*`, the `--argiva-component-*` tokens, the font families and the control radius | Old screens and shared buttons follow both modes until replaced. Component tokens are worked out on `:root`, so colours alone would not reach them | Restyle screen by screen |
| "+ Add" opens `/admin/products/new` for now | Quick add arrives in Part 2 | None |
| Not in the frame yet: search, badges, "?", Approvals entry | Their screens or cheap counts come in Parts 2 and 4. No dead buttons | Add earlier |
| Menu names change now: Today, Practice, People. Addresses stay | Approved names; saved links keep working | None |
| With scripts off, only the menu can be reached; the page itself stays on the skeleton | Loading screens stream the page in, and that needs a script. Staff need scripts to save anything already | Remove the loading file of the page that needs it |
| Timings come from Cloud Run's own request log, full page loads only | No code, no cost, real visits. The slowest visits show the cold start. Round 8 also asked for the time of one database trip; that is left out, because the page times already include it | Add a timing header |

---

### Task 1: Page timings, before anything changes

**Files:** Create `scripts/admin-timings.mjs`, `scripts/admin-timings.test.mjs`. Modify `docs/runbook.md`.

**Interfaces, produced:** `summarise(entries): { path: string; count: number; median: number; p95: number; slowest: number }[]`, from the JSON of `gcloud logging read` (field `httpRequest.latency`, for example `"0.412s"`). Ids in addresses become `[id]`.

- [ ] **Step 1: Write failing tests:** groups by admin page; leaves out photos, other addresses, anything that is not a GET, and every address with `_rsc` in it (moves inside the app and skeletons fetched in advance would pull the "after" times down); handles an entry with no latency and an empty list.
- [ ] **Step 2:** Run `node --test scripts/admin-timings.test.mjs`. Expected: fail. Implement. The script only reads piped JSON and prints a table; it holds no project name and no address. Run again. Expected: pass.
- [ ] **Step 3:** Put the full command in the runbook, with "once before Part 1 is deployed, once after a day of use", and a table for the two results.
- [ ] **Step 4:** The "before" figures need the owner's Google account: ask the owner to run the command, or to agree that the agent runs it read-only. The other tasks do not wait for this; the deploy of Part 1 does.

### Task 2: Editors no longer receive waiting prices and offers

**Files:** Modify `apps/web/src/server/admin/product-reads.ts`, `offers.ts`, `apps/web/src/components/admin/products/price-step.tsx`. Test `editor-prices.integration.test.ts`, `offers.integration.test.ts`, the `PriceStep` tests.

**Interfaces, produced:** `getProduct` and `listOffers` keep their signatures. For an actor whose **database** role lacks `products.price`, `pendingPriceRequests` is `[]` and `waiting` is `{}`, and the query for them is not run.

- [ ] **Step 1: Write failing integration tests.** With a Manager's waiting price on a size and a piece, and a waiting offer:

```ts
it('does not give an editor the waiting prices of a product', async () => {
  expect(ok(await getProduct(f.editor, product.id)).product.pendingPriceRequests).toEqual([]);
  expect(ok(await getProduct(f.manager, product.id)).product.pendingPriceRequests).toHaveLength(2);
  expect(ok(await getProduct(f.owner, product.id)).product.pendingPriceRequests).toHaveLength(2);
});
it('does not give an editor the waiting offers', async () => {
  expect(ok(await listOffers(f.editor, product.id)).waiting).toEqual({});
  expect(Object.keys(ok(await listOffers(f.manager, product.id)).waiting)).toEqual([product.id]);
});
it('goes by the role in the database, not the one passed in', async () => {
  const pretender = { ...f.editor, role: 'owner' as const };
  expect(ok(await getProduct(pretender, product.id)).product.pendingPriceRequests).toEqual([]);
});
```

- [ ] **Step 2:** Run `pnpm test:integration -- editor-prices offers`. Expected: the editor cases fail.
- [ ] **Step 3:** Implement with `can(actor.role, 'products.price')`, using the row `requireActor` returns.
- [ ] **Step 4: Second guard in the screen.** `PriceStep` shows waiting prices and offers only to roles with `products.price`, whatever it is given. Test it with waiting data passed in: an Editor's page contains neither the amount nor the requester's name; a Manager's contains both; published offers still show to an Editor.
- [ ] **Step 5:** Run the integration tests and `pnpm --filter @argiva/web test`. Expected: pass.

### Task 3: Read the session once per page

**Files:** Modify `apps/web/src/server/auth/guard.ts`, `apps/web/src/server/admin/open-admin.ts`. Test `guard.test.ts`, `auth.integration.test.ts`.

**Interfaces, produced:**

```ts
/** The session, person and token as read for this request; no decision yet. */
export interface AccessRead { state: Omit<AccessState, 'now'>; person: { name: string; email: string } | null; sessionToken: string | null; responseHeaders: Headers }
export function readAccess(deps: GuardDeps, requestHeaders: Headers): Promise<AccessRead>;
export function decideAccess(read: AccessRead, action: AdminAction): Omit<AdminAccess, 'responseHeaders'>;
/** For the frame: redirects anyone at an earlier step; null for a person whose role has no admin access. */
export function openAdminFrame(): Promise<Viewer | null>; // open-admin.ts
```

`checkAdminAccess`, `getAdminAccess`, `requireAdmin` and `requireAdminSession` keep their signatures.

- [ ] **Step 1: Write failing tests:**
  - `decideAccess` gives different answers for two actions from one read (Editor: `products.view` is `allow`, `staff.manage` is `forbidden`);
  - inside one render, `openAdminFrame()` then `openAdminPage('staff.manage')` for an Editor calls `getSession` once and still refuses (Vitest runs React's plain build, where `cache` does nothing, so this test mocks `cache` with one that remembers; the real build is checked in Task 9);
  - two separate requests call it twice, and a person switched off between them gets `sign_in` on the second.
- [ ] **Step 2:** Run `pnpm --filter @argiva/web test -- guard`. Expected: fail.
- [ ] **Step 3:** Implement. Wrap only the read in React `cache()`, never a decision. The cached function takes **no arguments** and calls `getAuth()`, `getDb()` and `headers()` inside: `cache` compares arguments by identity, and `getAdminAccess` builds a new object each time. React's `cache` lasts for one server render and does nothing in actions and route handlers, so those keep reading fresh; say so in a comment. Check time (`now`) at the decision, not at the read.
- [ ] **Step 4:** Run unit and integration tests for `server/auth` and `server/admin`. Expected: pass, with no existing assertion loosened.

### Task 4: Light reads, side by side

**Files:** Create `apps/web/src/server/admin/read.ts`, `read.integration.test.ts`, `apps/web/test/count-trips.ts`. Modify `product-reads.ts` (`getProduct`, `listShopCategories`), `offers.ts` (`listOffers`), `categories.ts` (`listCategories`), `lists.ts` (`listLists`), `guide.ts` (`readGuide`), `components/admin/products/open-product.tsx`, `app/admin/page.tsx`, `app/admin/products/[id]/page.tsx`, `[id]/price/page.tsx`, `app/admin/products/new/page.tsx`.

**Interfaces, produced:**

```ts
/** A read for a page: no transaction, no locks. The person is checked in the database at the same time; if refused, the data is dropped. */
export async function readFor<T>(
  deps: PricingDeps, viewer: Viewer, action: AdminAction,
  work: (db: PricingDeps['db'], role: Promise<AdminRole>) => Promise<T>,
): Promise<T | PricingRefusal>;
// test/count-trips.ts: the longest chain of queries that waited for one another
export function countTrips(run: (deps: PricingDeps) => Promise<unknown>): Promise<number>;
```

`work` awaits `role` where the data depends on it (Task 2), before running that query. `findRow`, `detailsOf` and `pendingPrices` take a transaction today; widen them to a small select-only type that both a transaction and `deps.db` satisfy. A refused role wins over `not_found`. A refused person rejects `role`; `readFor` handles both promises so none is left unhandled.

- [ ] **Step 1: Write failing tests for `readFor`:** a switched-off person, a person with a password change waiting and a demoted person each get `forbidden` and no data; a `Refused` thrown in `work` becomes its refusal; a database error becomes `unavailable` and logs only a code, as `inTransaction` does; no `begin` and no `for share` is sent.
- [ ] **Step 2: Write failing trip tests:** `getProduct` at most 3, `listOffers` at most 3, `loadChoices` at most 2.
- [ ] **Step 3:** Run them. Expected: fail.
- [ ] **Step 4:** Implement, moving only the reads listed. Reads that take the pricing lock (`listPendingRequests`, `countPriceReview`) stay as they are; Part 4 replaces them.
- [ ] **Step 5:** Run independent page reads with `Promise.all`: guide, requests, products and out-of-date count on Home; product, offers, silver type, suggestions and choices on the price page. A failed read still shows its own message and leaves the rest of the page.
- [ ] **Step 6:** Run all integration tests and the page tests. Expected: pass.

### Task 5: Admin tokens and fonts

**Files:** Create `packages/design-tokens/admin/hallmark.css`, `scripts/admin-tokens.test.mjs` (root `pnpm test` runs only that folder). Modify `packages/design-tokens/scripts/build.mjs`, its `package.json` (export `./admin.css`), `scripts/check-css-vars.mjs` (also check `--admin-*`), `apps/web/package.json`.

**Interfaces, produced:** `@argiva/design-tokens/admin.css`. The look spec's tokens with the prefix `--admin-` (`--admin-bg`, `--admin-ink`, `--admin-mark` and so on), in `[data-admin-mode='light']` and `[data-admin-mode='dark']`. Values are copied from look spec 1.1.

- [ ] **Step 1: Write failing tests:**
  - both modes define the same names;
  - every `--argiva-color-*` of the Chandni theme is set in both modes;
  - every `--argiva-component-*` token is declared again inside `[data-admin-mode]`;
  - `--argiva-radius-control` is 2px there;
  - no selector can match outside `[data-admin-mode]`;
  - every text and background pair of look spec 1.3 is at least 4.5:1, and 3:1 for borders and focus.
- [ ] **Step 2:** Run `node --test scripts/admin-tokens.test.mjs`. Expected: fail.
- [ ] **Step 3:** Implement. The build writes the component tokens for the wrapper from the same source as the shop's. The wrapper rule itself sets `color`, `background`, `font-family`, `color-scheme` and `min-height: 100dvh`, because `body` has already worked out the shop's values.
- [ ] **Step 4:** Add the two font packages: latin and latin-ext files, and Martian Mono with its width axis (`wdth.css`, as `packages/ui/src/styles/fonts.ts` does for Anybody; check that the package ships it, and otherwise use normal width for codes and say so). Add the `Rupee Fallback` face from look spec 2.1. The admin layout loads them in Task 6.
- [ ] **Step 5:** Run `pnpm tokens:build`, `pnpm lint` and the test. Expected: pass, and the built shop CSS is unchanged.

### Task 6: Light, Dark and System

**Files:** Create in `apps/web/src/components/admin/frame/`: `mode.ts`, `mode-script.tsx`, `mode-control.tsx`, `admin-look.tsx`, `mode.test.tsx`; `apps/web/e2e/admin-look.spec.ts`. Modify `apps/web/src/app/admin/layout.tsx`.

**Interfaces, produced:**

```ts
export type ModeChoice = 'light' | 'dark' | 'system';
export const MODE_KEY = 'argiva.admin.mode';
export function readModeChoice(storage: Pick<Storage, 'getItem'> | null): ModeChoice; // anything unknown or thrown: 'system'
export function resolveMode(choice: ModeChoice, deviceIsDark: boolean): 'light' | 'dark';
export function AdminLook(props: { children: ReactNode }): ReactNode; // the wrapper: <div data-admin-mode>
export function ModeControl(): ReactNode; // radios Light, Dark, System; legend "Screen"
```

- [ ] **Step 1: Write failing unit tests:** the two functions above, including storage that throws and the value `"purple"`; choosing Dark sets the wrapper and storage; with System, a device change is followed at once; choosing Light then ignores it.
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3:** Implement. `mode-script.tsx` is a small inline script, the first child of the wrapper, that sets `data-admin-mode` on its parent before anything is painted; the wrapper has `suppressHydrationWarning`; the client part sets it again after moves inside the app, where inline scripts do not run. Switching adds `data-admin-switching` for one frame, which turns transitions off. The admin layout wraps everything in `AdminLook`, so the sign-in steps have the look too.
- [ ] **Step 4: Browser test:** a dark device gives a dark first paint; a real `Button` and an input have the admin's dark colours, not the shop's; the choice survives a reload and signing out; after a dark admin, the shop home in the same tab has the same colours as in a fresh visit.
- [ ] **Step 5:** Run lint, the unit tests and this browser test. Expected: pass.

### Task 7: Module list, icons, page header and skeleton

**Files:** Create in `apps/web/src/components/admin/frame/`: `modules.ts`, `icons.tsx`, `page-header.tsx`, `page-skeleton.tsx`, `frame.module.css`, with tests beside them.

**Interfaces, produced:**

```ts
export interface AdminModule { id: string; label: string; icon: IconName; href: string; action: AdminAction; group: 'main' | 'setup' | 'records' | 'foot'; bottomBar?: true }
export const ADMIN_MODULES: readonly AdminModule[];
export function menuFor(role: string): { bottom: AdminModule[]; more: { group: string; items: AdminModule[] }[]; canAdd: boolean };
export function currentModule(pathname: string): string | null; // longest matching address
export function Icon(props: { name: IconName; filled?: boolean }): ReactNode;
export function PageHeader(props: { title: string; action?: ReactNode }): ReactNode; // the page's only h1
export function PageSkeleton(props: { kind: 'list' | 'form' | 'cards' }): ReactNode;
```

| Module | Label | Address | Permission | Group |
|---|---|---|---|---|
| today | Today | `/admin` | `pricing.view` | main, bottom bar |
| products | Products | `/admin/products` | `products.view` | main, bottom bar |
| prices | Prices | `/admin/prices` | `products.price` | main, bottom bar |
| categories | Categories | `/admin/categories` | `pricing.view` | setup |
| lists | Size lists and tags | `/admin/lists` | `lists.manage` | setup |
| settings | Settings | `/admin/settings` | `settings.edit` | setup |
| people | People | `/admin/staff` | `staff.manage` | records |
| history | History | `/admin/history` | `audit.view` | records |
| practice | Practice | `/admin/playground` | `pricing.view` | foot |
| help | Help | `/admin/help` | `pricing.view` | foot |

- [ ] **Step 1: Write failing tests:**
  - bottom bar modules: Owner and Manager get Today, Products, Prices; an Editor gets Today, Products; all three may add;
  - an Editor's full list is exactly Today, Products, Categories, Practice, Help;
  - `currentModule('/admin/products/abc/price')` is `products`, `/admin` is `today`, `/admin/nothing` is `null`;
  - every address in the list has a page that asks for the same permission;
  - the skeleton says "Loading" to a screen reader once and has no movement under reduced motion.
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3:** Implement to look spec 4.8. Icons come from the mock's `app.js` (Google Material Symbols Sharp, weight 300, Apache 2.0; look spec section 3), with the filled form for the current entry; note the licence in `icons.tsx`.
- [ ] **Step 4:** Run the tests. Expected: pass.

### Task 8: Bottom bar, side menu and sheets

**Files:** Create in `apps/web/src/components/admin/frame/`: `admin-frame.tsx`, `bottom-bar.tsx`, `rail.tsx`, `more-sheet.tsx`, `you.tsx`, with tests beside them. Modify `frame.module.css`.

**Interfaces:** Consumes `menuFor`, `currentModule`, `Icon` (Task 7), `ModeControl` (Task 6). Produces `AdminFrame(props: { viewer: Viewer | null; children: ReactNode }): ReactNode`, with the only `<main>`.

- [ ] **Step 1: Write failing tests:**
  - the phone bar shows Today, Products, Add, Prices, More for an Owner and a Manager, and Today, Products, Add, More for an Editor;
  - the current entry has `aria-current="page"`; with one of More's items current, More's name says so;
  - More opens as a sheet, closes with Escape and gives the focus back, and works before scripts run (as `more-menu.tsx` does today);
  - You shows name, role, the Screen choice and Sign out;
  - in Practice, menu links do not fetch pages in advance (today's `quiet`);
  - with no viewer there is no menu, only Sign out.
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3:** Implement to look spec 4.13 and 4.14. Phone below 48rem: top bar, bottom bar, sheets. Computer: rail 232 px, 72 px between 1024 and 1279 px with labels under the icons, and "+ Add product" at the top right.
- [ ] **Step 4:** Run the tests. Expected: pass.

### Task 9: Put every signed-in screen in the frame

**Files:** Create in `apps/web/src/app/admin/(signed-in)/`: `layout.tsx`, `loading.tsx` (Today), `error.tsx`, `not-found.tsx`, a `loading.tsx` for each section, and also `products/[id]/loading.tsx` and `categories/templates/loading.tsx`; `apps/web/e2e/admin-frame.spec.ts`. Move there: `page.tsx`, `products`, `prices`, `lists`, `categories`, `history`, `playground`, `settings`, `staff`, `help`, `[...missing]`. Stay where they are: `sign-in`, `code`, `enrol`, `change-password`, `approvals`, `guide`, `photo-files`, `actions.ts`, `pages.test.tsx`, and the outer `error.tsx` and `not-found.tsx` (for the sign-in steps and for errors in the frame). Modify every page that uses `AdminShell`, plus `product-shell.tsx`, `open-product.tsx`, `refused.tsx`, the imports of `pages.test.tsx`, and `e2e/admin-screens.spec.ts` (strip route groups where it compares folders with addresses).

**Interfaces:** Consumes `openAdminFrame` (Task 3), `AdminFrame` (Task 8), `PageHeader`, `PageSkeleton` (Task 7). Addresses do not change.

- [ ] **Step 1: Write failing browser tests:**
  - signed out, `/admin/products` answers with a redirect to `/admin/sign-in` and its body holds no menu;
  - with a page's reply held back, tapping Products shows the skeleton and marks Products as current within 100 ms, and the menu stays the same element; the same between two steps of one product;
  - an Editor opening `/admin/staff` sees "You cannot open this page" inside the frame;
  - an Owner made an Editor in the database while the page is open: tapping People is refused, and the menu is right after a reload;
  - a person switched off while the page is open: the next tap goes to sign-in;
  - a missing product and a page that fails both keep the menu, with one `<main>`;
  - skeletons fetched in advance do not move the session's idle deadline;
  - opening one page reads the session once (count the reads in the test database's log, or say in the report how it was checked).
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3:** Move the files with `git mv` (it changes the index only; do not commit) and correct the relative imports. Put no loading file at or above `app/admin`: the frame awaits `openAdminFrame()` before it draws anything, which keeps a signed-out visit a real redirect. Each page keeps its own `openAdminPage`.
- [ ] **Step 4:** Replace `AdminShell` with `PageHeader`, keeping today's titles.
- [ ] **Step 5:** Run unit tests, typecheck and this browser test. Expected: pass. A missing product now answers 200 with the "not found" screen, because the page streams; change only tests that check that number, and say so in the report.

### Task 10: New names, and the old menu removed

**Files:** Delete `admin-shell.tsx`, `sections.ts`, `more-menu.tsx` and their tests. Modify page titles, `refused.tsx`, `pending-notice.tsx`, `show-guide.tsx`, the price page, Help, the guide steps, `e2e/admin-fixtures.ts`, `admin-menu.spec.ts` and the other `admin-*` browser tests that name old entries.

- [ ] **Step 1:** Change the tests first: Home becomes Today, Staff becomes People, "Playground (practice)" becomes Practice, Lists becomes Size lists and tags; "on Home" and "Go to Home" become "on Today" and "Go to Today". The scripts-off test in `admin-menu.spec.ts` checks only that every menu entry can be reached (see Rulings).
- [ ] **Step 2:** Run them. Expected: fail.
- [ ] **Step 3:** Change the words and delete the old menu. Search the admin for "Home", "Staff" and "Playground" and leave none that a person can see.
- [ ] **Step 4:** Run unit tests, typecheck and all `admin-*` browser tests. Expected: pass.

### Task 11: Both modes, shared styles and sign-in

**Files:** Create `apps/web/e2e/admin-modes.spec.ts`. Modify `admin.module.css` (radius 2 px; look spec type sizes for headings, buttons and fields). Components change only where a fault needs it.

- [ ] **Step 1:** Write the browser test with a list of screens, starting with the four sign-in steps, Today and Help. For each, in light and dark, at 390 and 1280 px: no axe violations, no sideways scroll, every visible control at least 44 px, nothing hidden behind the bottom bar at the end of the page. Save one screenshot of each.
- [ ] **Step 2:** Run it. Expected: failures that list what to fix.
- [ ] **Step 3:** Fix them through tokens and shared styles first. Do not change layouts or wording that Parts 2 to 5 replace.
- [ ] **Step 4:** Look at every screenshot of this task. Run the test again. Expected: pass.

### Task 12: Both modes, products and prices

**Files:** Modify `admin-modes.spec.ts` and the CSS modules under `components/admin/products`, `prices` and `pricing`. Components change only where a fault needs it.

- [ ] **Step 1:** Add to the list: Products, New product, a product's five steps, and both tabs of Prices.
- [ ] **Step 2:** Run it. Expected: failures that list what to fix.
- [ ] **Step 3:** Fix them through tokens and shared styles first. Do not change layouts or wording that Parts 2 to 5 replace.
- [ ] **Step 4:** Look at every screenshot of this task. Run the test again. Expected: pass.

### Task 13: Both modes, the other screens

**Files:** Modify `admin-modes.spec.ts` and the remaining CSS modules under `components/admin`. Components change only where a fault needs it.

- [ ] **Step 1:** Add to the list: Categories (list, one, new, templates), Size lists and tags, History, Practice, Settings, People.
- [ ] **Step 2:** Run it. Expected: failures that list what to fix.
- [ ] **Step 3:** Fix them through tokens and shared styles first. Do not change layouts or wording that Parts 2 to 5 replace.
- [ ] **Step 4:** Look at every screenshot of this task. Run the test again. Expected: pass.

### Task 14: Start-up boost, documents and the clean run

**Files:** Create `docs/adr/0025-admin-frame-and-look.md`. Modify `.github/workflows/deploy.yml`, `docs/runbook.md`, `docs/setup.md`, `README.md`, `apps/web/README.md`, `packages/design-tokens/README.md`, `docs/README.md`, `docs/adr/README.md`, `docs/plans/README.md`.

- [ ] **Step 1:** Add `--cpu-boost` to the deploy command. Check Cloud Run's current pricing page first and write the sum in the ADR (starts per day × seconds × extra CPU against the free monthly allowance). If it does not clearly fit, leave the flag out and say so.
- [ ] **Step 2:** Write the ADR (frame, check stays in pages, own look, light reads) and update the documents. Correct the 512 MiB and 1Gi difference in the runbook.
- [ ] **Step 3: Clean run on Linux in Docker, like CI:** install, build, lint, typecheck, unit, integration, browser tests, Docker image. Record the numbers.

### After the tasks

- [ ] One Opus review of the whole part, one round of fixes, and the affected tests again.
- [ ] Code map (`.ua/`) and `sdd` logs updated.
- [ ] Give the owner the git steps and a five-minute list of things to try on staging.
- [ ] Meanwhile, separate from these tasks: the Round 7 sign-in mock (spec by Opus), for the owner's decisions before Part 5.
