# ARGIVA build roadmap

One ordered list of what is built and what is left, as of 10 December 2026. Each step ends with a check by the owner before the next one starts. A detailed plan is written at the **start** of each step.

Live progress: [sdd/state.json](../../sdd/state.json). Decisions: [docs/decisions.md](../decisions.md). Product and design guides: [PRODUCT.md](../../PRODUCT.md), [DESIGN.md](../../DESIGN.md).

## Why there are phases and stages

The work was first planned as Phases 1 to 8. Between 25 and 27 November 2026 the owner changed the order:

1. An [audit](../audit/2026-11-25-project-audit.md) found faults in the shop and gaps in the data model. The owner chose to fix these before checkout.
2. The owner set new pricing rules and asked for a dashboard.
3. The owner chose to build this in four **stages**: pricing and the practice area first.

The stages bring part of Phase 6 (admin) forward and finish most of what Phase 4 (shop) left open. Phase 5 (checkout) follows Stage 4, because checkout needs final prices and real stock. Where the [agreed requirements](../superpowers/specs/2026-11-27-admin-pricing-overview.md) differ from older records, they are newer and apply.

## Rules for every step

- Write the test first, watch it fail, then write the code (test-driven development).
- The agent never runs `git commit` or `git push`. The owner reviews and commits.
- Save progress to `sdd/state.json` after every task.
- Never invent prices, legal facts or tax rules. Use `TODO(owner)` placeholders and list them.
- UI code uses only `--argiva-*` design variables, never raw colour codes.
- Every screen is checked on phone, tablet and desktop, with the accessibility checker (axe), the design-quality checker (Impeccable) and Lighthouse.
- Every new admin feature can be tried in the practice area, in the same release.
- The shop must keep working after every step. **Do not launch before Stage 4**, and not before Phase 8 is signed off.
- The last task of every step is documentation, and the step isn't done until it's finished: [README.md](../../README.md), [setup guide](../setup.md), [runbook](../runbook.md), a README for each new app or package, ADRs and [the docs index](../README.md).

## Done

| Step | What it delivered | Plan |
|---|---|---|
| Phase 0, discovery | Decisions, recorded as ADRs | [Decisions](../decisions.md) |
| Phase 1, design system | Themes and shared screen components | [Plan](2026-10-31-phase-1-design-system.md) |
| Phase 2, foundations | App, tooling, CI, staging setup | [Plan](2026-10-31-phase-2-foundations.md) |
| Phase 3, domain core | Database, composition labels, first pricing code. Gaps are picked up in Stages 1 to 4 and Phase 5 | [Plan](2026-11-02-phase-3-domain-core.md) |
| Phase 4, storefront | Shop pages, cart, search, draft policies, SEO. Gaps are picked up in Stages 2 and 4 | [Plan](2026-11-12-phase-4-storefront.md) |
| Domain route (Cloudflare) | A Cloudflare Worker forwards the domain to Cloud Run; the site refuses requests that skip it (live on staging; the main domain shows a coming-soon page until the shop opens) | [Plan](../superpowers/plans/2026-12-09-domain-cloudflare-forwarding.md), [ADR 0020](../adr/0020-cloudflare-worker-in-front-of-cloud-run.md) |
| Email and production readiness, shop closed | Zoho mailbox (free), coming-soon page at argivasilvers.com, GitHub security settings, daily site check, costs kept to free limits. Left for just before opening: the production release and backups | [Design](../superpowers/specs/2026-12-10-production-readiness-design.md) |
| Stabilisation | Faults from the audit fixed, database updates on deploy, browser tests. Committed, not yet released | [Plan](../superpowers/plans/2026-11-26-stabilisation.md) |

## Left to do, in order

Items marked **(placement proposed)** were agreed earlier but had no step. Move them if you prefer.

| # | Step | What gets built | Done when | Needs from owner |
|---|---|---|---|---|
| 1 | **Release stabilisation and Stage 1** | Stage 1 is built: pricing module, sign-in and roles, silver categories and charges, approvals, practice area, first guide ([plan](../superpowers/plans/2026-11-27-stage1-pricing-signin.md)). Left: commit, merge, deploy | CI is green, staging runs the new version, the first Owner can sign in | Commit and push; [setup guide](../setup.md) cloud steps, including the sign-in secret; remove `config.env` from the public repository |
| 2a | **Stage 2a, products, stock and prices** | **Built, awaiting release** ([plan](../superpowers/plans/2026-12-08-stage2a-products-stock-prices.md)): products, sizes, pieces, stock, price approval, size, occasion and style lists, shipping weight, dimensions, return eligibility, low stock, practice and guide steps | The owner can enter a real product with its prices and stock from a phone, on staging | Commit and push; no new setup ([ADR 0018](../adr/0018-product-and-stock-model.md) has one open question) |
| 2b | **Stage 2b, photos and publishing** | **Built, awaiting the owner's commit** ([plan](../superpowers/plans/2026-12-08-stage2b-photos-publishing.md), [ADR 0019](../adr/0019-photo-storage-and-publishing.md)): up to 5 photos per product and piece, uploaded straight to storage, location data removed, the publish checklist, publish and unpublish, practice for both. **Not proven by the agent:** a real R2 upload | The owner can add a real product with photos from a phone and publish it, on staging | Commit and push; create the Cloudflare R2 account ([setup guide section 9](../setup.md#9-photo-storage-cloudflare-r2-optional)) and confirm one real upload on staging |
| 3 | **Stage 3, price changes** | **Built, awaiting the owner's merge** ([plan](../superpowers/plans/2026-12-10-stage3-price-changes.md), [ADR 0021](../adr/0021-price-changes-offers-and-history.md)): review and publish after a rate change, bulk changes, group approvals, offers, history, practice | A rate change shows old and new prices and changes nothing until published | Merge; accountant's confirmation of GST before switching it on |
| 4 | **Stage 4, shop update (replaced by the redesign, below)** | Choosing a piece, price display, all filters, homepage sections, cart notices, old pricing code removed. Size guide **(placement proposed)** | The shop sells from the new product data; speed targets met on mobile (LCP < 2.5 s, INP < 200 ms, CLS < 0.1) | Product details, photos, size guide content |
| 5 | **Phase 5, checkout and payments** | Customer sign-in, India-only addresses, shipping charge, Razorpay behind `PaymentProvider`, webhooks, stock reservation in the database, order price snapshot using the new pricing module, order emails. International selling, built but switched off **(placement proposed)** | A test-mode payment works end to end; repeated webhooks are handled safely; a later price change never alters an order | Domain and email service; Razorpay test keys; shipping fee and carrier |
| 6a | **Phase 6, orders and after-sales** | Orders, packaging video and invoice, CSV export, damage claims and re-polishing (customer forms and admin handling), new-order alerts, Fulfilment and Support roles | Each action is tested against the permission matrix | Names and roles of staff |
| 6b | **Phase 6, content and account extras** | Policy editing with draft and publish, theme setting, business settings, new-device sign-in email. Wishlist and moderated reviews **(placement proposed)** | The owner can change a policy and the theme without a developer | Approved policy text; legal details |
| 7 | **Phase 7, analytics and integrations** | PostHog events, sales dashboard (revenue, paid orders, average order value, funnel, bestsellers, slow movers, stock), WhatsApp button, Instagram links | Events show up in PostHog; dashboard figures match test data | WhatsApp number; Instagram handle confirmed |
| 8 | **Phase 8, hardening and launch** | Security review (OWASP Top 10), accessibility and speed pass, end-to-end tests, backups, monitoring, domain cut-over, payment go-live, deferred review items | Launch checklist complete and signed off | Trademark search, legal name and address, Razorpay live approval |

### The redesign, from 11 December 2026

It replaces Stage 4 and comes before steps 5 to 8. [Design](../superpowers/specs/2026-12-11-redesign-design.md).

| Part | What gets built | State |
|---|---|---|
| 1. Groundwork | Products and photos from admin in the shop, a swappable look, WhatsApp switch, samples ([plan](../superpowers/plans/2026-12-11-redesign-1-groundwork.md)) | Built and merged |
| 2. Home, collections, search | The moonlight look ([plan](../superpowers/plans/2026-12-11-redesign-2-home-listing-search.md)) | Built and merged |
| 3. Product page | Photos, sizes, buy bar ([plan](../superpowers/plans/2026-12-12-redesign-3-product-page.md)) | Built and merged (PR 16) |
| 4. Bag, checkout | Up to a practice order; payment coming soon | **Moved later** (owner, 2026-12-14): planned together with payment and delivery |

**Order from 2026-12-14 (owner):** first the **admin redesign and speed**, so products can be entered comfortably ([brainstorm plan](../../sdd/redesign/admin/brainstorm-plan.md): mocks and owner review before any code). Then everything else: bag and checkout (Part 4), payment and orders (steps 5 and 6a), delivery and tracking (step 7), the rest.

The admin redesign has five parts ([design](../superpowers/specs/2026-12-23-admin-redesign-design.md)). **Part 1, Foundation** (frame, both modes, loading screens, light reads; [plan](../superpowers/plans/2026-12-23-admin-1-foundation.md), [ADR 0025](../adr/0025-admin-frame-and-look.md)) is merged and on staging. **Part 2, Products** (new product list, Quick add, one product page that saves by itself, preview, Practice on the same screens; [plan](../superpowers/plans/2026-12-24-admin-2-products.md), [ADR 0026](../adr/0026-product-screens-and-preview.md)) is built and waiting for the owner to push. Parts 3 to 5 (prices, Today and the rest, sign-in) follow.

**Before opening**, besides step 8: let Cloudflare keep copies of `/photos/`, and remove the old product tables and old pricing code.

```mermaid
flowchart LR
  R[1 Release] --> S2[2a Products] --> S2B[2b Photos] --> S3[3 Price changes] --> S4[4 Shop update] --> P5[5 Checkout] --> A[6a Orders] --> B[6b Content] --> P7[7 Analytics] --> P8[8 Launch]
```

## Start early

These take time outside the code, so don't wait for the step that needs them.

| Item | Needed by | Why early |
|---|---|---|
| Cloudflare R2 account | Step 2b | Photo upload depends on it; the owner confirms a real upload on staging |
| Email service for the domain | Step 5 | The domain is bought and the route to the site is built (Cloudflare Worker, [ADR 0020](../adr/0020-cloudflare-worker-in-front-of-cloud-run.md)); mailboxes and order emails depend on the email service still to be set up |
| GST registration and accountant's advice | Steps 3 and 5 | GST stays off until registered |
| Razorpay account | Step 5 (test), step 8 (live) | Live approval needs published policy, refund, shipping and contact pages |
| Legal name, address, grievance officer, support contacts | Step 5 at the latest | Required seller disclosures, and likely needed for payment approval |
| Product photos | Step 4 | The shop shows placeholders without them |
| Trademark search for "ARGIVA" | Before buying the domain | Avoids renaming later |

## Where each requirement is built

| Requirement | Step |
|---|---|
| Product fields and stock by piece or count ([ADR 0018](../adr/0018-product-and-stock-model.md)) | 2a and 2b (built) |
| Silver composition labels | Done (Phase 3) |
| Pricing without a built-in formula ([ADR 0016](../adr/0016-pricing-module-and-approval.md)) | 1, 3, 4 |
| Filters that hide when there is no data | 4 |
| Order price snapshot and stock reservation | 5 (early versions from Phase 3) |
| Checkout: India-only, no cash on delivery, signed webhooks | 5 |
| Fulfilment video and invoice, damage claims, re-polishing | 6a |
| Sign-in, roles and approvals ([ADR 0017](../adr/0017-admin-sign-in.md)) | 1; more roles in 6a |
| Policy pages ([ADR 0009](../adr/0009-legal-policy-pages.md)) | Drafts done (Phase 4); editing in 6b |
| Switchable themes ([ADR 0011](../adr/0011-design-direction-themes.md)) | Done (Phase 1); setting in 6b |
| Analytics and dashboard figures | 7 |
| Security, speed, search engines, accessibility | Every step; full pass in 8 |
