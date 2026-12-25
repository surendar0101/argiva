# Decisions summary

Short index of decisions. Details, options and consequences are in [docs/adr/](adr/README.md). ADR 0014 is proposed for owner review. The full resumable state is in [sdd/state.json](../sdd/state.json).

| # | Decision | Summary |
|---|---|---|
| [0001](adr/0001-domain-registrar-dns.md) | Domain & DNS | `argivasilvers.com` (+ `.in` redirect), Cloudflare DNS; registrar actually used: Hostinger (domain only, bought 2026-12-08) |
| [0002](adr/0002-email.md) | Email | Zoho Mail mailboxes, free plan only; Resend for transactional email behind an interface, before checkout |
| [0003](adr/0003-cloud-hosting.md) | Hosting | Cloud Run asia-south1 (scale-to-zero), Neon, R2, Cloudflare; local / staging / production |
| [0004](adr/0004-tech-stack.md) | Stack | TypeScript modular monolith: Next.js, Postgres + Drizzle, Better Auth, Zod, pnpm + Turborepo |
| [0005](adr/0005-payments-currency.md) | Payments | Razorpay behind `PaymentProvider`; show converted prices, always charge INR; no COD |
| [0006](adr/0006-catalog-variant-model.md) | Catalog | Purity, finish, weight and price on the variant; composition label generated from verified data (placement partly superseded by 0018) |
| [0007](adr/0007-pricing-modes-order-snapshot.md) | Pricing | Every order line stores the price and all inputs (its fixed or silver-rate modes are superseded by 0016) |
| [0008](adr/0008-admin-rbac-maker-checker.md) | Admin & RBAC | 5 roles, approved matrix, 2FA, audit log (price approval superseded by 0016) |
| [0009](adr/0009-legal-policy-pages.md) | Legal pages | 8 policy pages, drafts until owner approves; Bengaluru jurisdiction |
| [0010](adr/0010-design-tooling.md) | Design tooling | Impeccable, frontend-design, theme-factory, shadcn MCP, browser screenshots |
| [0011](adr/0011-design-direction-themes.md) | Design & themes | Quiet luxury default; 3 switchable token themes; Owner-only switching |
| [0012](adr/0012-config-driven.md) | Config | Typed, Zod-validated config + admin site settings; no hard-coded business values |
| [0013](adr/0013-domain-core-architecture.md) | Domain Core | Decoupled `@argiva/domain` pure business logic and `@argiva/db` Drizzle schema with `prepare: false` for Neon pooling |
| [0014](adr/0014-storefront-architecture.md) | Storefront | Proposed: server-rendered catalog and SEO with small client interactions; database-backed draft policies |
| [0015](adr/0015-migrations-and-browser-tests.md) | Deploy and testing | Deploys migrate and load reference data first; Playwright browser and accessibility tests |
| [0016](adr/0016-pricing-module-and-approval.md) | Pricing and approval | Owner-configured piece rate or calculator prices in `@argiva/pricing`; silver categories; a Manager asks and the Owner approves; browser-only playground, cleared from the device at sign-out |
| [0017](adr/0017-admin-sign-in.md) | Admin sign-in | Invited people only (password or Google) with an authenticator code for Owner and Manager; one server guard; 30-minute idle sign-out; add-only audit log |
| [0018](adr/0018-product-and-stock-model.md) | Products and stock | One silver type and finish per product; by piece or by count; saved prices never move by themselves; a Catalog Editor never changes a saved price; only the Owner clears or removes one; new tables beside the old ones |
| [0019](adr/0019-photo-storage-and-publishing.md) | Photos and publishing | Browser uploads straight to Cloudflare R2 (local folder on a developer's computer); the server checks size, rewrites every picture and strips location data; photos shown to signed-in staff only; Owner and Manager publish; a published product cannot lose what publishing needs; practice photos stay on the device |
| [0020](adr/0020-cloudflare-worker-in-front-of-cloud-run.md) | Domain route | A Cloudflare Worker forwards the domain to Cloud Run (a load balancer costs too much, Singapore mapping is preview, Firebase Hosting drops cookies); a shared secret makes the site refuse direct `run.app` calls; Cloudflare down means the site is down |
| [0021](adr/0021-price-changes-offers-and-history.md) | Price changes, offers and history | One review lists prices that are out of date; publishing skips any that changed meanwhile; offers worked out from India dates when read; rupee rounding after GST; history screen from the audit log |

## Tooling notes
- TypeScript pinned to 6.0.x because Next.js and typescript-eslint need the TypeScript JavaScript API, which 7.0 lacks; revisit when both support 7.

## Owner decisions on record (stage 2)
- Only the Owner clears or removes a saved price; a Manager is told to ask the Owner (8 December 2026). A Manager may still reweigh a priced piece-rate piece, because its price stays.
- Practice data on a device is cleared at sign-out (8 December 2026). A session that ends by itself clears it when the sign-in page next opens on that device.
- Stage 2b plan accepted ("go ahead with 2b"), with the design's choices: up to 5 photos per product and per piece, JPEG, PNG or WebP up to 10 MB, location data removed, photos private to signed-in staff until stage 4, Owner and Manager publish and unpublish, practice photos never leave the device ([ADR 0019](adr/0019-photo-storage-and-publishing.md)).
- Domain route chosen: Cloudflare Worker in front of Cloud Run (route A, 9 December 2026), [ADR 0020](adr/0020-cloudflare-worker-in-front-of-cloud-run.md). Not yet tried against a real Cloudflare account.
- Not yet confirmed by the owner: a real photo upload to R2 on staging, after the Cloudflare account is created.

## Owner decisions on record (stage 3)
- 10 December 2026: a product-wide offer is a percentage off; after GST, prices round to the nearest rupee only ([ADR 0021](adr/0021-price-changes-offers-and-history.md)).
- 10 December 2026: the whole system stays on free plans until the business grows a lot.

## Redesign part 2
- 11 December 2026: search forgives spelling slips with PostgreSQL `pg_trgm`, and filters live in the page address ([ADR 0023](adr/0023-search-and-filters.md)).
- 12 December 2026: the product page reads a piece and its neighbours in two database waits, adds to the bag through one shared rule, and keeps sample photos out of public previews and structured data in production ([ADR 0024](adr/0024-product-page.md)).

## Admin redesign
- 14 December 2026: the admin redesign comes first; the shop's bag and checkout (redesign Part 4) move later, with payment and delivery. Nothing is moved from staging to production. Admin sign-in: a browser stays trusted for 8 hours after the code, sign-in ends after 8 hours, idle sign-out after 60 minutes.
- 14 December 2026: the architecture and every critical workflow will be written down once the architecture is mature; until then ADRs, READMEs and the runbook stay current.
- 25 December 2026: product fields save by themselves, clashes are per field, Publish sends only prices the person has seen, the preview is the shop's page in a frame, and real and Practice screens share one interface ([ADR 0026](adr/0026-product-screens-and-preview.md)).

## Open owner items
Legal name, address and grievance officer contact; flat shipping fee; shipping aggregator; GST rate and number confirmation; how long to keep the audit log and, once the production Cloud Run address is known, putting it in the Worker's production setting (the restriction of direct Cloud Run access is built: ADR 0020); Razorpay account status; support email/phone and WhatsApp number; trademark search.
