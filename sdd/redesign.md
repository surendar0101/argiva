# Redesign log

Plan: [docs/superpowers/plans/2026-12-11-redesign-discovery.md](../docs/superpowers/plans/2026-12-11-redesign-discovery.md) (approved 2026-12-11, steps 1 to 5 only).

## 2026-12-11, decisions

- Redesign replaces roadmap Stage 4; later steps are reordered.
- Build up to the checkout review screen. Payment type, taking payment, saving orders, holding stock and admin order screens are decided later, before the shop opens.
- Home: one huge photo and headline, categories on the first screen, then shopping. No film and no long scroll story for now.
- Four messages: three generations, modern pieces for young women, honest purity and weight, gifts.
- Build on today's UI; not all scrap. Wording starts from today's site and is improved along the way.
- Smooth, interactive, modern. Design changes often and is decoupled; functionality is robust and rarely changes.
- One theme, not three. Keep the name; the current logo is replaceable by a setting (no trademark yet).
- Stock pictures in scenes; on products only as labelled samples on staging, never publishable on the live shop. Owner's phone photos replace them, following a guide.

## Old rules this changes (documents updated with the written design)

- `docs/design/imagery.md`: no stock photos.
- ADR 0011: three switchable themes.
- `DESIGN.md`: the current look.
- Word-for-word brand copy.

## Progress

- [x] 1. Decisions recorded
- [x] 2. [Audit](redesign/audit.md)
- [x] 3. [Competitor teardown](redesign/teardown.md)
- [x] 4. [Photo guide](../docs/photo-guide.md), [picture credits](redesign/stock-pictures.md)
- [x] 5. Three home page looks (redesign/looks). **Stopped: waiting for the owner to pick**. Agent recommends C, with the tap-to-change hero from B.

## Notes while working (2026-12-11)

- Audit captures: sdd/redesign/audit/390 and /1440 (42 screens each). Build used: 2026-12-10 23:13; only practice-area files and the lock file are newer.
- Admin speed, simulated 60 ms round trip to the database: Home 4.1 s, product price step 3.8 s, product details 2.8 s, 0.4 to 1.6 s elsewhere. With no delay: about 0.1 s. Home runs 37 to 38 database statements, price step 38, product details 29. No loading screen exists. With 200 products the product list is 37,700 px tall on a phone and bulk prices 67,000 px (no paging).
- neon.env points at ap-southeast-1 (Singapore); Cloud Run is in Mumbai. Whether staging uses that same database is not checked.
- Shop menu uses plain links, so each tap reloads the page.
- Competitors: all 11 sites opened on a phone-sized browser. Unsplash search refused by the permission check; used Wikimedia Commons instead.
- Looks: A Blue cloth (photo), B Rang (colour), C Chandni (moonlight). Working files in sdd/redesign/looks/.

## 2026-12-11, owner's answers at the checkpoint

- Look: **C Chandni**, with B's opening (tapping a collection changes the piece in front of the moon).
- Anklets lead the home page.
- Customers come from Instagram, WhatsApp and family, Google and existing offline customers.
- A business WhatsApp number exists; the owner sends it later.

## 2026-12-11, design ready

- Design: docs/superpowers/specs/2026-12-11-redesign-design.md. A second reader checked it; its ten points were settled in the document. Waiting for the owner.

## 2026-12-11, owner narrowed the scope

- Now: shop redesign only (home, collections, product page, bag, checkout) with a practice order and "payment coming soon".
- Later: admin redesign, payment and orders, tracking, rest of the roadmap.
- "Ask on WhatsApp" gets a Yes/No switch in admin Settings.
- Agent kept two pieces of groundwork in scope: the shop reading the new products, and photos reaching shoppers.

## 2026-12-11, design approved

- Owner notes: looks must be pluggable (festivals), and reuse working code instead of reworking it. So the existing theme system stays; Chandni plugs into it.
- Plan for Part 1 written; waiting for the owner.

## 2026-12-11, Part 1 (groundwork) started

Plan approved. Built by one agent per task, each reviewed.
- [x] Task 1: pluggable look: Chandni on the shop, admin unchanged
- [x] Task 2: rules for the price and stock shoppers see
- [x] Task 3: shoppers can see photos of published products only
- [x] Task 4: the shop shows the products added in admin
- [x] Task 5: Ask on WhatsApp switch, off by default
- Task 7 in part: documents written (ADR 0022, runbook section 16, roadmap, READMEs)
- [x] Task 6: sample products, added and removed by one command
- [x] Task 7: design and functionality kept apart, documents, full check, final review

**Part 1 is complete, 11 December 2026.** Waiting for the owner to commit.

- Final review found two real faults, both fixed: a replaced sample photo stayed marked as a sample (so `sample-shop remove` could have deleted a real product), and a festival look set online would have been lost at the next deploy.
- Final check from a clean copy: build, lint, types, 2,367 unit tests, 949 database tests, 202 browser tests and the Docker build all pass.
- Left: the code map (.ua/) after the commit; a look at staging by the owner.
- Before the shop opens: Cloudflare copies of /photos/, and removing the old product tables and pricing code.

## 2026-12-11, Part 1 merged, Part 2 planned

- Owner committed; Part 1 is on main (PR 13), with the package fixes (PR 12).
- Part 2 plan: docs/superpowers/plans/2026-12-11-redesign-2-home-listing-search.md, branch redesign-part-2. Waiting for the owner.
- Fault found while planning: every page without its own address setting tells search engines its true address is the home page. Fixed in Part 2, Task 8.
- Code map: refreshed once after Part 2, covering both parts (agent's call).
- Owner asked about SEO: Part 2 Task 8 widened (titles, collection structured data, crawlable lists, sitemap). Plan still awaits approval.

## 2026-12-11, Part 2 (home, collections, search) started

Plan approved by the owner. One agent per task, each reviewed.
- [x] Task 1: what a look and the content file control
- [x] Task 2: filters and lists, as rules
- [x] Task 3: new header, bag bell and messages
- [x] Task 4: product tile with one-tap add and size sheet
- [x] Task 5: collection pages, All silver, filters in the address
- [x] Task 6: home page: moonlit opening, new pieces, shelves, gift finder
- [x] Task 7: search with pictures and spelling help
- [x] Task 8: search engines and sharing
- Task 9 so far: speed, tap and accessibility checks with 200 sample products (search largest paint about 2.8 s simulated, 1.7 s applied: over the 2.5 s target in one method); look swap whole; 18 screenshots in redesign/part-2/; documents written. Final review: ready with fixes; all fixed and re-checked. Clean copy: install, build, lint, typecheck, unit, 965 integration, 264 browser (1 skipped by design) and Docker build pass.
- [x] Task 9: checks and documents. Part 2 is ready for the owner to commit.
- 2026-12-11: CI browser test (finish filter, phone) failed once: the test forced a click on the filter sheet while it was still sliding up. Removed the force in e2e/catalog.spec.ts; 60 of 60 passes locally. No other spec forces clicks.
- 2026-12-12: Part 2 merged (PR 14). Part 1 and Part 2 work folders deleted.
- 2026-12-12: code map refresh needs a full rebuild (344 changed files); deferred to save usage, owner to say when.
- 2026-12-12: Part 3 plan (product page) written, 12 tasks. Waiting for the owner.
- 2026-12-12: CI integration test (search 'prices what it finds') failed on main: it expected ONLY its product, but other tests' products with alike names share the database. Now checks the product is found, the draft is not, and the price.

## 2026-12-12: CI image pulls no longer use Docker Hub
- CI run 48865015349 (PR #15) failed before any test ran: Docker Hub's sign-in service returned 500 while pulling `postgres:17-alpine`.
- Fix: `node` and `postgres` now come from `public.ecr.aws/docker/library/` (the same official images) in the Dockerfile, docker-compose.yml and ci.yml. Removed `# syntax=docker/dockerfile:1`, which also pulled from Docker Hub. CI retries `docker compose up` 3 times. Runbook updated.
- Checked locally: both images pull from the mirror, the image builds, compose and ci.yml parse.

## 2026-12-12, Part 3 (product page) built

Plan: docs/superpowers/plans/2026-12-12-redesign-3-product-page.md, branch redesign-part-3 (uncommitted). Owner said "Proceed with part 3". One agent per task, each reviewed. Tasks 1 to 11 done; Task 12 steps 1 to 4 done.

What was built:
- Rules in `packages/domain`: `onlyOneLikeThis`, `startingChoice`, `buyBarState`, `priceToShow`, `priceForDisplay`, `isPieceOption`.
- `getProductPage`: the piece, up to four same-collection neighbours and all their parts in two database waits (one for a missing piece).
- Photo strip with a counter, thumbnails on a computer, native `<dialog>` zoom (2000 px copy, loaded only after the first tap), first photo preloaded.
- Summary, size choice, buy bar (one add rule through `useAddToBag`), details (what's in it, size guide, care, returns, packing), "goes well with", brand foot band; structured data and previews that leave out sample photos in production. Words in `apps/web/src/product-copy.ts`.
- ADR 0024; runbook section 18; imagery, looks, README and domain README updated.

Decisions and rulings (from the task ledger):
- `onlyOneLikeThis` is true only when exactly one option can be added and it is a single piece; a sold-out size placeholder is ignored.
- Neighbour pool is the newest 8 of the collection; addable ones first within it, at most 4 shown.
- A piece with several sizes starts with no size chosen; "Choose a size" opens the size sheet. A chosen size that sells out clears the choice rather than switching.
- After Add: toast and bag count; the drawer opens only from the bell. (A bell exists in `shop-header.tsx`.)
- Production: noindex only when a product has no real photo; structured data and the preview image use real photos only. A product with both real and sample photos is indexable but left out of the production sitemap (known mismatch).
- `restOfMetals` writes "80% silver; the remainder is other metals." because brand-content has only the phrase, not a percentage sentence. First details block is open on all screens.
- One bar-height token, `--argiva-buy-bar-height`, measured and set to 5.1rem (81.6 px against 81.4 px real; was an estimate of 5.5rem). The sticky details column has a maximum height so the buy button stays reachable on short screens.
- Task 11 found and fixed a real fault: Tab could leave the zoom dialog. Task 12 found and fixed two: breadcrumbs could not wrap, so a long collection name ("Anklets — Our Heritage Collection") made the page 413 px wide at 390 px and cut off the buy bar; and "About this piece" was an h3 under the h1 (now h2).

Measured numbers (Task 12, 200 sample products, production build in a scratch copy, test database):

| Check | Result | Target |
|---|---|---|
| Taps, Instagram link to bag, one-choice piece | 1 | 1 |
| Taps, Instagram link to bag, piece with sizes | 2 | 2 |
| Taps, home to product | 2 (plus typing) | 2 |
| Lighthouse phone, one-choice piece (3 runs, simulated slow 4G) | performance 98 to 100, accessibility 98, best practices 96, largest paint 1.9 to 2.4 s, CLS 0, TBT 50 to 90 ms | 90 or more, under 2.5 s, under 0.1 |
| Lighthouse phone, piece with sizes (3 runs, simulated) | performance 96, accessibility 99, best practices 96, largest paint 2.7 s, CLS 0 | same (largest paint over) |
| Lighthouse with slowdown applied | one-choice: performance 99, largest paint 1.6 s; sizes: performance 98, largest paint 2.2 s; CLS 0 | under 2.5 s |
| Repo speed test (4x CPU, 1.6 Mbit, 150 ms) | largest paint 740 ms, CLS 0.0000; zoom code not sent until tap | under 2.5 s, under 0.1 |
| Slowest interaction (4x CPU) | Add 48 ms; choose size 64 ms; pick size 48 ms | under 200 ms |
| Database waits, found piece | 2 (7 queries however many neighbours) | at most 2 |
| Database waits, missing piece | 1 | at most 2 |
| Other looks | `warm-craft` whole: 0 leftover Chandni colours; footer text 4.5:1 or better on all four looks | no leftover colour |
| Accessibility | axe clean on four kinds of piece under reduced and normal motion; no sideways scroll; focus not hidden by the buy bar; no P0 or P1 from the Impeccable check | WCAG 2.2 AA |
| Browser suite (Task 11, scratch copy, all four projects) | 309 passed, 14 skipped, 4 failed (3 admin timeouts under load, pass alone; 1 Tab-order flake) | |
| Domain tests | 266 pass, no screen code | |

Known gaps:
- Simulated Lighthouse largest paint is 2.7 s on the anklet piece (heavy sample photo, about 101 KB); 2.2 s with the slowdown applied. Measure again on staging with real photos.
- A product with real and sample photos is indexable but absent from the production sitemap.
- The "unnamed Tab stop between the size choice and the buy bar" in the Tab-order test appeared once under load and passed 3 of 3 re-runs; the cause is not pinned (the test now names the element if it recurs).
- Closed by the fix wave: a browser test for a long collection name at 390 px now exists.
- The full browser suite was not re-run after the breadcrumb and heading fixes; the final clean-copy run (install, build, lint, typecheck, unit, integration, browser, Docker build) is pending, as is the final opus review.
- Advisories not from this part: a hallmark badge's letter spacing and a footer line ending in one word. The zoom arrows use a 1.75rem size outside the type ramp (the Part 2 size sheet does the same).
- Brand-content section 7 (returns) is "(proposed)" and is shown as written until the owner confirms it.
- The code map (`.ua/`) is deferred until Parts 1 to 3 are committed.

Next: final opus review, one fix round, clean-copy run, then the owner commits.

### Part 3, final review and fix wave (2026-12-13)

- Final review (Opus): **Ship**, nothing Critical. The "unnamed Tab stop" flake was the Ask on WhatsApp link, shown while admin-whatsapp.spec.ts had the number switched on in parallel; not an accessibility bug. Fixed by giving that spec its own Playwright project (`shared-setting`, runs after phone and desktop) and teaching the Tab-order test about the link.
- Fix wave: a piece-only choice now says "Choose a piece" everywhere (bar, legend, sheet); no empty "What's in it" list; no duplicate finish or dimensions; one Size guide row per size; three tests that could not fail were replaced; a fixed wait became a poll; new 390 px test for a long collection name.
- Browser run after the fixes (scratchpad copy): 305 passed, 14 skipped, 0 failed.
- Clean-copy run: see `.superpowers/sdd/2026-12-12-redesign-3-product-page/clean-copy-report.md` (local, not committed).

### Part 3, CI e2e failure on PR 16 (2026-12-13): root cause and fix

- **Symptom:** CI run 49121787233, job e2e: two phone tests failed, "swiping the strip moves to photo 2 and the counter follows" and "reduced motion: nothing animates and the strip still scrolls". The counter stayed "1 of 3". Both passed on macOS.
- **Evidence:** reproduced in a Linux container (node 22 bookworm, Playwright 1.65.1, Chrome Headless Shell 159, CI-style Postgres). Instrumented run: page hydrated, strip `scrollLeft` 0 before the swipe, 0 just after and 0 after 1.5 s (macOS: 0, then 290, then snapped to 351). On a plain HTML page with none of our code, Linux Chromium ignored `Input.synthesizeScrollGesture` with touch input in every direction and device setting; mouse gestures, the mouse wheel and raw `Input.dispatchTouchEvent` touches scrolled on both systems.
- **Root cause:** the tests used a touch gesture command that CI's Linux browser does not carry out. The shop was not at fault (the strip is plain CSS scroll-snap, and the counter followed every real scroll).
- **Fix:** `swipeLeft` in `e2e/product.spec.ts` sends real touch events (down, 20 moves, up) and replaces both gesture calls.
- **Why it slipped through:** every browser run before handing over was on macOS. From now on the browser suite is also run on Linux (Docker, same image family and Playwright version as CI) before commit steps go to the owner.
