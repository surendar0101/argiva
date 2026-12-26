# ARGIVA Silvers

![ARGIVA Silvers logo](docs/assets/argiva.jpeg)

The official website and online store for ARGIVA Silvers.

The current build includes the storefront (a new home page; collection and all-silver listings with filter and sort; search that forgives spelling slips, with suggestions as you type; a links page for social profiles; a product page (swipe and zoom photos, a buy bar that adds to the bag from any scroll position, size guide, care and returns, and "goes well with" pieces from the same collection); a browser-persisted cart; brand information, draft policy routes and SEO metadata) and the admin at `/admin`: sign-in for invited staff, silver categories and charges with Owner approval, rounding and GST settings, staff accounts, a searchable product list, Quick add, one page per product that saves words by itself and a preview before publishing ([ADR 0026](docs/adr/0026-product-screens-and-preview.md)), products with sizes, pieces, stock and approved prices, size, occasion and style lists, low-stock warnings, photos (up to 5 per product, kept in Cloudflare R2), publish and unpublish, a [Prices screen](apps/web/src/modules/prices/README.md) (silver rate changes in three steps, many prices at once, offers, and a Manager's prices approved as one batch; [ADR 0027](docs/adr/0027-price-batches.md)), a practice area for prices, products, photos and publishing, and a first-time guide. The admin has its own menu and look, light or dark ([ADR 0025](docs/adr/0025-admin-frame-and-look.md)). Photo upload needs the Cloudflare R2 account in the [setup guide](docs/setup.md#9-photo-storage-cloudflare-r2-optional) and has not yet been tried against a real account. The shop shows the products, prices, offers and photos published in the admin, wears a look that can be swapped ([looks](docs/looks.md)), and can show an Ask on WhatsApp link. The home page's words and sample pictures are in [one file](docs/runbook.md#17-home-page-words-and-pictures-search-and-known-limits). Checkout and payments come later. How to use products and stock: [runbook section 11](docs/runbook.md#11-products-stock-and-prices); photos and storage problems: [runbook](docs/runbook.md#photos-and-publishing).

## What's in the repo

| Path | What it is |
| --- | --- |
| `apps/web` | The Next.js 16 website: the shop (collections, products, cart, search, brand and policy pages, SEO), the admin at `/admin`, `/api/health` and `/api/ready` |
| `apps/edge` | A small Cloudflare Worker that forwards the domain to the website on Cloud Run and adds a shared secret (setup: [section 10](docs/setup.md#10-domain-and-cloudflare); until the shop opens, the main domain shows a coming-soon page) |
| `apps/ui-preview` | A preview page for the design system's components and themes |
| `packages/ui` | Shared React components, themes and fonts |
| `packages/design-tokens` | Colours, type and spacing for each theme |
| `packages/config` | Typed settings. It's the only code that reads environment variables. |
| `packages/db` | Database schema (Drizzle ORM), migrations and connection pooling |
| `packages/pricing` | Works out and explains prices from the owner's rates, charges, rounding and GST (used by the admin) |
| `packages/domain` | Pure business logic: admin permissions, product, stock and price rules, composition labelling, the shop's older pricing code, stock reservations |
| `scripts/` | Lint checks and the smoke test |
| `docs/` | [Docs index](docs/README.md): [setup guide](docs/setup.md), [runbook](docs/runbook.md), [decisions (ADRs)](docs/adr/README.md), [plans](docs/plans/README.md), [brand content](docs/brand-content.md) |
| `sdd/` | Project state and progress logs |

## First-time setup

New to the project? Start with the [setup guide](docs/setup.md). It covers:

- installing the tools;
- creating the GitHub, Google Cloud and Neon accounts, including which GitHub plan to use;
- the one-time cloud and GitHub settings needed before the first deploy;
- the [sign-in secret](docs/setup.md#6-admin-sign-in-before-the-merge), which must exist **before** the admin work reaches `main`, and [creating the first Owner](docs/setup.md#8-create-the-first-owner-and-check-sign-in).

To work on the site locally, you only need the tools below.

## Before you start

- **Node.js 22** or newer. Check with `node --version`.
- **Docker Desktop**, running. Check with `docker compose version`.
- You **don't** need to install pnpm. Run it through npx:

  ```sh
  npx --loglevel=error pnpm@12.16.1 <script>
  ```

  To save typing, add this alias to `~/.zshrc`. The [runbook](docs/runbook.md#how-we-run-pnpm) explains why.

  ```sh
  alias pnpm='npx --loglevel=error pnpm@12.16.1'
  ```

## Start-up steps

### Option A: run the whole site in Docker (closest to production)

1. Start Docker Desktop. On macOS you can run `open -a Docker`.
2. Start the local Postgres database:

   ```sh
   docker compose up -d --wait db
   ```

3. Create your settings file, then the tables and reference data. Compose does not do this for you.

   ```sh
   cp .env.example apps/web/.env.local
   npx --loglevel=error pnpm@12.16.1 install
   set -a; . apps/web/.env.local; set +a
   npx --loglevel=error pnpm@12.16.1 --filter '@argiva/db^...' run build
   npx --loglevel=error pnpm@12.16.1 --filter @argiva/db db:migrate
   npx --loglevel=error pnpm@12.16.1 --filter @argiva/db db:seed
   ```

4. Build and start the site:

   ```sh
   docker compose up -d --build --wait
   ```

5. Open <http://localhost:3000>. The shop has categories and draft policies but no products yet. See the [runbook](docs/runbook.md#storefront-schema-and-content-readiness). To use the admin, [create a local Owner](docs/runbook.md#sign-in-to-the-admin-on-your-computer).
6. Optional: run the same checks CI does:

   ```sh
   node scripts/smoke.mjs http://127.0.0.1:3000 --noindex
   ```

7. To stop, run `docker compose down`. Add `-v` to also delete the local database and uploaded files.

### Option B: run the dev server (fast reload while you edit)

1. Install dependencies. Do this once, and again whenever `pnpm-lock.yaml` changes:

   ```sh
   npx --loglevel=error pnpm@12.16.1 install
   ```

2. Create your local settings file. It's never committed.

   ```sh
   cp .env.example apps/web/.env.local
   ```

3. Start only the database:

   ```sh
   docker compose up -d --wait db
   ```

4. Create the tables and reference data:

   ```sh
   set -a; . apps/web/.env.local; set +a
   npx --loglevel=error pnpm@12.16.1 --filter '@argiva/db^...' run build
   npx --loglevel=error pnpm@12.16.1 --filter @argiva/db db:migrate
   npx --loglevel=error pnpm@12.16.1 --filter @argiva/db db:seed
   ```

5. Start the dev server and open <http://localhost:3000>:

   ```sh
   npx --loglevel=error pnpm@12.16.1 dev
   ```

To use the admin at <http://localhost:3000/admin>, [create a local Owner](docs/runbook.md#sign-in-to-the-admin-on-your-computer). If your `apps/web/.env.local` is older than the admin, add the `AUTH_SECRET` line from `.env.example`.

If a setting is missing or wrong, the website won't start and prints which settings to fix. Every setting is listed in [`.env.example`](.env.example) and the [runbook's configuration reference](docs/runbook.md#2-configuration-reference).

### Design system preview

To see every component in every theme, run this and open <http://localhost:5174>:

```sh
npx --loglevel=error pnpm@12.16.1 ui:preview
```

## Everyday commands

| What it does | Command |
| --- | --- |
| Build everything | `npx --loglevel=error pnpm@12.16.1 build` |
| Lint (ESLint, no-hex-colours, no-hard-coded-values, style-variable names) | `npx --loglevel=error pnpm@12.16.1 lint` |
| Check types | `npx --loglevel=error pnpm@12.16.1 typecheck` |
| Run all tests | `npx --loglevel=error pnpm@12.16.1 test` |
| Integration tests (set `E2E_POSTGRES_URL`) | `npx --loglevel=error pnpm@12.16.1 test:integration` |
| Browser tests (after a build; set `E2E_POSTGRES_URL` to a local Postgres server, [how](docs/runbook.md#browser-tests)) | `npx --loglevel=error pnpm@12.16.1 e2e` |
| Create or reset an Owner (never `pnpm owner`; [how](docs/runbook.md#the-owner-command)) | `npx --loglevel=error pnpm@12.16.1 owner-account <command>` |

CI runs the first four in this order, then builds the Docker image and runs the smoke test, and separately runs the integration and [browser tests](docs/runbook.md#browser-tests) on a throwaway database.

## Deploying

- Merging to `main` deploys to **staging** on Google Cloud Run (Mumbai), once CI passes. The deploy prepares the database first.
- Pushing a version tag such as `v1.0.0` promotes the same image to **production**, after the owner approves it.
- The deploy workflows do nothing until the one-time cloud setup is finished. See the [setup guide](docs/setup.md), sections 3–6. Once switched on, they stop unless the sign-in secret's variable is set.

For rollback and troubleshooting, see the [runbook](docs/runbook.md).
