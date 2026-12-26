# argiva documentation

Start here to find any document in the project. When a new document is added, list it here too.

## Getting started

| Document | Read it when |
| --- | --- |
| [Project README](../README.md) | You want to know what's in the repo and how to start the site locally |
| [Setup guide](setup.md) | You're doing the one-time setup: tools, GitHub, Google Cloud, Neon, GitHub settings, the sign-in secret, Google sign-in, the first Owner and [photo storage (Cloudflare R2)](setup.md#9-photo-storage-cloudflare-r2-optional), the [domain and Cloudflare Worker](setup.md#10-domain-and-cloudflare), [email](setup.md#11-email-zoho-mail), [staying on free plans](setup.md#12-staying-free) and [being found on Google](setup.md#14-be-found-on-google-before-opening) |
| [Runbook](runbook.md) | Day-to-day work: local development, configuration, deploying, rollback, troubleshooting, costs, [admin accounts, lockouts and resets](runbook.md#10-admin-accounts-and-sign-in), [products, stock and price approvals](runbook.md#11-products-stock-and-prices), [photos, publishing and storage problems](runbook.md#photos-and-publishing), [the Cloudflare Worker and its shared secret](runbook.md#12-cloudflare-worker-and-shared-secret), [email problems](runbook.md#13-email), [changing prices, offers and history](runbook.md#15-changing-prices-offers-and-history), [the shop's look, WhatsApp and samples](runbook.md#16-the-shops-look-whatsapp-and-samples), [home page words and pictures, search and known limits](runbook.md#17-home-page-words-and-pictures-search-and-known-limits), [the product page](runbook.md#18-the-product-page), [admin page speed](runbook.md#19-admin-page-speed), the staging checks after admin redesign [Part 1](runbook.md#20-staging-check-after-admin-redesign-part-1) [Part 2](runbook.md#21-staging-check-after-admin-redesign-part-2) and [Part 3](runbook.md#22-staging-check-after-admin-redesign-part-3) |

## Product and design

| Document | What it covers |
| --- | --- |
| [PRODUCT.md](../PRODUCT.md) | Who the site is for, and what it must do |
| [DESIGN.md](../DESIGN.md) | The design system: tokens, type, colour, motion, themes |
| [Imagery rules](design/imagery.md) | How product photos are shot, cropped and shown, and which stored size each screen loads |
| [Looks](looks.md) | Changing the shop's style, for example for a festival |
| [Photo guide](photo-guide.md) | You are taking jewellery photos with a phone |
| [Brand content](brand-content.md) | All site copy and policies (the source of truth) |

## Audits

| Document | What it covers |
| --- | --- |
| [Project audit, 25 November 2026](audit/2026-11-25-project-audit.md) | State of Phases 1 to 4, defects found and ways forward |

## Decisions and plans

| Document | What it covers |
| --- | --- |
| [Decision summary](decisions.md) | One-line summary of every decision so far |
| [ADR index](adr/README.md) | Architecture Decision Records: one file per decision, with context and options |
| [Build roadmap](plans/README.md) | All phases, what each delivers, and what each needs from the owner |
| [Phase 1 plan: design system](plans/2026-10-31-phase-1-design-system.md) | Task-by-task plan for Phase 1 |
| [Phase 2 plan: foundations](plans/2026-10-31-phase-2-foundations.md) | Task-by-task plan for Phase 2 |
| [Phase 3 plan: domain core](plans/2026-11-02-phase-3-domain-core.md) | Task-by-task plan for Phase 3 |
| [Phase 4 plan: storefront](plans/2026-11-12-phase-4-storefront.md) | Task-by-task plan for Phase 4 |
| [Storefront stabilisation design](superpowers/specs/2026-11-26-stabilisation-design.md) | What the 26 November stabilisation work changes, and why |
| [Storefront stabilisation plan](superpowers/plans/2026-11-26-stabilisation.md) | Task-by-task plan for that work |
| [Pricing and dashboard requirements](superpowers/specs/2026-11-27-admin-pricing-overview.md) | The owner's agreed pricing, product and dashboard requirements, in four stages |
| [Stage 1 design: pricing, sign-in and playground](superpowers/specs/2026-11-27-stage1-pricing-signin-design.md) | What stage 1 builds, and why |
| [Stage 2 design: products, stock and photos](superpowers/specs/2026-12-08-stage2-products-stock-design.md) | What stage 2 builds in two parts: 2a and 2b (both built, awaiting the owner's commit) |
| [Domain and Cloudflare design](superpowers/specs/2026-12-09-domain-cloudflare-forwarding-design.md) | How the domain reaches Cloud Run through a Cloudflare Worker, and why |
| [Domain and Cloudflare plan](superpowers/plans/2026-12-09-domain-cloudflare-forwarding.md) | Task-by-task plan for that work |
| [Stage 1 plan](superpowers/plans/2026-11-27-stage1-pricing-signin.md) | Task-by-task plan for stage 1 |
| [Stage 2a plan](superpowers/plans/2026-12-08-stage2a-products-stock-prices.md) | Task-by-task plan for products, stock and prices |
| [Redesign design](superpowers/specs/2026-12-11-redesign-design.md) | The new shop: look, pages, taps, and the order of work |
| [Redesign part 1 plan](superpowers/plans/2026-12-11-redesign-1-groundwork.md) | Task-by-task plan for the groundwork |
| [Redesign part 2 plan](superpowers/plans/2026-12-11-redesign-2-home-listing-search.md) | Task-by-task plan for home, listings and search |
| [Redesign part 3 plan](superpowers/plans/2026-12-12-redesign-3-product-page.md) | Task-by-task plan for the product page |
| [Stage 2b plan](superpowers/plans/2026-12-08-stage2b-photos-publishing.md) | Task-by-task plan for photos, publishing and the guide |
| [Admin redesign design](superpowers/specs/2026-12-23-admin-redesign-design.md) | The new admin: frame, look, and its five parts |
| [Admin redesign part 1 plan](superpowers/plans/2026-12-23-admin-1-foundation.md) | Task-by-task plan for the foundation |
| [Admin redesign part 2 plan](superpowers/plans/2026-12-24-admin-2-products.md) | Task-by-task plan for the product screens (design: section 4 of the admin redesign design) |
| [Admin redesign part 3 plan](superpowers/plans/2026-12-26-admin-3-prices.md) | Task-by-task plan for Prices, offers from the list and batch approval |

### Architecture Decision Records

| # | Decision |
| --- | --- |
| [0001](adr/0001-domain-registrar-dns.md) | Domain, registrar and DNS |
| [0002](adr/0002-email.md) | Email |
| [0003](adr/0003-cloud-hosting.md) | Cloud hosting |
| [0004](adr/0004-tech-stack.md) | Tech stack |
| [0005](adr/0005-payments-currency.md) | Payments and currency |
| [0006](adr/0006-catalog-variant-model.md) | Catalog and variant model |
| [0007](adr/0007-pricing-modes-order-snapshot.md) | Pricing modes and order price snapshot |
| [0008](adr/0008-admin-rbac-maker-checker.md) | Admin roles and maker-checker approval |
| [0009](adr/0009-legal-policy-pages.md) | Legal and policy pages |
| [0010](adr/0010-design-tooling.md) | Design tooling |
| [0011](adr/0011-design-direction-themes.md) | Design direction and themes |
| [0012](adr/0012-config-driven.md) | Config-driven code (no hard-coded values) |
| [0013](adr/0013-domain-core-architecture.md) | Domain core architecture and pure business logic |
| [0014](adr/0014-storefront-architecture.md) | Proposed storefront architecture and draft policy rendering |
| [0015](adr/0015-migrations-and-browser-tests.md) | Database migrations on deploy and real-browser tests |
| [0016](adr/0016-pricing-module-and-approval.md) | Pricing module, silver categories and price approval |
| [0017](adr/0017-admin-sign-in.md) | Admin sign-in, access control and audit log |
| [0018](adr/0018-product-and-stock-model.md) | Products, stock and saved prices |
| [0019](adr/0019-photo-storage-and-publishing.md) | Photo storage and publishing |
| [0020](adr/0020-cloudflare-worker-in-front-of-cloud-run.md) | Cloudflare Worker in front of Cloud Run |
| [0021](adr/0021-price-changes-offers-and-history.md) | Price changes, offers and history |
| [0022](adr/0022-shop-core-and-looks.md) | Shop core and swappable looks |
| [0023](adr/0023-search-and-filters.md) | Search by similarity, and filters in the address |
| [0024](adr/0024-product-page.md) | The product page: two database waits, one add-to-bag rule, no sample photos in public previews |
| [0025](adr/0025-admin-frame-and-look.md) | The admin's frame and look, light page reads, and start-up CPU boost |
| [0026](adr/0026-product-screens-and-preview.md) | Product screens: autosave per field, publish only seen prices, the preview frame, one desk for real and practice |
| [0027](adr/0027-price-batches.md) | Price batches: a Manager's rate and prices are decided together |

## Apps and packages

| README | What it is |
| --- | --- |
| [apps/web](../apps/web/README.md) | The website (Next.js): shop and admin |
| [Prices screens](../apps/web/src/modules/prices/README.md) | Rate change, Change many and Offers: files, rules and known limits |
| [apps/edge](../apps/edge/README.md) | The Cloudflare Worker that forwards the domain to the website |
| [apps/ui-preview](../apps/ui-preview/README.md) | Preview page for the design system |
| [packages/ui](../packages/ui/README.md) | Shared React components, themes and fonts |
| [packages/design-tokens](../packages/design-tokens/README.md) | Colours, type and spacing for each theme |
| [packages/config](../packages/config/README.md) | Typed settings (the only code that reads environment variables) |
| [packages/db](../packages/db/README.md) | PostgreSQL schema, Drizzle ORM models and migrations |
| [packages/pricing](../packages/pricing/README.md) | Admin pricing rules, with worked examples |
| [packages/domain](../packages/domain/README.md) | Pure business logic: admin permissions, product, stock and price rules, composition labelling, older shop pricing, stock reservations |

## Project state (for the build assistant)

| File | What it is |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | Instructions for AI coding assistants working in this repo |
| [sdd/state.json](../sdd/state.json) | Current phase and step, decisions, open questions for the owner |
| `sdd/*.md` | Progress log for each phase |
