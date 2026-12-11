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
