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

## 2026-12-14: admin redesign and staging-to-production request

Owner asked for a full admin pass: simpler and less wordy (KISS, a recognised UX method), faster backend, gaps fixed, better look on phone and computer. Also asked for a way to test catalogue changes on staging and push them to production. Agent gave insights first (see state.json currentStep); detailed planning waits for the owner's answers.

2026-12-14: owner dropped the staging-to-production idea. Staging stays for code testing; production content is entered in production with Draft -> Publish.

2026-12-14: owner answers: everything hurts (speed, steps, reading, phone, scrolling, dated look); same style family as the shop, UX first; room for analytics, modular core; Preview as customer yes; wants ~8 h without the authenticator code (proposal pending).

2026-12-14: sign-in proposal approved. Owner set the process: brainstorm plan first, mocks before code, loops at brainstorm level. Brainstorm plan written: sdd/redesign/admin/brainstorm-plan.md.

2026-12-14: order set by the owner: admin redesign first, then everything else; Part 4 (bag, checkout) moves later with payment and delivery. New standing rule: document the architecture and all critical workflows, kept current through every phase.

2026-12-14: Part 3 merged to main by the owner (PR 16); Part 3 closed. Architecture guide stays open, to be written once the architecture is mature.

2026-12-14: owner pointers on the admin brainstorm: (1) the admin need not match the shop's styling; intuitive, KISS and responsive first; distinctive, not AI-slop; use the design skills. Round 2 and the plan's principles revised, and the earlier "same style family" answer superseded. (2) Every step logged for hassle-free resume: protocol added (brainstorm-plan section 6) and ledger created (sdd/redesign/admin/RESUME.md). State validated.
2026-12-14: owner approved the admin brainstorm plan and added: cover all loopholes (plan section 8). Round 0 audit started in three read-only parts (A loopholes, B UX, C speed); ledger updated.
2026-12-14: audit B (UX) done: sdd/redesign/admin/audit/b-ux.md. About 12 taps and 10 fields from Home to a published one-size product; no Add button on Home; no loading screens; Products list unpaged; Help about 1,900 words. Its 'error.tsx retry prop' worry checked against the Next 16.4.6 docs bundled in node_modules: retry is the correct prop, no bug.
2026-12-14: audit C (speed) done: sdd/redesign/admin/audit/c-speed.md (static read, needs staging measurement). Home is the slowest: about 28 + 3N sequential DB trips; session check costs 3 queries per request; every read is its own transaction; no loading screens; unpaged lists; most saves re-render the whole admin. 13 ranked fixes; 10 items to measure on staging.
2026-12-14: audit A (loopholes) done: 22 findings, 1 high (no absolute session limit; code checked once), 9 medium, 12 low; many server-side checks verified fine. All three merged into sdd/redesign/admin/audit/README.md with 4 closing points for the owner. Round 0 complete.
2026-12-14: owner accepted all four Round 0 closing proposals. Rounds 1 and 2 (layout, Home, look directions) mocks started.
2026-12-14: owner: use Opus for critical decisions while designing the admin mocks. Recorded (state.json opusForCriticalDesign, memory). Opus design brief started.
2026-12-14: Opus design brief done (sdd/redesign/admin/mocks/round-1-2/design-brief.md): bottom bar Today/Products/+Add/Prices/More; 26 screens to about 17; Today is one ranked 'Needs you' list; three looks A Bahi, B Hallmark (recommended), C Kasauti; product flow = Quick add + one page with autosave. Mock build started (sonnet).
2026-12-14: Direction B mock built and walked (36 assertions). Owner's Today now 5 rows (dropped 'Sent back, with Ravi': brief 2.2 says none for the Owner). Starting A and C skins and an Opus critique of B in parallel.
2026-12-14: Opus critique of Hallmark done: critique-b.md, 20 issues (6 must: blank stamps in tables, giant icons, approving publishes, Approve all unsafe, toasts leak into Practice, slashed-zero rupee). Fix agent started; 3 owner decisions applied as defaults pending owner confirmation (state.json mockDefaultsPendingOwner).
2026-12-14: Hallmark fixes done (CB1-CB16, CB18-CB20): stamps fixed, icons sized, approve never publishes, Approve-all summary sheet, one toast cleared on Practice, price font without slashed zero, stamped count boxes on Today, preview full-bleed, Practice flask icon. Not done: CB17 show-loading toggle, CB18 send-back reason. Waiting on A and C skins, then they get the new hooks (src/NOTES.md).
2026-12-14: Looks A and C first pass built (walk: zero FAIL). They predate the B fixes, so a follow-up pass (hooks, contrast table, review of all screenshots) started.
2026-12-14: Rounds 1+2 mocks published as a private artifact (https://claude.ai/artifact/GU2EENoMmtfXrCVBHb9qJG). Looks A and C brought up to date, contrast table all pass, NaN bug on the component sheet fixed. Waiting for the owner to pick a look and react.
2026-12-15: owner reply on the mocks: drop A; merge B and C into one look with light and dark modes that mirror each other (B's status badge, font size and placement; C's fonts, clean icons and preview). Layout and the three defaults accepted for now. Opus look-spec started.
2026-12-15: owner: future RFID scan-and-add; keep room. Recorded (plan section 9, state.json futureRfid, RESUME standing note). Assumed RFI = RFID; to confirm when picked up.
2026-12-15: Opus look-spec done (look-spec.md): one 'Hallmark' look, light = B colours, dark = C stone/silver, 0 contrast failures; brass line marks active, Schibsted Grotesk + Martian Mono (codes), Material Symbols Sharp 300, Preview from C with B's full-bleed rule, mode follows system with Light/Dark/System toggle. Decision to confirm with owner: Preview shop area stays light in dark mode. Build started.
2026-12-15: merged Hallmark look built in light and dark (direction-hallmark.html + index.html; 263 walk checks pass, parity light vs dark, contrast 0 failures). Old A/B/C moved to src/archive/. Scan slot (RFID room) hidden behind a control-strip checkbox. Opus visual review started before publishing.
2026-12-15: Opus review of merged look: verdict ready. Fixed: Preview wording for live products, brand-new tick, You icon. Open minor: GFT-0004 PROBLEM stamp for pending price, Preview twice on phone product page, stock label mismatch, Photo caps, faint dark practice frame, approvals badge. Published (private, same link, A/B/C removed).
2026-12-19: owner: the merged look is 'much better'; asked what is needed next. Nothing blocking; Round 3 (product add and edit flow) Opus spec started.
2026-12-19: Round 3 spec done (mocks/round-3/spec.md). Finding: Quick add cannot publish with 5 entries; code also requires silver, description, care. Defaults D2a in mocks; owner decides D1-D7 after seeing them. Build of Option 1 started.
2026-12-20: Round 3 Option 1 built (src/r3.js, r3.css, walk-r3.mjs; 722 checks pass, parity ok): L1-L6 fixed, Quick add D2a, product page with autosave, ready bar, conflict, offline, States menu in the control strip. Not built: piece photos/withdraw/weight edit; Manager price edge on already-approved price. Option 2 build started.
2026-12-20: Option 2 (short steps) and Compare page built; walk zero FAIL in 4 passes; fixed a stale-price overwrite for one-size products. Not built: per-size offers in Option 2, 8 s still-saving message. Opus review started.
2026-12-20: Opus review of Round 3 mocks: ready; recommends Option 1 with D2a (4 taps vs 7 for a one-size product); 10 small defects fixed; 12 bigger issues listed (two save rules need a caption, tall header on phone, unsaved price box looks saved, failure toast covers the field, etc.) to fix after the owner picks an option. Published at the same link.
2026-12-22: owner chose Option 1; delegated D2-D7 (decided by the agent, see round-3/spec.md 'Owner decisions 2026-12-22'). State saved for a fresh session; next: fix pass on Option 1, then Round 4.
2026-12-22: row 8a started: sonnet agent applies B1-B12 and D3 to Option 1.
2026-12-22: row 8b started in parallel: Opus writes the Round 4 spec (Products list, bulk prices).
2026-12-22: Round 4 spec done (mocks/round-4/spec.md): Products list (codes-first search, count chips, 50-row pages, select for Owner/Manager) and one Prices screen (Rate change 3 steps, Change many, Offers). Owner decisions D1-D5 asked with recommendations. Found in code: listProducts unpaged; 'waiting_price' filter means no price yet; Manager rate change needs two approvals today.
2026-12-22: row 8a build done: B1-B8, B10, B11 and D3 applied to Option 1 (silver now a required choice; care marked 'Filled in from'); B9 skipped (Option 2 archived), B12 not needed (file absent). Walk 1272 ok, 0 FAIL; contrast 0 failures. Opus re-check started.
2026-12-23: Opus re-check of the fix pass: ready; fixed Manager caption, offline header wording ('waiting to save'), toast button wrap, field under toast. Artifact updated at the same link. Three small wording items carried into the Round 4 build.
2026-12-23: owner accepted Round 4 D1-D5 as recommended ('go with yours'). Round 4 mock build started (sonnet).
2026-12-23: Round 4 mock built: Products list (codes-first search, count chips, filters, 50-row paging, select + bulk bar) and Prices (Rate change 3 steps with why?, Change many, Offers); Manager rate change as one request; batches of 200; Practice parity; 151 generated sample products. Walk 1962 ok, 0 FAIL. Opus review started.
2026-12-23: Opus review of Round 4: ready; 12 small fixes made; bigger issues B1-B10 in round-4/review-round4.md (B1: Approve all publishes a batch with no confirm; agent decided to add the publish confirm sheet). Artifact updated at the same link; owner asked to try it.
2026-12-23: Round 4 fix pass (row 8c, B1-B10) started (sonnet), in parallel with the owner trying the mock.
2026-12-23: Round 4 fix pass built: Approve all now has the confirm sheet, a one-time token and counts in the badge; Manager batches approved in chunks of 200; Keep my price re-rounds and adds GST; one status line per screen; Manager rate clash check; cleaner offer ranges; toasts wait for sheets; less repetitive sample names; three more states walked; Change many fits 390 px; old list code removed. Walk 2118 ok, 0 FAIL. Opus re-check started.
2026-12-23: Opus re-check of Round 4 fixes: ready; fixed GST stacking on Keep my price, Send back guard, approve sheet names a rate changed after sending, one rounding step (owner setting) for all prices. Controller walk timed out once (machine likely slept); re-run started.
2026-12-23: Round 4 fix pass and re-check put on the private mock (same link). Note: walk.mjs is timing-sensitive; on this Mac under load (Docker VM ~45% CPU, load 6-9) it timed out at random steps (toast, fonts, screenshot) with no check failing. Run it with the machine idle or stop Docker first.
2026-12-23: Round 5 spec started (Opus): remaining admin screens.
2026-12-23: Round 5 spec done (mocks/round-5/spec.md): Today, Approvals, Categories + silver types, size lists and tags, People, History, Settings (rounding, GST, low stock, WhatsApp), Help + guide + Practice entry, Refused page. One rate path (Prices). Owner decisions D1-D5 asked. Found: code 'Categories' means silver types; shop categories have no admin screen; guide is 8 steps in code vs 5 decided; low-stock limit in Lists; no invites in code; size lists/tags have no version (last save wins).
2026-12-23: owner accepted Round 5 D1-D5 as recommended ('go with yours'). Build split into 5A and 5B; 5A started (sonnet).
2026-12-23: Round 5 part 5A built (r5.js, r5.css, walk-r5.mjs): Today, Approvals (no Undo), Categories + silver types, Settings. Full walk completed: 2670 ok, 0 FAIL. Deviations in src/NOTES.md (sample shop keeps rounding at 10; Settings has no version-clash check yet). Part 5B started.
2026-12-23: part 5B was cut off when the Claude session ended; screens were saved, tests part-written. Same agent resumed.
2026-12-23: Round 5 part 5B built after the resume: size lists and tags, People, History, Help + 5-step guide, Refused page, Settings clash, restored silver-type sheet. Final full walk 3108 ok, 0 FAIL (previous run: one parity failure on the old 5-product shot, a toast 1.1 px apart; cause not proven). Known: Keep mine after a list clash drops the other person's new value. Opus review started.
2026-12-23: Opus review of Round 5: ready for the owner. Fixed 13 items, incl. a Practice leak (leaving Practice mid-save wrote to the real shop), no clash check on silver types, list Keep mine dropping the other person's value. Walk completed 3162 ok, 0 FAIL. Artifact updated. Fix pass started; agent decision: a single Approve gets a confirm (D5 no Undo unchanged).
2026-12-23: Round 5 fix pass built (3314 ok, 0 FAIL, run completed); Opus re-check started. Round 6 spec (Preview as customer) started in parallel.
2026-12-23: Round 6 spec done (mocks/round-6/spec.md): one tap opens a marked preview; no public link, empty bag, never indexed or cached. Owner decisions D1-D5 asked. Found and confirmed in code: Catalog Editors receive waiting prices and offers today (getProduct, listOffers); not changed, planned with the admin build.
2026-12-23: owner accepted Round 6 D1-D5 as recommended ('go with yours'). Build waits for the Round 5 re-check.
2026-12-23: Round 5 re-check done (3334 ok, 0 FAIL): fixed a Manager price request that changed the wrong size, more Practice leaks and signed-out saves on Prices/Products. Artifact updated. Round 6 build part A started, beginning with piece-price requests that never reach the Owner.
2026-12-23: Round 6 part A built: piece-price requests now reach the Owner; product preview. Full walk run twice, both 3726 ok, 1 FAIL (old 1-skeleton light/dark check; suspected timing, not proven). Not reviewed, not on the private link. Owner reported that clicking in the private mock changes nothing; not looked into yet. Part B not started.
2026-12-23: Owner asked why progress is slow. Measured: the walk runs 4 passes one after another, 6.5 to 7.5 min each, about 27 min in total; part A ran it twice. Proposed: click fix first, passes side by side, one full walk per part, Round 8 and build plan before Round 7. Waiting for the owner.
2026-12-23: Owner said go ahead: click fix, faster walk, part A review, link update, then part B.
2026-12-23: Private link now opens the full mock directly as index.html (was: a side-by-side page with inner frames and a link); clicks checked in a sandboxed frame at 3 widths; exact claude.ai cause not proven. walk.mjs: 4 passes side by side; 1-skeleton race found (rows start at 450 ms, shot measured at 450 ms) and held. Part A Opus review started.
2026-12-23: Full walk with passes side by side: 3727 ok, 0 FAIL, 450 s (was about 27 min). 1-skeleton passes on phone and computer.
2026-12-23: Opus review of Round 6 part A: ready, 10 fixes. After it: B1 fixed (a typed code is held in p.codeT until it saves, then recode()), and a Round 3 bug where leaving a field offline redrew the page and lost the next field's typing. Full walk started on the final build. B2 (Editor sees waiting prices on admin pages in the mock) and B4 go into part B; B3 (Practice band wording) is the owner's choice.
2026-12-23: Full walk on the reviewed build: 3804 ok, 3 FAIL. All three were test faults: the new offline check expected words at the end of a wrapped name (phone, twice); the 44 px check measured buttons the page had just replaced (1260 measurements: 13 with replaced buttons, 0 real small ones). Checks corrected, rule unchanged; full walk started again.
2026-12-23: Full walk 3807 ok, 0 FAIL, 487 s. Round 6 part A is on the private link (version 1798029398-b407). Part B build started (sonnet), with review items B2 and B4.
2026-12-23: Round 6 part B built: shop tile in why? and offer sheets, Shop look preview, Editor no longer sees waiting prices in the mock (B2), menu approves waiting offers (B4). Round 4, 5 and 6 checks 0 FAIL. Opus review and full walk started.
2026-12-23: Full walk on part B before its review: 4050 ok, 3 FAIL, all in the test: two shots raced the 'Saved' to 'Saved 10:44' change, and the colour rule did not know the three shop look lines. Checks corrected; full walk again after the Opus review.
2026-12-23: Opus review of Round 6 part B: ready, 9 fixes (one offer sheet showed two prices; a small offer could raise a price; Editor could see a waiting silver type rate). C1 to C4 left for the build. Final full walk started. Round 8 inputs being read.
2026-12-23: Round 8 proposal written (round-8/structure.md): modules in the same app, five build parts. E1 (approach) and E2 (order) asked.
2026-12-23: Round 6 done. Full walk on the final build: 4097 ok, 0 FAIL, 528 s. Private link updated (version 1798033281-9c38). Waiting for the owner on Round 8 E1 and E2.
2026-12-23: Owner approved Round 8 E1 (modules in the same app) and E2 (order, sign-in last but before opening). Design document and Part 1 plan started.
2026-12-23: Design document (docs/superpowers/specs/2026-12-23-admin-redesign-design.md) and Part 1 plan (docs/superpowers/plans/2026-12-23-admin-1-foundation.md) written. Reviewer check started.
2026-12-23: Opus check of the design and Part 1 plan: sound, no weakening of the checks; 13 points fixed (shared buttons would have kept shop colours, the session cache would not have worked, the menu would vanish on errors, large tasks split). 14 tasks. Waiting for the owner's approval.
2026-12-23: Owner approved the design and the Part 1 plan. PR 18 open, CI running. Build branch admin-1-foundation created from bb28059; Tasks 1 and 2 and the Round 7 sign-in spec started.
2026-12-23: Part 1 Task 1 done (scripts/admin-timings.mjs, runbook section 19; 7 tests; review approved). Counts only full page loads with status 200. Not yet run on real logs: needs the owner's Google sign-in.
2026-12-23: Round 7 sign-in spec written (mocks/round-7/spec.md). Owner asked D1-D4. Found in today's code: four unused session addresses open to a password-only session (added to Part 1 Task 3); an open Owner session can add an Owner without a fresh code (D2, Part 5).
2026-12-23: Part 1 Task 2 built (976 integration, 2102 web tests pass); Opus review started. Task 3 started.
2026-12-23: Part 1 Task 2 done: Opus review approved, two small points fixed. PR 18 CI green, waiting for the owner to merge.
2026-12-23: Part 1 Task 3 built (2117 unit, 977 integration pass); four unused session addresses were open to a password-only session, proven by a test, now closed. Opus review started; Task 4 started.
2026-12-23: Part 1 Task 3: Opus review approved. Two more unused addresses (/list-accounts, /reset-password/:token) being closed.
2026-12-23: Part 1 Task 3 done; /list-accounts and /reset-password/:token closed too (200 and 302 before, 404 now). Integration runs share one database and must not overlap.
2026-12-23: Part 1 Task 4 built: getProduct 11 to 3 trips, listOffers 8 to 2, loadChoices 15 to 2, readGuide 9 to 2 (992 integration, 2117 web tests pass). Review started; Task 5 started.
2026-12-23: Part 1 Task 4 review: approved; three small fixes under way, one rare case noted for Part 2.
2026-12-23: Part 1 Task 5 built (packages/design-tokens/admin/hallmark.css, two OFL fonts; shop CSS byte-identical). Review started; Task 6 started.
2026-12-23: Part 1 Task 5 review: approved; hover colour, dark field background and stricter token tests being added.
2026-12-23: Part 1 Task 4 done (993 integration, 2148 web tests pass). Task 7 started.
2026-12-23: Part 1 Task 5 done (162 script tests pass; shop CSS unchanged).
2026-12-23: Part 1 Task 7 built (2180 web tests pass); review started.
2026-12-23: Part 1 Task 7 review: approved; licence text and two small points being added.
2026-12-23: Part 1 Task 7 done.
2026-12-23: Part 1 Task 8 started.
2026-12-23: Part 1 Task 6 built (2183 web tests, browser checks pass); review started.
2026-12-23: Part 1 Task 6 review: approved; dark scrollbar, overscroll and phone browser bar being added.
2026-12-23: Part 1 Task 6 done (dark scrollbar, overscroll and phone browser bar included).
2026-12-23: Part 1 Task 8 built (2207 web tests); review started.
2026-12-23: Owner merged the open PRs (18 and 17) and accepted Round 7 D1-D4 ('yes to all'). Sign-in mock build starts.
2026-12-23: Part 1 Task 8 review: two faults (keyboard outline invisible on Add, page scrolls behind a sheet) and small points; being fixed.
2026-12-23: Part 1 Task 8 fixed after review (2210 web tests); re-check and Task 9 started.
2026-12-23: Part 1 Task 8 done; re-check approved.
2026-12-23: Round 7 mock part A built (steps before the admin): full walk 5419 ok, 0 FAIL. Part B (inside the admin) started.
2026-12-23: Round 7 mock part B built (cover, You, fresh code, lost phone): full walk 5923 ok, 0 FAIL. Opus review started.
2026-12-23: Shop product page compared with its saved screenshots during Part 1: no change from this branch.
2026-12-23: Part 1 Task 9 built: every signed-in screen in the new frame (2210 web, 993 integration, admin browser tests pass). Review started.
2026-12-23: Task 9 review: permission checks pass; one Important fault (after 5 idle minutes a tap shows nothing until the server answers) and five small ones. Fix round 1 started.
2026-12-23: Task 9 fix round 1 built: a mark shows at once on every admin link tap; unknown addresses answer 404 without a skeleton; 2211 unit, 993 integration, 86 browser tests pass. Re-review started.
2026-12-23: Round 7 sign-in mock: Opus review ready to try (full walk 6176 ok, 1 failed: a fault in the walk's own focus measure, fixed; that part and the Round 7 checks rerun, 0 failed). Test script corrected in spec section 10. 12 loopholes listed for Part 5; L1 confirmed in the real code (Reset authenticator leaves the old password working). Q1, Q2 and L1 put to the owner.
2026-12-23: Part 1 Task 9 complete (re-review clean; photos and Practice browser tests 16/16). Task 10 started.
2026-12-23: Part 1 Task 10 built: new names everywhere, old menu deleted (2208 unit, 993 integration, admin browser tests pass after one heading fix). Review started; Task 11 started beside it.
2026-12-23: Task 10 review: names agree everywhere and no access rule changed; one broken sentence on Help and small test gaps. Fix round 1 started.
2026-12-23: Part 1 Task 10 complete (re-check clean, 2212 unit tests).
2026-12-23: Part 1 Task 11 built: sign-in steps, Today and Help checked in light and dark at 390 and 1280 px (164 admin browser tests, 2212 unit). Review started; Task 12 started beside it.
2026-12-23: Task 11 review: sizes, edges and tones match the look spec and the QR stays readable in dark; the size check skipped product links and the QR and backup-code screen had no test. Fix round 1 runs with Task 12.
2026-12-23: Owner said yes to all three: keep the Remember tick on the signed-out cover (Q1), cursor in the first sign-in field on a computer only (Q2), fix Reset authenticator straight after Part 1 (L1).
2026-12-24: Part 1 Task 12 and Task 11's fixes built: products and prices in light and dark (72 mode checks, 140 other admin browser tests, 2212 unit). Joint review started.
2026-12-24: Part 1 Task 13 (categories, lists, history, Practice, settings, people in light and dark) started beside the review.
2026-12-24: Task 11 complete. Task 12 review: styles sound, no price logic or access changed; its test data stayed in the test shop and would likely break the shop search test. Fix round 1 runs with Task 13.
2026-12-24: Owner asleep; asked the agent to continue and complete the plan. Order in state.json nextActions.
2026-12-24: Part 1 Task 13 and Task 12's fixes built: every admin screen checked in light and dark. Joint review and Task 14 documents started.
2026-12-24: Part 1 Tasks 12 and 13 complete (review approved). Five small points being fixed before the Linux run.
2026-12-24: Part 1 Task 14 documents, ADR 0025 and start-up boost done (within the free allowance by estimate). Final Opus review of Part 1 started.
2026-12-24: Final Opus review of Part 1: ready to merge with fixes, nothing critical, no access fault found. Two Important: some links show no reaction to a tap; mock screenshots would have been committed (now ignored). Fix wave started.
2026-12-24: CI run 51371170153 (PR 19, parse5) failed because AWS's image mirror refused the postgres download (`Data limit exceeded`, a limit per address on shared runners), not because of parse5. The container job now falls back to Google's mirror (ci.yml, docker-compose.yml, two workflow tests, runbook). Not committed.
2026-12-24: Final fix wave built (tap mark on every link that opens a screen, small test and style points). Re-review, Linux run and code map update started.
2026-12-24: Final fix wave re-reviewed clean. A few links keep no tap mark until Part 2.
2026-12-24: Code map updated for Part 1.
2026-12-24: Owner approved a continuous run for the rest of the admin redesign: a separate local branch per part, local commits by the agent, no push, merge or deploy (the owner does those). Owner also said the Round 7 sign-in mock seems fine: proceed with Part 5 from it.
2026-12-24: Part 1 complete: whole suite on Linux passes (2212 web, 993 database, 490 browser with 14 skipped, lint, image, smoke 8 of 8). Not committed; released to the session of the continuous run. Owner steps in admin/handover.md, decisions in admin/part-1-decisions.md.
2026-12-24: Part 1 released by the session that built it and committed locally (CI mirror fix as its own commit). Not pushed. L1 (Reset authenticator) starts on branch admin-1b-authenticator-reset.
2026-12-24: L1 built (tests seen failing first). Decision by the agent: an Owner cannot reset their own authenticator on People, as with their own password, because they would be signed out before seeing the new password; the Owner command covers a sole Owner. Opus review: hole closed, no critical or high; wording, tests and docs fixed. Reusing the old password cannot be refused yet: Part 5.
2026-12-24: Part 2 (products) planned, 14 tasks; the owner asked not to be waited for between parts, so the build starts while the plan is there to read. Decisions made by the agent are in the plan's Rulings; the main one: selecting products and the bulk bar come with Part 3, because their buttons lead to Part 3 screens.
2026-12-24: Part 2 Task 1 built: migration 0010 (admin_once, updated_by, archived_from, archived_at, list indexes) and once(). Reported runs: db 76, web unit 2217, integration 1004, all passed. No foreign keys on updated_by or admin_once.user_id. archived_from and archived_at are written from Task 4.
2026-12-24: Part 2 Task 1 reviewed: ready with fixes, nothing critical or high. Decided: 'Recently changed' also counts one product's price, offer, stock and piece changes and approvals; a rate or charges change that reprices many products does not, or it would bury the list.
2026-12-24: Part 1b (fcccb0b) passed the whole Linux run: web unit 2217, db 73, ui 61, scripts 165, integration 994, browser 492 passed and 14 skipped. arm64, not amd64.
2026-12-24: Part 2 Task 2 built: product-list.ts (paged list, counts, findPiece). Reported runs: web unit 2217, integration 1031. With 1,000 products every read took 42 ms or less at best. Decided: the Waiting chip means waiting prices, not waiting offers (Approvals shows those); a row says when the waiting price is the person's own request.
2026-12-24: Part 1b's app image (fcccb0b) built and started; migrate, seed, sharp and smoke 8 of 8 passed. Part 1b is ready for the owner to push, after Part 1.
2026-12-24: Part 2 follow-ups of Tasks 1 and 2 done: create and copy record the person; touchProduct records one product's price, offer, stock and piece changes and approvals without raising the version; waitingMine on list rows; once() answers limited to JSON. Reported runs: web unit 2217, integration 1039. Side effect: the sitemap's last-changed date now follows these changes too.
2026-12-24: Opus review of Part 2 Task 2 and the who-changed-it records: ready with fixes, nothing critical. High: the category filter refused the real shop categories (their ids are not standard UUIDs; test ones were). Medium: on-offer reads too heavy for a shop-wide sale; a scanned code could pick an archived piece over a live product; approving a Manager's whole price review would bury the list. Decided: approving requests for several products together does not move them up 'Recently changed'; approving for one product does. No price rule changed and no way found for an Editor to see a waiting price.
2026-12-24: The Opus review's fixes to Part 2 Task 2 are in (fac7189): integration 1061 passed. With 3,000 products of 5 sizes all on offer: list 12 ms, On offer 225 ms, counts 252 ms.
2026-12-24: Part 2 Task 3 built: the new Products list (modules/products/list) and the lint rule that keeps modules apart. Reported runs: web unit 2265, product integration tests 309, browser 220 passed. The sort is remembered in a cookie so the first drawing is already in order. When only archived products match, Add it is not offered, because the code is taken. Left for later tasks: Back to products keeps the search, a scanned piece is marked (Task 6); Add it fills in the code (Task 9).
2026-12-24: Review of Part 2 Task 3 (list screen): not ready. High: an old copy of the list could hide new or changed products; typing while a filter loads undid the filter; an offline search could say 'No products yet'. All being fixed. Decided: phone rows follow the approved mock, not the spec's text: no category, the stamp beside the code.
2026-12-24: Part 2 Task 4 built: product-fields.ts (one field at a time, conflicts by the value the person started from, names from History), openAdminSave (answers instead of redirecting), Undo archive for 60 seconds, a copy once per tap. Reported runs: web unit 2282, integration 1096. A Manager may undo an archive, as they may archive and publish; an Editor may not. To add after its review: silver purity and finish saved as one; an unfinished sign-in answered as signed out; an index for History by product; archive says how many waiting prices it set aside.
2026-12-24: Opus review of Part 2 Task 4: ready with fixes; nothing critical, no access hole, no price rule changed. High: after a field save the screen could believe it had seen a colleague's change to sizes, photos or charges, and a later save could undo that change. The answer now has to say what else changed, and the page keeps its old version for everything else until it reloads that part. Decided: an undone archive keeps the product's old go-live date.
2026-12-24: The Claude usage limit stopped the three agents around 04:00. It reset at 04:10, but the work was resumed only at about 12:25. Nothing was lost. An hourly check in the session now resumes the work after a limit.
2026-12-24: Part 2 Task 5 built: modules/products/saves (saves as you type, retries, keeps changes on the device while offline or signed out, only for the same person). Sign-out clears kept changes; signed-in screens remove other people's. Reported runs: web unit 2370 of 2371, one unrelated timeout (bulk-table) under heavy load that passed alone; to confirm in the combined run. Decided: each field save says whose page sent it, and the server refuses it under another person's sign-in.
2026-12-24: Opus review of Part 2 Task 5 (saving engine): not ready. No way found to save one person's change under another's name. High: an older offline text could overwrite a newer one of the same person; a colleague's change could count as seen; typing before kept changes load could lose them; one stuck save could block everything, even signing out. Decided: field saves go to their own POST address with the same gate, an origin check and a 20 second limit, instead of a server action.
2026-12-24: Part 2 Task 3 fixes are in: the list is always fresh on a new visit and re-read on Back, filters and typing no longer undo each other, honest offline words, phone rows 65 px (81 px with a third line), rows safe in Safari (the old way really did let one row's link cover another). Reported runs in the copy: web unit 2308, browser 220 on phone and computer, WebKit list tests 8 of 8. Prices use normal digit widths except in the computer's columns, as the look spec says. One slow price table test got a longer limit.
2026-12-24: Part 2 Task 4 fixes are in: a field save says what colleagues changed elsewhere (sizes, photos, pieces, charges, setup, state); silver saves as one choice; a page left open by another person saves nothing; an undone archive keeps its go-live date and says why if it stays a draft; archiving counts what it set aside; migration 0011 (index for a product's History). Reported runs in the copy: db 77, web unit 2286, integration 1131, all passed.
2026-12-24: Part 2 Task 5 fixes are in: a conflict always asks before replacing text, even your own from another device; fields wait until kept changes have loaded; saves go to POST /api/admin/products/field with a 20 second limit; sign-out clears the device only once it has happened, and offline it says it needs a connection; a line on every admin screen says when changes wait for a product that is not open. Reported runs: web unit 2486, field-save integration 70, all passed. Older iPhones that leave out the Sec-Fetch-Site header are accepted when the Origin is right.
2026-12-24: Part 2 Task 3, last fixes: Back to products returns to the same search, filters, rows and place; tapping Products while a chip loads starts the list afresh; Show 50 more waits while the pages are read again; the first page is read again on every Back. Checks in the main tree: web unit 2499 passed, typecheck, eslint and the three lints exit 0. Browser tests ran in the copy only: 62 passed. The whole database suite on 3ba46cd, in two halves: 1130 of 1131 passed; the one failure was a test that needs an empty silver table, after the field-save tests had left rows. Those tests now clean up; the two files pass in the order that failed (178).
2026-12-24: Part 2, findings of the Opus re-check of saving, all fixed: a person's own change on another device now counts as unseen until the page shows it, so an old size table is refused; a double tap on Sign out no longer stops saving; an earlier kept text survives a save already on its way; the status says Loading until kept changes are in; an ended sign-in stays said until a save gets through; a one-minute, one-time cookie replaces ?signedOut=1, so a link cannot remove waiting changes; kept changes are sent with the version they were typed against. Checks: web unit 2531, integration for products, fields, stock and publishing 274, typecheck, eslint and three lints pass. Known and accepted for now: if the device's storage takes over 3 seconds and the same field clashes with someone else in that time, the earlier kept text is lost.
2026-12-24: The whole database suite on 1090709: 1135 of 1135 passed, in two halves.
2026-12-24: Part 2 Task 6a: /admin/products/[id] is now one page that saves as you type: header with the save line, jump strip on phones, Basics, More details, and short Photos, Sizes and stock, Price, and Check and publish sections that link to today's step pages until Tasks 7 and 8. Are the pieces different? and the way the price is set ask first. Looked at in light and dark, 390 and 1280 px. Checks on the combined code: web unit 2565, typecheck, eslint, three lints pass. Browser tests ran in the copy, before the saving fixes were added: 274 passed. Not covered yet: a server test of the setup action (6b).
2026-12-24: Part 2, server halves of Tasks 7 and 9 built: saveStockTable (one Save for the size table, a refused row leaves the others, a refused price keeps its row's stock) and quickAdd, careFromLast, codeTaken (a draft with sizes, stock and prices, all or nothing, never published). Prices go only through the existing savePriceIn. Reported runs: web unit 2571, integration for stock, prices, quick add, products, offers and price review 383, all passed; the tests were written with the code, not seen failing first, except the savepoint one. Decided: a row whose new weight clears a price is refused whole when its new price is refused; an ended sign-in must not lose what was typed. Both go in after the Opus review.
2026-12-24: Opus review of the size table, Quick add and the saving fixes: no price, role or all-or-nothing fault. Fixed in 80dde42: a change kept by another tab can no longer make this page count a colleague's edits as seen; a replayed older answer no longer lowers what must be on screen; a size row whose new weight would remove its price is refused whole when the new price is refused; row messages no longer contradict themselves; an ended sign-in or another person's is answered, not redirected, so nothing typed is lost. Reported runs in the copy: integration for stock, quick add, fields, products, prices and offers 442 passed; web unit 2584 passed and 5 failed on a very busy computer: one real (a rule about action files, fixed), four on timing that passed when run alone. The whole unit set is being run again.
2026-12-24: Part 2 Task 10, the preview's server side: /admin/preview/products/[id] and its inner frame draw a product as the shop would, whatever its state, from a read of their own; the shop's reads stay published only. Never cached or indexed; only the inner frame may be framed, and only by this site; waiting prices only for roles that may see prices. The shop's product page body moved to components/product/product-page-view.tsx, shared by both, same content and stylesheet. Reported runs: web unit 2609, integration for preview, catalog and photos 107, headers seen on a production build. Not run yet on it: the browser suite. Noted for the owner: the public product page sends the exact number in stock to the browser, as before; a cap would be a shop change.
2026-12-24: The whole web unit set on 80dde42: 2589 of 2589 passed.
2026-12-24: Part 2 Task 6b, commit 189ab96: sheets for two values of one field (yours and theirs side by side, differing words underlined, Keep mine, Use theirs, Copy mine), for a sign-in that ended, and for a product that was published or archived meanwhile; a question before leaving only when something would really be lost. No charge amounts of the product are sent to the page any more. Checks on the combined code: web unit 2658, integration for the setup action and product fields 83, typecheck, eslint and three lints pass. In the copy: the new browser tests 26 of 26 on phone and computer, 13 of 13 in WebKit; 3 accessibility tests timed out on a busy computer and passed when run alone. Not tried on a real iPhone.
2026-12-24: Opus review of the product page (Task 6): ready with fixes; no way found for a role to change a price it may not, and no silent overwrite. Two high: choosing another silver type keeps the product's own charges, though the page says they are removed and the older form removes them; Sign out deletes unsaved changes kept on the device without asking. Decided: the older form's rule for the charges is restored, nothing new; Sign out asks first when something is unsaved. The medium and low points are fixed too, some of them after the size and price sections are in, because they touch the same files.
2026-12-24: Part 2 Task 10, review fixes, commit 505241c: a preview with waiting prices and offers now asks approval's own test for each one, so it shows only what approving would do; it says whether customers see the product now and what else stops publishing; the preview keeps the shop's look when the admin is dark; nothing in it can be tapped before it can stop links. Parts of the approval, offer and publishing code were moved so that both use one copy; meant to behave exactly as before, Opus re-check started. Checks on the combined code: web unit 2665, integration for preview, catalog, prices, offers, price review and publishing 304, typecheck, eslint, three lints. In the copy: shop browser specs and the new preview spec 215 passed, 14 skipped. Seen on the way: the committed pictures in sdd/redesign/part-3 look older than the phone breadcrumb's wrapping; to be looked at in Task 14.
2026-12-24: Opus re-check of 505241c: ready. The old and new approval, offer and go-live checks gave identical results on 12,000 random cases, run side by side with a stand-in for the database; the rest was read. Three low points go to Task 11: refusal screens inside the frame have live links; two comments to correct (what counts as waiting; waiting silver rate and charge requests are not simulated).
2026-12-24: Owner pushed admin-1-foundation (0fb89f2) and says the 'before' page speed command was run; figures not shared yet. No pull request yet. The first try of the command failed because <PROJECT_ID> was most likely left as written (the shell reads < as a file); the project ID is argiva.
2026-12-24: Part 2, review fixes, commit 1bb5b33: a new silver type removes the product's own charges again, as the older form does (field save and price-method switch); Sign out asks before it deletes unsaved changes; the section strip adds no history step; both sides of a clash always read differently; a number that cannot be read counts as not saved. Checks: web unit 2689 (a first run had 3 timeouts on a busy computer; those files passed twice alone and the whole set passed after), integration 230, typecheck, eslint, three lints. In the copy: whole integration 1242 passed, 1 failed (owner-command), which passes here; browser 66 passed.
2026-12-24: Part 2 Task 7a, commit a32380a: the size table with one Save, the piece table and the price section are on the product page; refused rows keep what was typed; leaving and Sign out ask about typed rows and prices. Decided: counted products take prices only in the size table; phone rows are always open; piece actions are plain buttons; a price clash shows at the row, not in a sheet; no "Clear price" button for the Owner, as the server has none. Offers, own charges and per-piece charges stay on the old price step for now, so it does not redirect yet. Checks on the combined code: web unit 2714 (one test had to be pointed at the right fold-out), integration for the size table, setup, fields and prices 231, typecheck, eslint, three lints. In the copy: admin and accessibility browser tests 378 passed, 6 failed, of which 4 were fixed or passed again; 2 left: the list of checked screens lacks the two preview addresses (from Task 10), being fixed.
2026-12-24: Part 2 Task 11, commit 0bc2f67: Preview on the product page (computer header; the phone gets it with the ready bar) opens one tab inside the tap, waits for the save, then shows the shop's page under a band that says who sees it, what is missing and why it cannot go live; Page or In a list, Phone or Computer, Waiting prices for those who may see prices; it reads again only when the person comes back; signed out, refused, not found, offline and slow each have their words. Decided: when a waiting price is gone the band says "Showing approved prices now.", as the server does not tell approved from sent back. Checks on the combined code: web unit 2758, integration for the preview 35, typecheck, eslint, three lints. In the copy: preview, product page and shop product browser specs 61 passed, 14 skipped, 1 timeout on a busy computer that passed alone. Not tried: Safari and iPhone.
2026-12-24: Opus review of 1bb5b33 and a32380a: ready with fixes; roles, the own-charges rule and the repeat of a lost Save are right. Important: 1) after a row's stock is saved and its price refused, a colleague's later change to that row is overwritten without a word; 2) on a product priced from the weight, a new weight clears the saved price while the box still shows it; 3) a Manager who rewrites the current price in another form withdraws their own waiting request while the page says it was sent. Decided for 2: what the price box shows is what is saved, with a hint to check it when the weight changes. Also: size prices reaching a piece whose own price was refused, drafts that never clear, Add pieces stuck on an out-of-date page, Sign out when the device answers late. Not in use yet: nothing of this is pushed.
2026-12-24: Part 2, review fixes, commit bfcb81c. All 9 findings on sizes and prices: a colleague's change after a half-refused row is noticed; a new weight sends the price shown in the box, with "The weight changed. Check the price."; the same price written another way is not sent, so no waiting request is withdrawn by it; typed text that can no longer be saved is listed under "Not saved" with Discard. "Keep mine" now keeps only what the person typed. And the last page findings: saving goes on after a product was published or restored; the page stays when an awaited save comes back refused; notes are read out; Back works after a refresh and in a new tab; an ended sign-in no longer throws away what was typed in a save (the dead cookie stays until the next sign-in; who is let in is unchanged). Checks on the combined code: web unit 2793, integration for sign-in, size table, setup and fields 259, typecheck, eslint, three lints. In the copies: browser 40 and 72 passed. Not tried: the "Not saved" list and the sign-out words in a real browser. Opus re-check started.
2026-12-24: Opus re-check of bfcb81c: ready with fixes. Who is let in is unchanged; no kept change can go to a live product unasked. High: a new weight sent by a page that has not seen a colleague's new price clears that price and answers "saved". Also: a renewed cookie of someone still waiting for their code makes the page redraw and loses typed rows; a row whose weight box became locked can never be saved. Being fixed. Two older server rules are asked of the owner, not changed: a size's price taking a piece that has its own request waiting, and an Editor's new weight dropping a Manager's waiting request.
2026-12-24: Part 2 Task 7b, commit d901d09: photos on the product page (Take photo, Choose, progress per photo, order by drag or buttons, description, Replace, Remove, the photo guide) and each piece's photos in its row; /photos and /sizes lead to their sections. Differs from the spec: HEIC is refused, as the server cannot read it; Remove still asks first and has no Undo, as the server deletes the files; the server gives no time for "Wait 4 minutes". Found while combining and fixed: a typed photo description would have been listed as a price that can no longer be saved. Checks on the combined code: web unit 2812, typecheck, eslint, three lints; no server code changed. In the copy: browser runs of the photo, product, mode and accessibility specs, every failure fixed and passed on a second run except the list of checked screens, which is already fixed on this branch. Not tried: a real phone camera, Safari, dragging with a real mouse. Needs a review with Task 8.
2026-12-24: fixes of the Opus re-check, commit 0d3e929: a new weight is refused when the size's price changed since the person looked; no cookie is set while someone still waits for their code or a password change, so their typing stays; a typed weight whose box became locked goes back to the saved one and the row says why; typing for counted stock on a product that is now one-off pieces is listed under "Not saved"; "Someone else removed this size. Saving adds it again."; the leaving sheet waits when a request was withdrawn. The older save of sizes had the same hole and no screen used it any more (/sizes now leads to the page), so its two actions were removed. Checks: web unit 2828, integration for sign-in, size table, Quick add and setup 204, typecheck, eslint, three lints; in the copy, the size and product page browser specs 44 passed.
2026-12-24: last Opus look at 0d3e929: the sign-in part is ready and the new-weight gap is closed for every role; one gap of the same kind left, an Owner's untick of a size a colleague has just priced; fixed (a0d59df) on the page and the server, tests seen failing first; size table integration 67.
2026-12-24: Part 2 Task 8, commit 4f72019: the bar at the foot of the product page says what is missing (each a link to its field), or offers Publish, or says since when it is live; Preview is in it on the phone; the menu has Unpublish, Copy product and Archive; Publish and Archive show Undo for 10 seconds; typed prices, rows, photos and descriptions are asked about first; /check leads there; refusal messages name the sections of the page. Decided: Preview is not repeated in the menu; no Publish button while something is missing; "Bring back as a draft" is in the bar. The server's publishing, archiving and copying rules are unchanged; the actions now also return the new version. Found while combining: the "not saved" sheet knew nothing of photos; fixed with a test. Checks on the combined code: web unit 2844, integration for products, publishing and preview 306, typecheck, eslint, three lints. In the copy: 12 browser specs, all failures explained and passed again. Its tests were written after the code, against the rule.
2026-12-24: both agents were stopped by the usage limit in the evening; resumed at 22:44 with nothing lost.
2026-12-24: first whole browser run on the combined code (Tasks 1 to 8): 565 passed, 16 skipped, 10 failed. 8 used the old check step page, which is now the bar; 1 measured a "?" button half under the bar at one scroll place; 1 (shop) found its product pushed out of a row of four by products other tests publish. The tests are corrected; no fault in the shop or admin found by them.
2026-12-24: Opus review of 7b and 8: ready with fixes. Server rules hold: no way to publish twice, late on the server, for another product or by a role that may not. In the browser: a change typed while Publish asks the server is passed over; "Save prices" then publish has no time limit; newer words of a photo description are dropped; a piece's failed photo becomes invisible when the product goes live; a failed Undo takes the Undo away; a copy whose answer was lost can be made twice. Being fixed. Older rule asked of the owner: Publish can put a price live that the publisher never saw.
2026-12-24: the corrected browser tests pass: in the first rerun of the six files 114 passed and 4 failed (admin-frame only: "Offers and charges" is at the end of More details, and a link is fetched in advance only once on screen, so the test now scrolls to it); admin-frame then 30 of 30. The whole suite is run again once Quick add and the review fixes are in.
2026-12-24: the whole database suite on the combined code (Tasks 1 to 8), in two halves: 1,275 passed, 5 failed, all in one file that still expected "step 4, Price" where the message now says "Offers and charges". The test is corrected and its 8 pass.
2026-12-24: owner said yes to the three older price rules: A) a size's price skips a piece with its own request waiting; B) a new weight is refused while a price request for that size waits, for those who may not clear prices; C) Publish is refused when a price is not the one on the publisher's screen. Not built yet. Also checked: Part 1 is merged (PR 20) and on staging. The session building Part 2 closed; its unfinished work is in the copies fix6 and fix7.
2026-12-25: Part 1b (Reset authenticator also replaces the password) merged by the owner, PR 21; CI on main running. The owner skips the staging checks for now. The unfinished Part 2 work is backed up as two patches in the Part 2 ledger folder.
2026-12-25: 'before' page speeds from the owner: sign-in 14 loads, median 0.15 s, slowest 0.62 s; code 1 load, 0.44 s; no loads of Today, Products or Prices, so those have no before figure (runbook section 19). Cloud Run cost reported as Rs 0; check again about 2027-01-01.
2026-12-25: Part 2 taken over by a new session after the last one closed at 23:14. The fixes from the review of 7b and 8 (M1 to M6, L1 to L5, L7, L8, L10) and Quick add (Task 9) finished their browser tests (56 passed with 2 skipped, and 28 passed) and are combined. Undo of publish now works in the message Quick add leaves on the list; it reuses the product page's Undo message. A test edit the fix agent had dropped by mistake (closing the refused-file message) is back.
2026-12-25: Part 1b (PR 21): CI on main and the staging deploy passed (runs 51644340433, 51647925594).
2026-12-25: price rules A, B and C, commit 8eabb26. A size's price skips a piece whose own request waits, also when the piece is put back; those who may not clear prices cannot change a weight while the size's price waits; Publish is refused when a price is not the one seen. The Opus review of these and Quick add said ready with fixes (three high, all in Quick add: a lost answer followed by an edit made a second product; Back during a save did not stop it going live; a lost Publish answer said "Saved as a draft"); all 8 findings are fixed, each with a test except the drafts mark set by the size table. Checks: whole unit suite 2,901 passed and 5 failed (2 expected values, corrected; 3 timeouts on a busy computer, which pass alone); six related database files 274 of 275, the one old test rewritten to rule A, then 50 of 50 in its file; types, eslint and three lints clean. Not yet: browser tests of this commit, Opus re-check. The whole database suite on the commit before (fdc5fd9): 1,280 passed.
2026-12-25: Opus re-check of 8eabb26: ready with fixes; fixed in d57ae08. High: right after the Owner's own price save, Publish took the whole redrawn page as seen, a colleague's new price too. Now every price must be one that was on the screen, one the person saved (by amount), or a size's known price taken by a piece without one; else the server refuses. This also ends the false "price changed" after adding pieces, and a 3-second wait that could come back. Quick add: a photo whose answer is lost on trying again is not sent twice; late suggestions fill no box during a save; the button in More details keeps the keyboard's place. Not changed, asked of the owner: unticking a size still drops its waiting request. Browser test admin-frame "after five idle minutes": the test began holding requests after the clock jump, so a renewed preload could slip through (seen in a recording); it now holds first, 18 of 18 under the same load. Checks: web unit 2,915 passed, types and lints clean; browser on the commit before: 32 passed with 2 skipped, 89 passed with that 1 failed, and the shared setting 1 passed.
2026-12-25: third Opus look at the price check: ready with fixes; fixed in 5067075. The person's own price was matched by its amount before GST only, so the same amount saved again by someone else with other GST could go live unseen; now the version that save gave must match too, and a database test ties the page's count to the server's. A size taken away meanwhile no longer costs 3 seconds at every Publish. For the owner to know: if GST is switched on elsewhere just before the Owner's own save, that save counts as theirs though the page had not shown the GST. Checks: products unit 551, size table database tests 67, types, eslint; browser on f40ceb3: 32 passed, 2 skipped (Quick add, bar, publishing, photos). The browser specs have not run on 5067075 itself.
2026-12-25: Part 2 Task 12a, commit c158f3e: Practice has a desk of its own (practice-desk.ts and its parts), so the new product screens can run on practice data; no screen uses it yet. It follows the server's answers and words, has price rules A, B and C, acts once per token, keeps photos in the browser and calls no server action. Rules read by both sides moved unchanged from the server to lib (field values, Quick add's sizes and prices, size table rows). Differs from the server: no History, always online, sent tokens are remembered only while the page is open. Checks on the combined code: web unit 2,939, whole database suite 1,285, types, eslint, lints. Browser on f40ceb3: 32 passed with 2 skipped, and 78 passed, with the corrected frame test.
2026-12-25: Part 2 Task 13, A16, commit 401af29: public photo files are now sent as private, so only a browser that already showed a photo may keep it, for up to an hour; the server refuses it at once after unpublishing. The test was seen failing first. No cost: the Cloudflare Worker never cached them.
2026-12-25: Part 2 Task 12b, commit 4fda6b3: Practice shows the real product list, Quick add, product page and preview on practice data, through one small part that gives the screens their addresses (modules/products/nav.tsx; practice places come after "#", so none leads to a real product). The practice preview opens in a new tab at /admin/playground/preview/products/<id>, for the same people as Practice; only its inner page may be framed, by this site, as for the real preview. Differs from the real screens: the list is not paged, no shop header or related products in the preview. Gap: offers cannot be practised, as the link was hidden; the rule that every feature is tryable in Practice decides it, so the offers page comes back with 12c. Checks on the combined code: web unit 2,932, product list database tests 47, types, eslint. In the copy: browser playground and screens 30 passed; a wider run had 4 failures in its own new screen walk, corrected, then 16 of 16.
