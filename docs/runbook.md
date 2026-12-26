# argiva runbook

How to run argiva on your own computer, deploy, roll back, and fix common problems.

Who this is for:

- **Developers** need section 1 and section 2.
- **The owner** does the one-time setup first: accounts, tools, Google Cloud, Neon, GitHub settings and the sign-in secret. All of it is in the [setup guide](setup.md). Sections 6–10 are for everyone after that; [section 10](#10-admin-accounts-and-sign-in) covers admin accounts, lockouts and resets, and [section 11](#11-products-stock-and-prices) covers products, stock and price approvals, and [section 12](#12-cloudflare-worker-and-shared-secret) covers the Cloudflare Worker and its shared secret.

How to read the commands:

- Text in angle brackets, such as `<PROJECT_ID>`, is a value you choose or look up. Replace the whole thing, brackets included.
- No real secret appears in this file. When a command needs a password or connection string, you type it into your own terminal and it never gets saved to a file or to your shell history.
- Commands are for macOS (zsh). They also work in bash.

Related documents: [ADR 0020 Cloudflare Worker](adr/0020-cloudflare-worker-in-front-of-cloud-run.md), [ADR 0003 cloud hosting](adr/0003-cloud-hosting.md), [ADR 0004 tech stack](adr/0004-tech-stack.md), [ADR 0012 config-driven](adr/0012-config-driven.md), [ADR 0016 pricing](adr/0016-pricing-module-and-approval.md), [ADR 0017 admin sign-in](adr/0017-admin-sign-in.md), [ADR 0018 products and stock](adr/0018-product-and-stock-model.md), [Phase 2 plan](plans/2026-10-31-phase-2-foundations.md).

---

## 1. Local development

### What you need installed

- **Node.js 22** or newer. Check with `node --version`.
- **Docker Desktop** (or another Docker engine with Compose v2). Check with `docker compose version`.
- You do **not** need to install pnpm (the package manager this repo uses). See the next part.

### How we run pnpm

The repo pins pnpm 12.16.1. Normally Node's built-in helper, Corepack, downloads the right pnpm for you. Corepack can't download through some company network mirrors, so this runbook runs pnpm through `npx` instead:

```sh
npx --loglevel=error pnpm@12.16.1 <script>
```

Putting that command in a shell variable (for example `PNPM="npx ... pnpm@12.16.1"` and then `$PNPM install`) does **not** work in zsh, because zsh doesn't split a variable into separate words. If you want a short form, add an alias to `~/.zshrc` instead:

```sh
alias pnpm='npx --loglevel=error pnpm@12.16.1'
```

The rest of this runbook writes the full `npx` form so that every command works when copied as-is.

### Option A: run the whole site in Docker (closest to production)

This builds the same container image that Cloud Run runs and starts it next to a local Postgres database.

```sh
docker compose up -d --build --wait
```

- `-d` runs everything in the background.
- `--build` rebuilds the image from your current code.
- `--wait` returns only once both the database and the website report healthy.

The first time, and after pulling changes that touch the database, [create the tables and reference data](#storefront-schema-and-content-readiness). Until then pages that read the database show an error.

Then open <http://localhost:3000>. To check it the same way CI does:

```sh
node scripts/smoke.mjs http://127.0.0.1:3000 --noindex
```

To stop it, run `docker compose down`. Add `-v` to also delete the local database and uploaded files.

### Option B: run the dev server (fast reload while you edit code)

1. Install dependencies, once and again whenever `pnpm-lock.yaml` changes:

   ```sh
   npx --loglevel=error pnpm@12.16.1 install
   ```

2. Create your local settings file:

   ```sh
   cp .env.example apps/web/.env.local
   ```

   The dev server runs inside `apps/web`, so it reads `apps/web/.env.local`. A `.env` file at the repo root is **not** read by the dev server. Git ignores both files, so they never get committed.

   If you made this file before the admin existed, add the `AUTH_SECRET` line from `.env.example` to it. Without it the server stops at start.

3. Start only the database from Docker:

   ```sh
   docker compose up -d --wait db
   ```

4. [Create the tables and reference data](#storefront-schema-and-content-readiness).

5. Start the dev server:

   ```sh
   npx --loglevel=error pnpm@12.16.1 dev
   ```

   Open <http://localhost:3000>. The page reloads when you save a file.

### Storefront schema and content readiness

The storefront reads categories, products and policy pages from Postgres. Starting Docker or the dev server does **not** create tables or rows. Deploys do it automatically ([section 6](#6-deploying)); on your own computer you run two commands.

With the local database running, and `apps/web/.env.local` created from `.env.example`:

```sh
set -a
. apps/web/.env.local
set +a
npx --loglevel=error pnpm@12.16.1 --filter '@argiva/db^...' run build
npx --loglevel=error pnpm@12.16.1 --filter @argiva/db db:migrate
npx --loglevel=error pnpm@12.16.1 --filter @argiva/db db:seed
```

- The `run build` line builds the shared packages that `db:seed` and the owner command load. Without it, a fresh checkout fails with `Cannot find module ... design-tokens/dist`.
- `db:migrate` applies pending database changes. It uses only `DATABASE_URL`, and stops if that is not set. Check that it names the database you mean.
- `db:seed` adds the **reference data**: the six categories and eight draft policy pages. It adds only missing rows and never changes or deletes existing ones. Like `db:migrate`, it needs only `DATABASE_URL`, stops if that is not set, and adds to whichever database it names.
- Both are safe to run again.
- If either fails on the database, it prints `Database query failed:` with the query and an error code, never the values sent ([database errors in the logs](#database-errors-in-the-logs)).

A new database has **no products**. Collections show "There are no products in this collection yet." The shop shows the products you publish in the admin ([section 11](#11-products-stock-and-prices)). To fill it with made-up ones, see [Sample products](#sample-products).

**If you seeded your local database before 26 November 2026**, it still holds invented products, a made-up silver rate and old policy text, because the seed never changes existing rows. To start clean, run the following. It **permanently deletes your local database and uploaded files**:

```sh
docker compose down -v
docker compose up -d --wait db
```

Then run the migrate and seed commands again.

All policy rows are `draft`. The public page shows a draft notice, and draft policy addresses are in the sitemap. Publishing controls don't exist yet.

The SEO routes use `APP_BASE_URL`: `/sitemap.xml` is built from active categories, published products and stored policy pages, and `/robots.txt` permits indexing only in production.

**If your local database applied an earlier version of the admin migration** (`0002`), made while the admin was still being built, the migration is not applied again or fails. You may see `already exists` from `db:migrate`, or an admin page may fail because a table or column is missing. Reset the local database the same way. It **permanently deletes your local database and uploaded files**, including local admin accounts:

```sh
docker compose down -v
docker compose up -d --wait db
```

Then run the migrate and seed commands again, and create a local Owner again.

**If `db:migrate` fails with code `42P07` (a table already exists) and `db:seed` then fails with `42P01` (a table is missing),** your local database has tables but no record of the changes that made them. To start clean and keep the old database under another name (stop the website container first with `docker compose stop web`):

```sh
docker compose exec db psql -U argiva -d postgres -c 'ALTER DATABASE argiva RENAME TO argiva_old'
docker compose exec db psql -U argiva -d postgres -c 'CREATE DATABASE argiva'
```

Then run the migrate and seed commands again. This is for your local database only, never staging or production.

### Sign in to the admin on your computer

After the migrate command, build once and create a local Owner. This `DATABASE_URL` is the local database from `docker-compose.yml`:

```sh
npx --loglevel=error pnpm@12.16.1 --filter '@argiva/web^...' run build
DATABASE_URL=postgres://argiva:argiva_local_only@127.0.0.1:5432/argiva \
  npx --loglevel=error pnpm@12.16.1 owner-account create --email <YOUR_EMAIL> --name "<Your name>"
```

Open <http://localhost:3000/admin> and sign in with the temporary password it prints. Type the address exactly as `APP_BASE_URL` has it: `http://127.0.0.1:3000` is a different address to the sign-in check, and sign-in fails there. Google sign-in is off locally unless you set both Google values.

The command is `owner-account`. Never type `pnpm owner`: that runs npm's own `owner` command, which contacts the public package registry.

### Business details still needed from the owner

The site shows **"Details coming soon."** in their place. They must be filled in before launch:

- Support phone number, support email and WhatsApp link.
- Seller entity (once registered), proprietor's legal name and business address.
- Grievance officer name, email and phone, and the jurisdiction.
- Terms & Conditions, Privacy Policy and Cookie Notice text, with legal review.
- Flat domestic shipping fee and shipping partner.

Policy text lives in the database. Changing the seed file does not update rows that already exist.

### Browser tests

These open the built site and admin in a real browser at phone and desktop widths. You must say which Postgres server to use in `E2E_POSTGRES_URL`: there is no default, so the tests never reach a database you did not name. They create and **drop** their own databases there, `argiva_e2e`, `argiva_empty_e2e` and `argiva_logs_e2e`, and refuse any database that isn't local or doesn't end in `_e2e`.

With the local database from this runbook:

```sh
docker compose up -d --wait db
export E2E_POSTGRES_URL=postgres://argiva:argiva_local_only@127.0.0.1:5432
npx --loglevel=error pnpm@12.16.1 --filter @argiva/web exec playwright install chromium   # once
npx --loglevel=error pnpm@12.16.1 build
npx --loglevel=error pnpm@12.16.1 e2e
```

- The address is a server with its port and no database name: `postgres://<USER>:<PASSWORD>@127.0.0.1:<PORT>`.
- The integration tests (`npx --loglevel=error pnpm@12.16.1 test:integration`) need the same variable; they use the database `argiva_it_e2e`.
- They use ports 3200 to 3203. Port 3202 runs the site with made-up Google settings, to show the Google button; Google itself is never contacted. Port 3203 runs a site whose database one test breaks on purpose, to check that no sign-in token or other value reaches the server's output.
- The admin tests add their own test accounts to `argiva_e2e`. Those passwords and authenticator secrets are for tests only.
- Run `build` again after changing code; the tests run the last build.
- On failure, the output names the page and fault.
- Real Google sign-in can't be tested here. Once Google credentials exist, the owner checks it on staging: an added person gets in (Owner and Manager are then asked for the authenticator code), and a Google account that wasn't added is refused.

### Other everyday commands

| What it does | Command |
| --- | --- |
| Build every package | `npx --loglevel=error pnpm@12.16.1 build` |
| Run lint checks (ESLint, no-hex-colours, no-hard-coded-values, and the check that every `--argiva-*` style variable exists) | `npx --loglevel=error pnpm@12.16.1 lint` |
| Check TypeScript types | `npx --loglevel=error pnpm@12.16.1 typecheck` |
| Run unit tests | `npx --loglevel=error pnpm@12.16.1 test` |
| Run integration tests (needs `E2E_POSTGRES_URL`, see [Browser tests](#browser-tests)) | `npx --loglevel=error pnpm@12.16.1 test:integration` |
| Run browser tests (after a build; needs `E2E_POSTGRES_URL`) | `npx --loglevel=error pnpm@12.16.1 e2e` |
| Generate database migrations | `npx --loglevel=error pnpm@12.16.1 --filter @argiva/db db:generate` |
| Apply database migrations | `npx --loglevel=error pnpm@12.16.1 --filter @argiva/db db:migrate` |

ESLint skips third-party and generated folders, including `.claude/`, `.agents/` (agent skills) and `.ua/` (codebase map). CI runs build, lint, typecheck and test in that order (the `verify` job). Two more jobs follow: `container` builds the Docker image, creates the tables and reference data and runs the smoke test; `e2e` runs the integration tests and then the browser tests against its own throwaway database.

### Note on where Docker images come from

The `Dockerfile`, `docker-compose.yml` and CI pull `node` and `postgres` from `public.ecr.aws/docker/library/`. That is AWS's free public mirror of Docker's official images. The images are the same, and the mirror needs no sign-in. It does limit downloads without sign-in to 500 GB a month per internet address. GitHub's runners share addresses, so other people's downloads can use the limit up. The error is then `Data limit exceeded`. We don't use Docker Hub: in December 2026 its sign-in service had an outage that failed CI.

CI's `container` job tries up to 4 times, switching between AWS's mirror and Google's free mirror of the same images (`mirror.gcr.io/library`). The `e2e` job and the deploy use AWS's mirror only: if one fails with this error, re-run it. To use Google's mirror on your computer:

```sh
IMAGE_MIRROR=mirror.gcr.io/library docker compose up -d --build --wait
```

### Note on the npm registry used by the Docker build

The `Dockerfile` downloads packages from the public npm registry (`https://registry.npmjs.org/`) by default. It has a build argument, `NPM_CONFIG_REGISTRY`, to point at another registry:

```sh
docker build --build-arg NPM_CONFIG_REGISTRY=<REGISTRY_URL> .
# or, with Compose:
docker compose build --build-arg NPM_CONFIG_REGISTRY=<REGISTRY_URL>
docker compose up -d --wait
```

A company mirror that needs a client certificate on your laptop can't be used this way. The build runs inside a clean container that doesn't have your certificate. If you're on such a network, build on a network that can reach the public registry, or let CI build the image.

---

## 2. Configuration reference

All settings come from environment variables. Only one package, `@argiva/config`, may read them. A lint rule blocks `process.env` everywhere else, and another lint check blocks hard-coded business domains, URLs, emails, phone numbers and prices in code. The URL check permits standard HTTPS Schema.org vocabulary identifiers used by JSON-LD (see [ADR 0012](adr/0012-config-driven.md)).

**Fail fast:** the app checks every setting when it starts. If anything is missing or wrong, it prints `Invalid configuration:` followed by one line per problem (for example `APP_BASE_URL: ...`) and exits. It never runs with a half-valid configuration. An empty value counts as "not set".

Where each value comes from:

- **Local dev server:** `apps/web/.env.local` (copied from `.env.example`).
- **Local Docker:** the `environment:` block in `docker-compose.yml`.
- **Staging and production:** environment variables set on the Cloud Run service by `.github/workflows/deploy.yml`, using GitHub variables ([setup guide section 5](setup.md#5-github-settings)). The database URL comes from Secret Manager ([setup guide section 3.8](setup.md#38-store-the-database-connection-strings-in-secret-manager)).

| Variable | Meaning | Required? | Example | Set in the cloud by |
| --- | --- | --- | --- | --- |
| `APP_ENV` | Which environment this is. Only `production` lets search engines index the site. | Required. One of `local`, `staging`, `production`. | `local` | GitHub environment variable `APP_ENV` |
| `APP_BASE_URL` | The public address of the site. | Required. Must be a full URL. Must start with `https://` unless `APP_ENV=local`. | `http://localhost:3000` | GitHub environment variable `APP_BASE_URL` |
| `INSTAGRAM_URL` | Approved public Instagram profile used by contact/footer links and Organization JSON-LD. | Optional. When set, must be a URL. | `https://www.instagram.com/argiva_silvers/` | GitHub environment variable `INSTAGRAM_URL` |
| `APP_VERSION` | Which build is running. Shown in health checks. | Optional. Defaults to `dev`. | `dev` | Set to the git commit SHA by the deploy workflow |
| `LOG_LEVEL` | How much the app logs. | Optional. One of `debug`, `info`, `warn`, `error`. Defaults to `info`. | `info` | Not set (uses the default) |
| `DATABASE_URL` | Postgres connection string. | Required. Must start with `postgres://` or `postgresql://`. | `postgres://argiva:argiva_local_only@localhost:5432/argiva` | Secret Manager secret named in `DATABASE_URL_SECRET` |
| `STORAGE_DRIVER` | Where uploaded files go. | Required. `local` or `r2`. | `local` | `r2` when all four R2 GitHub variables are set (see note), otherwise `local` with uploading off |
| `STORAGE_LOCAL_DIR` | Folder for uploads when `STORAGE_DRIVER=local`. | Required when `local`. | `./.data/uploads` | `/tmp/uploads` while `local`; online, uploading is off in that case |
| `R2_ACCOUNT_ID` | Cloudflare R2 account. | Required when `STORAGE_DRIVER=r2`. | — | Set from the GitHub variables when uploading is on (setup guide section 9) |
| `R2_BUCKET` | Cloudflare R2 bucket name. | Required when `r2`. | — | Set from the GitHub variables when uploading is on (setup guide section 9) |
| `R2_ACCESS_KEY_ID` | Cloudflare R2 access key ID. | Required when `r2`. Secret. | — | Set from the GitHub variables when uploading is on (setup guide section 9) |
| `R2_SECRET_ACCESS_KEY` | Cloudflare R2 secret key. | Required when `r2`. Secret. | — | Set from the GitHub variables when uploading is on (setup guide section 9) |
| `DEFAULT_THEME_ID` | The site's default theme. Admin screens replace its colours and fonts with their own look ([ADR 0025](adr/0025-admin-frame-and-look.md)). | Optional. `quiet-luxury`, `warm-craft` or `modern-bold`. Defaults to the design-token default. | `quiet-luxury` | Not set (uses the default) |
| `SHOP_LOOK_ID` | The look the shop wears ([section 16](#16-the-shops-look-whatsapp-and-samples)). The admin is not affected. | Optional. Any built theme id. Defaults to `chandni`. | Not set | GitHub environment variable `SHOP_LOOK_ID`; not set uses the default |
| `AUTH_SECRET` | Signs sign-in cookies and encrypts authenticator keys and backup codes. [Changing it](#changing-the-sign-in-secret) has consequences. | Required by the website (migrate, seed and the Owner command run without it). At least 32 characters. A value starting `local-only` is refused unless `APP_ENV=local`. Secret. | See `.env.example` (local only) | Secret Manager secret named in `AUTH_SECRET_NAME` |
| `GOOGLE_CLIENT_ID` | Google sign-in. | Optional. Set both Google values or neither. | — | GitHub environment variable `GOOGLE_CLIENT_ID` |
| `GOOGLE_CLIENT_SECRET` | Google sign-in. | As above. Secret. | — | Secret Manager secret named in `GOOGLE_CLIENT_SECRET_NAME` |
| `TRUSTED_PROXY_RANGES` | Address ranges of a proxy in front of the site, skipped when finding the visitor's address for sign-in limits. | Optional. Comma-separated `address/number` ranges, no trailing comma. Needed if Cloudflare is put in front ([setup guide 6.5](setup.md#65-address-ranges-of-a-proxy-in-front-optional-later)). | — | GitHub environment variable `TRUSTED_PROXY_RANGES` |
| `EDGE_SHARED_SECRET` | A shared secret that the Cloudflare Worker sends in the `x-argiva-edge` header. When set, the site refuses (403 `Forbidden`) any request without it, except `/api/health` and `/api/ready`. | Optional. At least 32 characters. A value starting `local-only` is refused unless `APP_ENV=local`. Secret. Leave unset locally and wherever Cloudflare is not in front. | Commented out in `.env.example` (leave it unset locally) | Secret Manager secret named in the GitHub variable `EDGE_SHARED_SECRET_NAME` ([setup guide section 10](setup.md#10-domain-and-cloudflare)) |

Note on storage: photos are the only uploads. Online, the app keeps them only in Cloudflare R2: with the four R2 GitHub variables set, the deploy sets `STORAGE_DRIVER=r2` and the runtime reads the two keys from Secret Manager. Without them the deploy keeps `local` with `/tmp/uploads` (wiped whenever an instance stops) and **photo uploading is switched off**, so no file is written there. On a developer's computer `local` writes to `STORAGE_LOCAL_DIR`. See [Photos and publishing](#photos-and-publishing).

Build-time only (not read by the app): `NPM_CONFIG_REGISTRY`, a Docker build argument (see section 1).

---

## 3. One-time cloud setup (owner)

Moved to the [setup guide, section 3](setup.md#3-google-cloud-setup): the Google Cloud project, the budget alert, the image repository, service accounts, Secret Manager, and the GitHub login (Workload Identity Federation). The sub-section numbers (3.1–3.9) are the same there.

---

## 4. Neon setup (owner)

Moved to the [setup guide, section 4](setup.md#4-neon-setup).

---

## 5. GitHub settings (owner)

Moved to the [setup guide, section 5](setup.md#5-github-settings): variables, environments and branch protection. The sub-section numbers (5.1–5.4) are the same there. Whether the repository is public or private changes what's available; see [setup guide section 2.2](setup.md#22-github-account-and-plan).

---

## 6. Deploying

### How it works

```mermaid
flowchart LR
  PR[Pull request] --> CI1[CI: verify, container, e2e]
  CI1 -->|merge| Main[main]
  Main --> CI2[CI on main]
  CI2 -->|success| Stg[Deploy staging: build, migrate, load reference data, deploy, smoke test]
  Stg --> Tag[Owner tags vX.Y.Z]
  Tag --> Approve[Owner approves in GitHub]
  Approve --> Prod[Deploy production: migrate, load reference data, deploy same image, smoke test]
```

- **Staging is automatic.** When CI passes on `main`, the "Deploy staging" workflow:
  1. builds the image `asia-south1-docker.pkg.dev/<PROJECT_ID>/argiva/web:<commit SHA>`;
  2. pushes it to Artifact Registry;
  3. applies database migrations and loads missing reference data;
  4. deploys the image to `argiva-web-staging`;
  5. runs `scripts/smoke.mjs` against the live URL.

  If step 3 fails, nothing is deployed and the old version keeps serving. Steps 3–5 are the same for production.

> **Before the admin sign-in work reaches `main`:** create the sign-in secret, let the runtime account read it, and add the `AUTH_SECRET_NAME` variable ([setup guide 6.1 to 6.3](setup.md#6-admin-sign-in-before-the-merge)). Without the variable, the deploy stops at its first step. With a wrong name or missing access, it stops only at the release step, after the database has been updated.
>
> The deployer also needs access to the database secrets ([setup guide section 3.8](setup.md#38-store-the-database-connection-strings-in-secret-manager)), or the deploy stops at the migration step.
- **Production is manual.** It deploys the **same image** that staging built and tested. It never rebuilds.

Every deploy first checks its settings (the "Check deployment settings" step), before anything is built or changed: `APP_ENV` must be `staging` or `production`, `APP_BASE_URL` must be a full `https://` address, `INSTAGRAM_URL` must be a full address if set, `AUTH_SECRET_NAME` must be set, the two Google variables must be set together or not at all, `TRUSTED_PROXY_RANGES` must be well formed, and the plain settings must not contain `|`. It then sets:

- the variables `APP_ENV`, `APP_BASE_URL`, `INSTAGRAM_URL`, `APP_VERSION` (= the commit SHA), `STORAGE_DRIVER` (`r2` with `R2_ACCOUNT_ID` and `R2_BUCKET` when all four R2 variables are set, otherwise `local` and `STORAGE_LOCAL_DIR=/tmp/uploads`), plus `GOOGLE_CLIENT_ID` and `TRUSTED_PROXY_RANGES` when set;
- the secrets `DATABASE_URL` and `AUTH_SECRET`, plus `GOOGLE_CLIENT_SECRET` when Google is configured (latest versions). These lists replace what the service had, so removing a GitHub variable removes the setting at the next deploy;
- 1 CPU (doubled while an instance starts: [startup CPU boost](adr/0025-admin-frame-and-look.md#cost-of-the-start-up-boost)), 1 GiB memory, 0 minimum instances (scales to zero), at most `CLOUD_RUN_MAX_INSTANCES` instances, up to 80 requests per instance at once, port 8080.

### Release to production

1. Check staging works. Find its URL with:

   ```sh
   gcloud run services describe argiva-web-staging --region asia-south1 --format='value(status.url)'
   ```

2. Find the commit SHA that staging is running. It's in the "Deploy staging" run on the GitHub **Actions** tab, or in `/api/health` as the version.
3. Tag that exact commit and push the tag. The SHA must be one that staging has already built, because production only reuses images:

   ```sh
   git tag v<X.Y.Z> <SHA>
   git push origin v<X.Y.Z>
   ```

   Use a new version number each time, for example `v0.1.0`, then `v0.1.1`.
4. On GitHub, open **Actions → Deploy production**, click **Review deployments**, and approve.
5. The workflow deploys and runs the smoke test (without `--noindex`, because production should be indexable). A green run means production is live.

### First deploy of staging (the `APP_BASE_URL` chicken-and-egg)

Cloud Run gives each service its address only after the first deploy, but the app needs `APP_BASE_URL` to start. Do this:

1. Set staging's `APP_BASE_URL` to a temporary `https://` placeholder, for example `https://staging.invalid`.
2. Let the first staging deploy run.
3. Read the real address:

   ```sh
   gcloud run services describe argiva-web-staging --region asia-south1 --format='value(status.url)'
   ```

4. Put that address into staging's `APP_BASE_URL`, then on the Actions tab re-run the latest "Deploy staging" run.

With the placeholder, the deploy and its smoke test pass and the shop works, but **nobody can sign in to the admin**: sign-in only accepts requests from the address in `APP_BASE_URL`, and shows "Sign-in did not work". Finish steps 3 and 4 before using the admin. Then [create the first Owner](setup.md#8-create-the-first-owner-and-check-sign-in). Do the same for production's first deploy if its custom domain isn't connected yet, and update `APP_BASE_URL` (and the Google redirect address) when it is.

---

## 7. Rollback

Every deploy leaves the previous revisions in place. Rolling back means sending visitors to an older revision. It takes seconds and doesn't rebuild anything.

```sh
# 1. List revisions, newest first. Pick the last one that worked.
gcloud run revisions list --service <SERVICE> --region asia-south1

# 2. Send all traffic to it.
gcloud run services update-traffic <SERVICE> --region asia-south1 --to-revisions <REVISION>=100
```

`<SERVICE>` is `argiva-web` (production) or `argiva-web-staging`. `<REVISION>` is a name from the list, such as `argiva-web-00012-abc`.

Cloud Run switches traffic straight away. It doesn't re-run health checks, so open the site afterwards (or run `node scripts/smoke.mjs <URL>`).

**After a rollback, new deploys don't get traffic automatically.** Pinning traffic to a revision stays in force for later deploys. Once a fix is deployed and checked, send traffic back to the newest revision:

```sh
gcloud run services update-traffic <SERVICE> --region asia-south1 --to-latest
```

Until you do that, the smoke test in the deploy workflow checks the pinned old revision, not the new one.

Another option: on the GitHub Actions tab, re-run the "Deploy production" run of an earlier tag. That creates a new revision from the older image. It only works while that image is among the last 10 kept ([setup guide section 3.6](setup.md#36-create-the-image-repository-and-keep-only-the-last-10-images)), and the same traffic note applies if traffic is pinned.

**Database changes aren't rolled back by any of this.** So every migration must keep the previous app version working: add new tables or columns first, and remove or rename old ones only in a later release, once no version that uses them can be rolled back to. Neon's point-in-time restore is the fallback for damaged data.

**Migration `0004` (products, stock and prices) only adds tables**, with their keys and indexes. It changes no existing table or row, so the earlier app still starts and the shop is unaffected. Leave the new tables in place when you roll back; the earlier app ignores them.

**Migration `0005` (photos and publishing) adds two tables and changes two existing ones.** It adds the empty columns `published_at` and `published_by` to `catalog_products`, and a unique rule on `catalog_pieces (id, product_id)` (which includes the primary key, so no row can break it). Adding these takes a **brief exclusive lock** on those two tables while the deploy migrates: a product or piece change in that moment waits a moment. The earlier app ignores the new tables and columns, so rolling back needs no database change; leave them in place. Photos already uploaded stay in storage and in the tables, and reappear when you roll forward. While rolled back, nobody can see or add photos and products stay drafts for the old app.

**Migrations `0007` and `0008` (redesign part 1) add a column and a table**, and rolling back needs no database change. But the earlier app shows the **old, empty product tables**, so after rolling back past redesign part 1 **the shop shows no products** until you roll forward. Nothing is lost, and the admin works as before.

**Rate-limit rows read differently after a rollback.** From stage 2b, the limiter stores the **end** of each window where the earlier app stored the time of the last request. Rolled back, the earlier app counts a window as starting at that later time, so **current windows are roughly doubled** (for example a 10-minute window lasts about 20 minutes). Nothing is lost; people who hit a limit just wait longer. They return to normal by themselves once the old windows pass.

**Migrations `0010` and `0011` (admin redesign part 2) add a table (`admin_once`), three empty columns on `catalog_products` and some indexes.** Rolling back needs no database change: the earlier app ignores them. Adding the columns and building the indexes briefly holds back product and price changes while the deploy migrates.

**Migration `0012` (admin redesign part 3) adds one empty column, `batch_id` on `change_requests`, and an index.** Rolling back needs no database change: the earlier app ignores them, so leave them in place. Before rolling back, have the Owner approve or send back every waiting batch on **Today**. The earlier app lists a batch's rate and prices as separate requests; a price sent with a new rate is refused as out of date until that rate is approved.

### Rolling back after prices have been requested

The problem below also happens when rolling back from the stage 3 app to the stage 2b app while a **Manager's offer** is waiting. Decide the waiting offers first, or send traffic back to the stage 3 revision by name to decide them.

This applies to rolling back from the stage 2a app to the stage 1 app. Once a Manager has sent a **product price** for approval and it is still waiting, the stage 1 app cannot read the list of waiting requests:

- Today (called Home before the admin redesign) shows "Something went wrong and nothing was saved. Please try again." where the approvals list should be, so **no request can be approved or rejected**, including silver category and charge template ones.
- Category and charge template pages cannot say whether a change is waiting for them.
- The rest of the stage 1 admin, and the shop, are not affected. No data is damaged.

**To avoid it:** before rolling back, have the Owner approve or reject every waiting price on Today.

**If you have already rolled back,** either:

1. Send traffic back to the stage 2a revision **by name**, decide the waiting prices, then roll back again. This is the preferred way.

   ```bash
   gcloud run services update-traffic <SERVICE> --region asia-south1 --to-revisions <STAGE_2A_REVISION>=100
   ```

   Use `--to-latest` instead only if you rolled back by pinning traffic. If you rolled back by re-running an earlier tag's deploy, the latest revision is the old app.
2. If that app cannot be used, set the waiting prices aside in the database (Neon SQL editor, on the right database branch). Saved prices stay as they are; the Managers send the prices again later. This direct change is **not** in the audit log, so note who did it and when.

   ```sql
   update change_requests set status = 'superseded', decided_at = now()
   where status = 'pending' and target_type in ('size_price', 'piece_price');
   ```

---

## 8. Troubleshooting

**The app exits at start with `Invalid configuration:`**
The lines that follow name each bad setting, in the form `VARIABLE: what's wrong`. Fix the value in `apps/web/.env.local` (locally) or in the GitHub environment variables and Secret Manager (cloud), then restart or redeploy. Common causes: `APP_BASE_URL` without `https://` outside local, a missing `DATABASE_URL` or `AUTH_SECRET`, only one of the two Google values, or a typo in `APP_ENV`.

**The deploy fails at "Check deployment settings"**
Nothing was built or changed. The message says which: correct `APP_ENV`, `APP_BASE_URL` or `INSTAGRAM_URL` ([setup guide 5.2](setup.md#52-environments)); add `AUTH_SECRET_NAME` ([setup guide 6.3](setup.md#63-add-the-github-variable)); set both Google variables or neither; fix `TRUSTED_PROXY_RANGES` ([6.5](setup.md#65-address-ranges-of-a-proxy-in-front-optional-later)); fix `EDGE_SHARED_SECRET_NAME` if it is not a valid secret name (letters, digits, hyphens and underscores only, 1 to 255 characters); or remove `|` from a setting.

**The deploy fails at "Deploy to Cloud Run"**
The database has already been updated; the old version keeps serving. Two common causes:

- The message mentions a secret: the name in `AUTH_SECRET_NAME` (or `GOOGLE_CLIENT_SECRET_NAME`, or `EDGE_SHARED_SECRET_NAME`) is wrong, the secret has no value, or the runtime account may not read it ([setup guide 6.1 and 6.2](setup.md#61-create-the-sign-in-secrets); for the edge secret, [setup guide 10.3](setup.md#103-the-shared-secret) step 2). An edge secret shorter than 32 characters stops the site at start-up.
- The message says the new version did not start: it may have refused a setting at start-up. [Read the logs](#8-troubleshooting) for `Invalid configuration:`; the lines after it name the setting (for example an `AUTH_SECRET` shorter than 32 characters). The deploy cannot check a secret's value beforehand, so this is where it first shows: the new version prints the problem and exits as soon as it starts.

Fix the cause and re-run the workflow.

**The smoke test fails with `PERMISSION_DENIED` on the edge secret**
The deploy account may not read it: grant Secret Accessor on that one secret ([setup guide 10.3](setup.md#103-the-shared-secret) step 2), then re-run the deploy. The new revision is already serving by the time the smoke test runs.

**The public address shows `Forbidden`, or the Worker answers 500 or 502** (only once the Cloudflare Worker is in use)
Tell them apart by the answer ([how to tell a gate refusal from an app error](#telling-a-gate-refusal-from-an-app-error)):

- `Forbidden` (403, plain text) on the public address: the secret in the Worker and the secret the site read at its last start differ, or the Worker does not carry one. See [rotating the shared secret](#rotating-the-shared-secret).
- 500 with `Edge is not configured: <NAME> is missing.` or `ORIGIN_URL is not a valid URL.`: the Worker is missing that setting. Look at `apps/edge/wrangler.jsonc` (`ORIGIN_URL`, `PUBLIC_HOST`; for production the origin may still be the marked placeholder) and the Worker secret `EDGE_SHARED_SECRET`. Fix, then deploy the Worker again.
- 500 or 502 on **every** page straight after the first Worker deploy: see the `cache: 'no-store'` note in [apps/edge/README.md](../apps/edge/README.md).
- 502 `The site is temporarily unavailable`: the origin gave no answer within 30 seconds (a very slow start, the service down, or a wrong `ORIGIN_URL`). Open the `run.app` address's `/api/health`; if it is healthy, try again, otherwise [read the logs](#8-troubleshooting).

**Everyone gets "Sign-in did not work" at the admin sign-in screen**
Most often `APP_BASE_URL` is not the address in the browser (a placeholder, a different domain, `http` for `https`, or `127.0.0.1` for `localhost`). The log shows `Invalid origin`. Correct the setting and redeploy, or open the address that matches. The smoke test does not catch this.

**"Sign-in is unavailable right now"**
The [audit log](#if-the-audit-log-cannot-be-written) could not be written.

**"Too many tries" for several people who hardly tried**
If a proxy such as Cloudflare is in front, set `TRUSTED_PROXY_RANGES` ([setup guide 6.5](setup.md#65-address-ranges-of-a-proxy-in-front-optional-later)).

**The code or authenticator set-up screen shows "Something went wrong"**
Several faults look the same on screen. **Read the logs before resetting any authenticator** (see "Reading the logs" below):

| The log shows | Cause | What to do |
| --- | --- | --- |
| `invalid tag` | The stored authenticator key cannot be read: the sign-in secret has changed | [Changing the sign-in secret](#changing-the-sign-in-secret) |
| `Database query failed:` naming `audit_logs` | The audit entry could not be written | [If the audit log cannot be written](#if-the-audit-log-cannot-be-written) |
| `Database query failed:` naming another table, or a connection code such as `ECONNREFUSED` | The database | Check Neon and `/api/ready` |

**`/api/ready` returns 503 with `"db":"down"`**
The app couldn't reach the database within 2 seconds.

- **Cloud:** Neon's free plan pauses an idle database and takes a moment to wake. Wait a few seconds and try again. The smoke test already retries each check 5 times, 2 seconds apart. If it keeps failing, check the Neon dashboard and the secret's value.
- **Local:** check that the database container is running, with `docker compose ps`.

**The deploy fails at "Migrate database and load reference data"**
Nothing was deployed. Read the step's log:
- `PERMISSION_DENIED` on the secret: run the deployer command in [setup guide section 3.8](setup.md#38-store-the-database-connection-strings-in-secret-manager).
- `ERR_MODULE_NOT_FOUND`: the packages the seed depends on weren't built; the "Install database tools" step does that.
- `DATABASE_URL: is not set` or `DATABASE_URL: must start with postgres://`: the secret named by `DATABASE_URL_SECRET` is empty or holds something else.
- `Database query failed:` with a connection code (`ECONNREFUSED`, `ENOTFOUND`, `CONNECT_TIMEOUT`), or `28P01` (wrong password): check the Neon dashboard and the secret's value, then re-run the workflow.
- `Database query failed:` with another code, from a migration: fix the migration in a new commit. Don't edit one that has already been applied anywhere. The log gives the statement and the [code](#database-errors-in-the-logs), not the database's own message; to see that, run the statement yourself against a copy of the database (for example a Neon branch).

This step uses only the database address. The site's other settings are checked when it starts, at "Deploy to Cloud Run".

**A policy route returns 404, or policy URLs are missing from `/sitemap.xml`**
The route and sitemap use rows from the `policies` table. Run [the migrate and seed commands](#storefront-schema-and-content-readiness) against the intended database; deploys do this automatically.

**A storefront page fails while catalog or policy data is being read**
Run [the migrate command](#storefront-schema-and-content-readiness) for the database named by `DATABASE_URL`. The `/api/ready` endpoint checks connectivity only; it does not check the full application schema.

**The first request after a quiet period is slow**
That's a **cold start**: Cloud Run is starting an instance from zero, which typically takes a second or a few seconds ([startup CPU boost](adr/0025-admin-frame-and-look.md#cost-of-the-start-up-boost) shortens it). It's the trade-off for scaling to zero and paying nothing while idle.

**Reading the logs**

```sh
gcloud run services logs read <SERVICE> --region asia-south1
```

Or, in the Google Cloud console, open **Cloud Run → `<SERVICE>` → Logs**.

#### Database errors in the logs

A failed database query carries everything it was sent: session tokens, password hashes, encrypted authenticator keys, email addresses and typed text. The server, `db:migrate` and `db:seed` remove all of that before logging. What you see is:

```text
Error: Database query failed: select ... from "sessions" where "sessions"."token" = $1 (code 42P01)
```

- The query keeps its `$1` placeholders. The values, and the database's own message and detail (which can repeat a row's values), are **not logged**.
- The code tells you what happened. Common ones: `42P01` a table is missing and `42703` a column is missing (run the migrations); `23505` a duplicate value; `23503` a row that something else refers to; `28P01` wrong password; `53300` too many connections; `57014` cancelled or timed out; `ECONNREFUSED`, `ENOTFOUND` or `CONNECT_TIMEOUT` the database could not be reached. The full list is in the [PostgreSQL error codes](https://www.postgresql.org/docs/current/errcodes-appendix.html).
- A `digest` beside the error is the number shown on the error screen, for matching a report to a log line.
- This covers what the app writes with `console.error` and `console.warn` and the sign-in library's log. When adding logging, use those; text written another way is not checked.

**The deploy fails at the "auth" step**
- Check `GCP_WIF_PROVIDER` and `GCP_DEPLOY_SA` against [setup guide section 3.9](setup.md#39-let-github-actions-log-in-workload-identity-federation).
- Check that `<GITHUB_OWNER>/<REPO>` in the provider condition matches the repository exactly.
- New permissions can take up to 5 minutes. Re-run the workflow.

**The deploy fails with "permission denied" on `--allow-unauthenticated`**
- The deployer needs `roles/run.admin` ([setup guide section 3.7](setup.md#37-create-the-two-service-accounts)).
- If your Google account belongs to a company organisation, an organisation policy may block public services. Ask the organisation admin.

**The deploy workflows don't start at all**
- Check that `GCP_PROJECT_ID` is set ([setup guide section 5.1](setup.md#51-repository-variables)).
- Check that `deploy-staging.yml` is on `main` ([setup guide section 5.4](setup.md#54-things-to-know)).

**`docker compose up --build` fails while downloading packages**
See the registry note in section 1.

---

## 9. Costs

The rule is ₹0 a month until the business grows a lot ([setup guide section 12](setup.md#12-staying-free)). A budget alert ([setup guide section 3.4](setup.md#34-set-a-500-monthly-budget-alert)) catches surprises.

| Service | Why it should stay cheap | Check current pricing |
| --- | --- | --- |
| Cloud Run | Scales to zero instances when idle, and charges only while starting, handling requests and shutting down. Expected to stay within the free tier at our expected traffic, [startup CPU boost included](adr/0025-admin-frame-and-look.md#cost-of-the-start-up-boost). | <https://cloud.google.com/run/pricing> |
| Google data sent to visitors | No free amount from Mumbai. Expected to be tiny for staging; review before the shop opens. | <https://cloud.google.com/run/pricing> |
| Cloudflare R2 (photos) | 10 GB free, then billed. | <https://developers.cloudflare.com/r2/pricing/> |
| Artifact Registry | 0.5 GB free. The cleanup policy keeps only the last 10 images. Expected to stay within the free tier, or cost a few rupees. | <https://cloud.google.com/artifact-registry/pricing> |
| Secret Manager | **Six active secret versions are free**, across both environments; more cost about $0.06 each a month. Disabled versions count; destroyed ones don't. So after adding a new version, destroy the old one. | <https://cloud.google.com/secret-manager/pricing> |
| Workload Identity Federation | No charge expected for this use. | Google Cloud IAM docs |
| Neon | Free plan. Pauses when idle. | <https://neon.tech/pricing> |
| Cloudflare Worker | Free plan: 100,000 Worker requests a day. Above that a paid plan is needed (about US$5 a month when written; check the page). Counts every page, image and sign-in. | <https://developers.cloudflare.com/workers/platform/pricing/> |

Free-tier limits change. Check each provider's current pricing page instead of relying on numbers written here.

To see how much space the stored images use:

```sh
gcloud artifacts repositories describe argiva --location=asia-south1 --format='value(sizeBytes)'
```

**The budget alert only sends email.** It does not switch anything off. If an alert arrives:

1. Check **Billing → Reports** in the console to see which service is costing money.
2. Lower `CLOUD_RUN_MAX_INSTANCES` if traffic is the cause.

---

## 10. Admin accounts and sign-in

The admin is at `<APP_BASE_URL>/admin`. Why it works this way: [ADR 0017](adr/0017-admin-sign-in.md) (sign-in) and [ADR 0016](adr/0016-pricing-module-and-approval.md) (pricing). First-time setup: [setup guide sections 6 and 8](setup.md#6-admin-sign-in-before-the-merge).

### Roles

| | Owner | Manager | Catalog Editor |
| --- | --- | --- | --- |
| See categories and charge templates, use Practice and help | Yes | Yes | Yes |
| Products, stock and prices | See [section 11](#11-products-stock-and-prices) | | |
| Change categories and charge templates | Applies at once | Sent to the Owner for approval | No |
| Approve or reject changes | Yes | No | No |
| Rounding and GST settings, staff | Yes | No | No |
| Authenticator code at sign-in | Required | Required | Not asked, unless they set one up in an earlier role |

### Signing in and being signed out

1. Email and password, or Google if configured.
2. First time, or after a password or authenticator reset: choose a new password (12 to 128 characters).
3. Owner and Manager: first time, set up an authenticator app and save ten backup codes; afterwards, enter the 6-digit code (or a backup code, which works once).

- A person is **signed out after 30 minutes without activity** (accurate to about a minute). Opening admin pages and saving count as activity. Typing in a form, or working in Practice, does not, so unsaved work can be lost.
- There is no maximum session length while someone stays active.
- **Sign out** ends that browser's sign-in only. To find it, tap your initials (**You**): top right on a phone, foot of the side menu on a computer. **Screen** there sets Light, Dark or System for that device.
- The admin needs JavaScript.
- Practice is kept in that browser only, and **all of it is removed at sign-out**: made-up practice, copied categories with their charges, and real products copied with **Try in Practice** with their real saved prices and charges (hidden charges too). The "you have tried it" ticks stay.
- A session that ends by itself (30 minutes idle, deactivation, a password or authenticator reset) removes nothing at that moment: the practice goes **when the sign-in screen is next opened on that device**, which anyone signing in there passes through. If someone else could read the browser's stored data before then, open the admin on that device, or clear the site's data in the browser.
- A Practice tab left open while another tab signs out shows that practice was cleared and asks for a reload; it keeps nothing again, even for a change made before the browser told it.
- Practice photos are shown from the device while the page is open. They are never uploaded and not stored: only their places and descriptions are kept until sign-out, so after leaving the page a practice photo shows as "not kept". Practice publishing changes nothing outside practice.

### Adding staff

The Owner opens **People**, enters the name, email and role, and presses **Add person**. A temporary password is shown **once**. Give it to the person privately (nothing is emailed). It does not expire; they must replace it at first sign-in. If it is lost, use **Reset password**.

- A person's name and email cannot be edited. For a wrong email, deactivate that entry and add the person with the correct one.
- A role change applies at their next click. The menu may show the old entries until the page is reloaded; the pages themselves already refuse.
- **Deactivate** signs the person out at once and stops them signing in. **Reactivate** restores them. People are never deleted.
- The last active Owner cannot be deactivated or made another role.
- Keep at least two Owners if you can.

### Limits and lockouts

All counted in the database, so they apply across all running copies of the site.

| What | Limit | What happens | Ends |
| --- | --- | --- | --- |
| Wrong passwords for one person (sign-in, authenticator set-up and password change together) | 10 in a row | Password checks refused for **15 minutes**, even with the right password | After 15 minutes, or a password or authenticator reset |
| Wrong authenticator or backup codes for one person | 10 in a row | Code step refused for **15 minutes** | After 15 minutes, or an authenticator reset |
| Sign-in attempts from one network address | 3 in 10 seconds | "Too many tries" | After a few seconds |
| Code entries by one person | 5 a minute | "Too many tries" | After a minute |
| Starting authenticator set-up | 3 a minute | "Too many tries" | After a minute |
| Changing your own password | 5 a minute | "Too many tries" | After a minute |

Anyone who knows a staff email can lock that person's password for 15 minutes by guessing wrongly 10 times. The password lock does not stop Google sign-in. A password reset ends the lock, but the person gets a new temporary password and the guesser can try again.

### Resets

| Problem | What to do |
| --- | --- |
| Someone forgot their password, or wants it changed | An Owner: **People → Reset password**. They are signed out and get a temporary password |
| An Owner needs their own password reset | Another Owner does it, or run the [Owner command](#the-owner-command) with `reset-password`. You cannot reset your own password or authenticator on the People screen |
| Someone lost their phone but has backup codes | On the code screen, use a backup code |
| Phone lost and no backup codes, or **all backup codes used** | An Owner: **People → Reset authenticator**. They get a temporary password from you, choose a new one, set up the app again and get new codes. There is no way to make new backup codes only |
| The only Owner lost their phone and codes | Owner command with `reset-code`. It prints a temporary password once |
| The only Owner wants to move to a new phone | Same: Owner command with `reset-code` |
| A password or phone may be in the wrong hands | **Reset authenticator**: it replaces the password too and signs them out. For a Catalog Editor use **Reset password** instead: they are never asked to set the app up again, so removing it only takes protection away. Or deactivate them. If they sign in with Google, they must secure that account too |

**Reset authenticator also replaces the password.** Without an authenticator the password is the only protection, so the old one stops working and you get a temporary one, shown once. Call the person first to be sure the request is really theirs, and give them the password in person or by phone. **Ask them to choose a password they have never used here:** the site cannot yet refuse an old one, and a stolen old password would work again.

**Changing your own password** is only offered at the forced step, after a temporary password. At any other time, ask another Owner to reset it, or use the Owner command.

Before the first authenticator code is confirmed, the password is the only protection: whoever signs in first sets up the authenticator. If someone else may have done that, use **Reset authenticator**.

### The Owner command

Runs on your computer against the database named in `DATABASE_URL`. It acts only on Owners. Prepare as in [setup guide 8.1 and 8.2](setup.md#81-prepare-your-computer). Then run **only the one command you need**. Each acts at once.

New temporary password for an Owner:

```sh
npx --loglevel=error pnpm@12.16.1 owner-account reset-password --email <OWNER_EMAIL>
```

Remove an Owner's authenticator, so they can set up a new one. This also replaces their password and prints a temporary one, once:

```sh
npx --loglevel=error pnpm@12.16.1 owner-account reset-code --email <OWNER_EMAIL>
```

Add a new Owner (works only when no Owner is active):

```sh
npx --loglevel=error pnpm@12.16.1 owner-account create --email <NEW_EMAIL> --name "<Name>"
```

When you have finished, make the terminal forget the database address (repeat step 8.2 before another command):

```sh
unset DATABASE_URL
```

Check the `Database:` line each command prints. **Never type `pnpm owner`**: that runs npm's own `owner` command, which contacts the public package registry.

### If every Owner is deactivated

The admin prevents this, so it can only follow a direct change in the database. Run `owner-account create` with an email that **has never been added**; an existing email is refused, and `reset-password` refuses a deactivated Owner. Sign in as the new Owner and reactivate people under **People**.

### Approvals and pricing settings

- A Manager's change waits until an Owner approves or rejects it. A newer request for the same item replaces the older one. Saving an item as it is now takes back the Manager's own waiting request; another person's request stays, and the screen says it is still waiting. If the item changed after the request was made, approval is refused: reject it and ask for it again.
- Categories and templates are deactivated, never deleted. Every category rate is kept in the rate history.
- Limits: GST rate 0% to 40%; percentage charges up to 1000%; 20 charges per item. The GST number's format is **not** checked, so check it yourself. Confirm the GST rate with your accountant (TODO(owner)).
- The ₹1, ₹10 or ₹50 rounding applies to the price before GST. With GST on, the total is then rounded to the nearest rupee.
- A Manager's **product** prices are approved in the same list ([section 11](#11-products-stock-and-prices)). Changing a silver rate, charge, rounding or GST makes a waiting price that depended on it impossible to approve.
- The shop does not use these prices yet.

### The audit log

Recorded: sign-ins and refused sign-ins, code checks, password changes, staff changes, Owner command actions, category, template and settings changes, size, occasion and style lists, products (saved, copied, archived, restored), sizes, stock, pieces, the low-stock limit, product prices, offers, and change requests with their decisions. An email nobody has is recorded as `unknown`, without the typed text. Not recorded: attempts stopped by the "too many tries" limits, badly formed requests, passwords typed on the authenticator set-up screen (wrong ones still count towards the lock), sign-outs and idle sign-outs.

Read it on **History** in the admin ([section 15](#15-changing-prices-offers-and-history)): the Owner sees everything, a Manager sees prices, products and stock. The database itself is **not protected** that way: whoever holds the database connection string (or can open the database in Neon) can read it, including staff names and emails, and can change it. Limit who has that access. To read the raw entries, in the Neon SQL editor:

```sql
select a.created_at, a.action, coalesce(u.email, '-') as who, a.entity_type, a.entity_id, a.details
from audit_logs a left join users u on u.id = a.user_id
order by a.created_at desc limit 100;
```

- It is **add-only because the app never changes or deletes entries**. The database itself does not prevent it: anyone with the database connection can.
- It is never trimmed, and **it grows under attack**: every refused password adds a row. The per-address limit slows one source, not many. Watch the database size if you see many `sign_in.password_failed` rows. How long to keep entries is not decided (TODO(owner)).

### If the audit log cannot be written

The admin refuses rather than act without a record:

- password sign-ins fail with "Sign-in is unavailable right now", and Google sign-ins fail too;
- codes are not accepted, and password, staff, category and settings changes are not saved;
- the Owner command reports that nothing changed.

Wrong passwords and codes are still counted. There is no switch to turn the log off. To recover:

1. Read the logs ([section 8](#8-troubleshooting)). A successful password or Google sign-in that could not be recorded logs `the audit entry could not be written` with the database's error code. On the code and set-up screens look for `Database query failed:` naming `audit_logs`; category, settings, product and stock saves log `pricing admin: the transaction failed`; otherwise look for a database error. A refused wrong password may log nothing about it.
2. Check the database in the Neon dashboard: is it available, and within its storage limit?
3. Run [`db:migrate`](#storefront-schema-and-content-readiness) against that database, in case a table is missing. Check that nobody changed the database user's permissions.
4. Try signing in again.

### Changing the sign-in secret

Change `AUTH_SECRET` only if it may have leaked. Tested effects:

| What | After the change |
| --- | --- |
| Signed-in people | **Everyone is signed out** |
| Passwords | Still work |
| Authenticator apps | **Stop working.** The stored keys are encrypted with the secret and can no longer be read. The code screen shows "Something went wrong" |
| Backup codes | **Stop working** ("That backup code is not right"), and each try counts towards the code lock |
| A Google sign-in in progress | Fails; start again |

To change it:

1. Make sure you can run the [Owner command](#the-owner-command) against this database, and know an Owner's email.
2. Add a new value (staging shown; use the production secret for production):

   ```sh
   openssl rand -base64 48 | tr -d '\n' | gcloud secrets versions add argiva-staging-auth-secret --data-file=-
   ```

3. Re-run the latest deploy, then [confirm the new version is serving](#confirm-a-new-version-is-serving). Until it is, running copies may still use the old value.
4. Run `owner-account reset-code` for one Owner. It prints a temporary password once.
5. That Owner signs in with it, chooses a new password, sets up their authenticator, and uses **People → Reset authenticator** for **every** other person who had one, including other Owners.
6. Give each of them their temporary password. They sign in with it, choose a new one and set up again.

#### Confirm a new version is serving

A deploy creates a new **revision**. List them and the traffic each receives:

```sh
gcloud run revisions list --service <SERVICE> --region asia-south1
```

The newest revision must be created after you changed the secret, be healthy, and be the one serving. If traffic was pinned during an earlier [rollback](#7-rollback), it **stays on the old revision**. Send it to the newest one:

```sh
gcloud run services update-traffic <SERVICE> --region asia-south1 --to-latest
```

#### If the change was a mistake

Add the previous value back as a new version. Authenticators that were not reset or set up again then start working again (any set up while the new value was in use must be reset).

1. Find the earlier version number:

   ```sh
   gcloud secrets versions list argiva-staging-auth-secret
   ```

2. Replace `<N>` with that number and run the block. It adds nothing if the old value cannot be read:

   ```sh
   OLD_VALUE="$(gcloud secrets versions access <N> --secret=argiva-staging-auth-secret)"
   if [ -n "$OLD_VALUE" ]; then
     printf '%s' "$OLD_VALUE" | gcloud secrets versions add argiva-staging-auth-secret --data-file=-
   else
     echo "Nothing added. Check the version number."
   fi
   unset OLD_VALUE
   ```

3. Check that `versions list` now shows a new, enabled version. Only then re-run the latest deploy, and [confirm it is serving](#confirm-a-new-version-is-serving).

---

## 11. Products, stock and prices

For day-to-day work in the admin. Nothing is set up in advance, and **shoppers see a product only once it is published**. Photos and publishing are in [the photos section below](#photos-and-publishing). Why it works this way: [ADR 0018](adr/0018-product-and-stock-model.md) and, for the screens, [ADR 0026](adr/0026-product-screens-and-preview.md). The Help page and the Products tab in Practice explain and rehearse the same rules.

### Who can do what

| | Owner | Manager | Catalog Editor |
| --- | --- | --- | --- |
| Create, edit and copy draft products | Yes | Yes | Yes |
| Add pieces, change stock numbers, mark sold, withdraw | Yes | Yes | Yes |
| Put a sold or withdrawn piece back | Yes | Yes | No |
| Set a product price | Applies at once | Waits for the Owner | No |
| Change charges for a product, or for a piece that has no price | Yes | Yes | No |
| Change that clears or removes a saved price (a weight used to work out a price, one piece's charges, removing a priced size) | Yes | No | No |
| Change the weight of a one-off piece with a typed price (the price stays) | Yes | Yes | No |
| Archive and restore products | Yes | Yes | No |
| Size, occasion and style lists, overall low-stock limit | Yes | Yes | No |

A Catalog Editor does not change the details or photos of a published product, but still restocks it. Only the Owner and Managers publish and unpublish.

### Entering a product

1. Once: on **Size lists and tags**, make the size lists, occasions and styles you use. A product can also have "one size" and needs no list.
2. If you will price from the weight, add a silver category first, under **Categories**.
3. **Products → Add product** opens one sheet, **Quick add**: photos (held on the phone until you save), name, category, code, silver, sizes with how many and price, description and care. Choosing a category fills in the next free code and, if it can, the care text of the newest product in that category. Check both.
4. Save it:

| Role | Buttons | What happens |
| --- | --- | --- |
| Owner | **Save as draft**, **Save and publish** | Prices apply at once. |
| Manager | **Save as draft**, **Save and send price** | A price goes to the Owner either way. The product stays a draft. |
| Catalog Editor | **Save draft** | No price is asked for. |

A button that cannot act says what is missing beside it. **More details** in the sheet holds **Work it out from the weight** (Owner and Manager) and **Save draft and open the full page**. If a photo fails, the product is kept as a draft, the sheet says how many photos did not upload, and **Try again** carries on without making a second product. If no answer comes back, look in Products before sending it again.

Quick add makes a product where all pieces of a size are the same. **For one-off pieces**, give the sheet a name, category and silver, set **How many** to 0 and leave the price empty, then use **Save draft and open the full page**. On the page, under **Sizes and stock**, choose **Each one is different: its own weight and code**. This choice locks once there is a piece, stock or a price.

### The product page

Everything about a product is on one page: **Photos**, **Basics**, **Sizes and stock**, **Price** and **More details**, with the publishing bar at the foot. Old addresses ending `/photos`, `/sizes` or `/check` lead to the matching part of the page, and `/products/new` opens Quick add.

- **Words and ticks save by themselves.** Typed text is saved after a short pause and on leaving the box. A line at the top says **Saving…**, **All changes saved**, or what is wrong.
- **Prices, stock, sizes, pieces, offers and charges never save by themselves.** Press their button. The size table has one Save for all its rows. Photos upload as soon as you choose them, but a photo description needs **Save description**.
- **Not saved.** A field that could not be saved says why and offers **Try again**. What was typed is kept on that phone, for the person who typed it, and sent when the connection or the sign-in is back. Open the product to send it: other screens say "changes are waiting". The product's own page is the only place that sends them.
- **Typed prices, table rows, new pieces and photos still uploading are not kept on the phone.** They are lost if the page is closed, which asks first. Save them before leaving.
- **Two people.** If someone else changed the same field, nothing is written over. **Compare** shows both, and you choose. Changes to other fields are simply shown, with who made them. In the size table and the price boxes, a row that changed while you were typing offers **Keep mine** or **Use saved**.
- **Signing out** removes what is not saved on that phone, and asks first. Another person signing in on the same phone also removes it. If the phone cannot keep it, the page says to stay open until saved. Leaving a page with something at risk asks first.
- **Preview** (in the bar) opens the product as a shopper would see it, in another tab, after saving the fields. Nobody outside staff can see it. Choose **Page** or **In a list**, **Phone** or **Computer**; the Owner and Managers can switch **Waiting prices** on. Typed prices and rows not yet saved are not in it, and it asks first.
- **Publish** (Owner and Managers) appears when nothing is missing. Until then the bar lists what is **Missing**, and each word is a link to the box that fills it.
- **Undo.** After **Publish** or **Archive** (from the product page, or publishing from Quick add) a message offers **Undo** for 10 seconds. Undo of Publish makes it a draft again. Undo of Archive puts it back as it was, and live again only if it can still be published. Field edits have no Undo: change the field back.
- The **…** button holds **Unpublish**, **Copy product** and **Archive**, as far as your role allows.
- **Copy product** makes a new draft with the same details, silver, sizes, weights and charge changes, without photos, prices, stock or pieces. Use it for another silver type or finish. It is refused while the product's silver category or shop category is deactivated.
- **Archive** hides a product and keeps it; nothing on it can change until **Bring back as a draft**. Archiving sets aside prices and offers waiting for it: they must be sent again.
- A Catalog Editor sees a live product's details and photos locked, and can still change stock.
- Occasions and styles are retired, never deleted; so is a size that a product uses. For their names and the overall low-stock limit, the later save wins.

### Finding a product

**Products** searches by name, product code or piece code; a whole code followed by Enter opens it at once. There are chips (All, Drafts, Needs price, Waiting, Low stock, On offer, Live, Archived), filters and a sort. It shows 50 at a time, with **Show 50 more**. Without a connection the search looks only through the rows already loaded.

### Stock every day

- Restocking never waits for the Owner: change the number in the size table and press its Save, add pieces, or use **Mark ... sold** and **Withdraw ...**. A sale in the shop does not change online stock by itself.
- Piece codes (such as `CODE-3`) are never used again.
- With typed prices and one-off pieces: if the size has a price, a new piece takes it and is available at once. Otherwise it waits. Saving or approving a size price also prices that size's waiting pieces. A piece that already has a price keeps it. A piece put back without a price takes its size's, if there is one.
- A piece priced from its weight waits until it is priced itself.

### Prices and approvals

- The Owner's price applies at once. A Manager's price appears on the Owner's **Today** under **Approvals waiting**, with the old and new price. The old price stays until approval. A Catalog Editor does not see waiting prices or offers.
- **Saving a size's price does not price a piece whose own price is waiting** for the Owner. If the Owner rejects that request, price the piece by itself.
- **A new weight is refused while a price for that size waits** for the Owner, for those who may not clear prices (the price was worked out from the old weight). Ask the Owner to decide it first.
- **Publish never puts an unseen price live.** If a price changed since it was last on your screen, it says "The price changed, so nothing was published. Check it, then publish again." Look at the price, then press Publish again.
- Approval is refused if the weight, rate, charges, rounding, GST or the price itself changed meanwhile. The request stays listed until the Owner rejects it; the Manager then sends it again.
- **A saved price never changes by itself.** A new silver rate, charge, rounding or GST setting leaves saved prices alone. A silver category that has been deactivated still prices the products that already use it.
- **Changing the weight of a piece or size priced from its weight clears its price** (and changing one piece's charges clears that piece's). A cleared piece that was on sale waits again until priced.
- **Only the Owner can clear or remove a saved price.** A Manager or Catalog Editor sees that item read-only, or is refused with "This has a saved price, so only the Owner can change it. Ask the Owner to make this change." The Owner then opens the product and makes the change. This covers the weight of a priced piece or size that is priced from its weight, a priced piece's own charges, and removing a priced size. A price only waiting for approval does not count, and a Manager still sends new prices for approval.
- **A piece's own charges come first.** A new silver category, or removing or leaving out a product charge, is refused while a piece that is for sale or waiting for a price changes that charge. Open **More details → Offers and charges**, set it back to "Keep as usual" for the pieces named and save (this clears their prices, so for a priced piece only the Owner can), then make the change.
- **"... changes a charge that is no longer there"** (for example after a charge is removed from a silver category): open the product's **More details → Offers and charges** page. For the product, choose **Save charges** under "Charges for this product"; for one piece, open "Charges for CODE only" and choose **Save charges for CODE**. Saving drops the change to the missing charge. Do the product first. For a piece with a saved price, only the Owner can save its charges.
- A Catalog Editor can never change or remove a saved price, or change charges. On a priced draft they can still change the silver category (when no charge changes would be lost) or the "per pair" setting; the saved amounts stay as they are, so check them.

### Low stock

- A product is low when it has the limit or fewer left. Where all pieces of a size are the same, one low size is enough. For one-off pieces, the available pieces are counted together, once the product has had a piece. Archived products never show.
- The limit is 1 until changed on **Size lists and tags** (all products) or under **More details** on a product (that product).
- **A draft with no stock yet can appear here too**, as well as under Drafts or Waiting for a price.
- Today shows the first five drafts, products waiting for a price (Owner and Manager) and low products. **Products** has matching chips and a search.

### Photos and publishing

Photos are kept in Cloudflare R2 online (a local folder on a developer's computer). One-time set-up, with the costs, is in [setup guide section 9](setup.md#9-photo-storage-cloudflare-r2-optional). Why it works this way: [ADR 0019](adr/0019-photo-storage-and-publishing.md). Shoppers see none of it until stage 4.

**Adding photos.** On the product's page under **Photos** (a piece's own photos are in its row), or in Quick add: up to 5 for the product and up to 5 for each piece. JPEG, PNG or WebP, up to 10 MB each. The first photo is the main one. Reorder, describe (for screen readers; filled from the product name) and replace or remove. The server rewrites every picture: location and other hidden data are removed, and only smaller WebP copies are kept, never the original. A person may start at most 30 uploads in 10 minutes.

**Publishing.** The Owner and Managers use **Publish** in the bar at the foot of the product page (the Owner also has **Save and publish** in Quick add). It checks: name, code, shop category, at least one photo of the product itself (a piece's photo does not count), silver, description, care instructions, and a priced size with stock (0 is fine) or, for one-off pieces, an available piece. It is also refused while the shop category or silver category is deactivated, when a price changed since it was on the person's screen, and, on the live site, while the product has a sample photo. While a product is published its details and photos cannot lose the needed items: the screen says which and to unpublish it first. Replacing the last photo is fine. Archiving unpublishes a product, and bringing it back gives a draft. A published product that sells out stays published. **Publishing shows the product and its photos in the shop; unpublishing hides them** (the server refuses the photos at once, and no shared cache may hold them; only a browser that already loaded a photo may keep it, for up to an hour).

**Practice.** **Practice → Products** runs the same list, Quick add, product page and preview on made-up products, plus practice prices, size lists, silver and approvals. **Try as** switches between Owner, Manager and Catalog Editor. Nothing is sent to the shop. Practice pictures are shown from that device only, never uploaded and not stored, so after you leave the page they read "Photo not kept". Practice data is removed from the device at sign-out; a session that ends by itself clears it when the sign-in page next opens on that device. To copy a real product into Practice, open **More details → Offers and charges** (Owner and Manager) and press **Try in Practice**.

**Not yet proven.** A real upload to R2 has not been tried by the agent. After creating the account ([setup guide section 9](setup.md#9-photo-storage-cloudflare-r2-optional)), the owner confirms on staging: add a photo to a draft from a phone, see it appear, publish, unpublish. If it fails, use the table below and the logs.

#### When photos do not work

| What you see | Likely cause and what to do |
| --- | --- |
| The Photos part says uploading is off | None of the four R2 variables are set on that environment (or the site is not run locally with a storage folder). Set up section 9 and redeploy. |
| "Photo uploads need all four variables or none" at deploy | Only some of the four R2 GitHub variables are set; the deploy stops and names the missing ones. Set all four or none. |
| Upload fails straight away in the browser, nothing in the logs | The bucket's cross-origin (CORS) rule does not list the exact site address, `PUT` or `content-type`. Fix it in the bucket settings. Remember to edit it when the site address changes. |
| Upload says it could not be saved or checked | The file was not found, or its size did not match what was announced (for example a wrong bucket name, a key without write access, or an upload cut off). Check the logs for "an upload could not be read" or "storage not reached". |
| A saved photo is a grey box or missing, though it was there | Delivery answers 404 for **any** read problem. **R2 down, a wrong bucket name or wrong keys all look like a missing file.** Look in the logs for "a stored photo could not be read", check Cloudflare's status page, and check `R2_BUCKET`, `R2_ACCOUNT_ID` and the two secrets. Photos are not lost while R2 is down; they return when it is back. |
| Publish says "The price changed, so nothing was published" | Someone saved or approved a price after the page was drawn. Check the price, then publish again. |
| A field says "Not saved" | Read the reason beside it and press **Try again**. With no connection it is sent when the connection returns; keep the product page open, or open it again, on the same phone. |
| "changes are waiting" on other screens | Open the product it names. Only that page sends them. |
| Preview does not open | The browser may block new tabs: use **Open the preview** when it is offered. Preview needs a connection. |
| "Busy" or "too many" | Too many pictures are being processed at once (more than 3 waiting), or someone started more than 30 uploads in 10 minutes. Wait a few minutes. |
| The site restarts during uploads | Memory. Processing the largest allowed picture needs about 370 MB; the deployed service uses 1 GiB. If you lower it, uploads can crash the site. |
| A photo removed or changed still shows for someone | The browser may keep a photo for **up to 1 hour**, even after sign-out; photos on a shared device may stay that long. The names change on each upload, so the new picture appears at once; only a removed photo's old copy lingers. |

**Files left behind in storage.** Nothing deletes these by itself except where noted. They do no harm and are never shown.

- `pending/…`: an upload that was never attached (the person left, a `PUT` arrived late, or removing the file after saving failed). The bucket's 1-day rule on `pending/` removes them online. Locally, the files of expired upload rows are removed automatically the next time anyone starts an upload; only files with no row (a late `PUT`, or a failed removal) need deleting by hand.
- `photos/<product>/<photo>/…` with no row in `catalog_photos` (a failed save, or a photo whose row was removed): safe to delete once you have checked no row has that `key_prefix`. Nothing does this automatically.
- `.tmp-<uuid>` files (hidden, in the local folder only, a developer's computer): left by an interrupted local upload. Delete them.

**Cleaning up expired upload rows.** Rows in `catalog_photo_uploads` older than their `expires_at` are removed 20 at a time whenever anyone starts another upload. A large number can be left if nobody uploads for a long time; they are harmless.

**Audit.** Photos and publishing are in the audit log as `photo.added`, `photo.replaced`, `photo.reordered`, `photo.removed`, `photo.alt_changed`, `product.published` and `product.unpublished`.

---

## 12. Cloudflare Worker and shared secret

Once the domain is live, visitors reach the site through a Cloudflare Worker (`apps/edge`), which adds a shared secret that the site checks ([ADR 0020](adr/0020-cloudflare-worker-in-front-of-cloud-run.md), setup in [setup guide section 10](setup.md#10-domain-and-cloudflare)). **Not yet tried against a real Cloudflare account**, so treat these steps as untested until you have done each once on staging. Run the `wrangler` commands from `apps/edge` after you have run `wrangler login` once.

### Telling a gate refusal from an app error

- **A gate refusal** is answered by the site's proxy before any page runs: status **403**, `content-type: text/plain`, body exactly `Forbidden`, header `cache-control: no-store`. No cookies. It means the request did not carry the right `x-argiva-edge` value.
- **An app error** has its own page (HTML) or JSON, and appears in the Cloud Run logs. A 403 with a page is not the gate.
- `/api/health` and `/api/ready` are never refused, so a healthy `/api/health` with a `Forbidden` everywhere else points at the secret, not at the service.

```sh
curl -si <RUN_APP_URL>/ | head -n 8
```

### Rotating the shared secret

Rotate it if it may have leaked, and otherwise rarely. The site accepts **one** value at a time, and the Worker sends **one** value, so for a while they disagree and visitors see `Forbidden`. That cannot be removed with the current design. Know exactly when it happens: the deploy gives the site `EDGE_SHARED_SECRET=<name>:latest`, and Cloud Run reads `latest` **whenever an instance starts**. So from the moment the new version exists in Secret Manager, any instance that starts (a cold start, or extra capacity under load) takes the new value, while the Worker still sends the old one. Visitors can get `Forbidden`, possibly from some instances only, until the deploy at the end finishes and every instance has the new value. Do it at a quiet time, staging first (production uses `argiva-production-edge-secret` and `--env production`).

1. Generate a value and send it to **both** places back to back, in one block, so the Worker catches up within seconds of the new version existing:

   ```sh
   cd apps/edge
   EDGE_SECRET="$(openssl rand -base64 48 | tr -d '\n')"
   printf '%s' "$EDGE_SECRET" | gcloud secrets versions add argiva-staging-edge-secret --data-file=-
   printf '%s' "$EDGE_SECRET" | npx wrangler secret put EDGE_SHARED_SECRET --env staging
   unset EDGE_SECRET
   ```

2. **Immediately** re-run the latest deploy for that environment, so a new revision starts with the new value, and [confirm it is serving](#confirm-a-new-version-is-serving). The deploy's smoke test reads `latest`, so it passes. Until this deploy has finished, instances that were already warm still hold the old value and refuse the Worker (`Forbidden`).
3. Check: the public address works; `curl` to the `run.app` address without the header still gives 403.

If the public site stays `Forbidden`, the two values differ: repeat step 1 and then step 2. To undo, add the previous value as a new version of the secret (see [the sign-in secret's undo steps](#if-the-change-was-a-mistake) for the commands, with this secret's name), put that same value into the Worker with `wrangler secret put` straight away, then re-run the deploy. Doing the Worker second would leave a mismatch while the old value is still in the Worker.

A later improvement would pin a version number in the deploy instead of `latest`, so a new value would reach the site only when you deploy. That removes the cold-start effect; it is a code change that is not made yet.

### Rolling back the Worker

If a Worker deploy broke the site, send the last working version back from `apps/edge`:

```sh
npx wrangler rollback --env staging      # or --env production
```

It asks which version, or goes to the previous one. Then open the public address. A rollback of the Worker does not change the shared secret. If the Worker is the problem and you cannot roll back, remove its custom domain in the Cloudflare dashboard (**Workers & Pages → the Worker → Settings → Domains & Routes**) only as a last resort: visitors then cannot reach the site at all.

### Refreshing Cloudflare's address list

Cloudflare's published ranges change now and then. Every few months, or after an unexplained rise in sign-in lockouts:

1. Open <https://www.cloudflare.com/ips/> and copy **all** IPv4 and IPv6 ranges, comma-separated, no trailing comma.
2. Compare with the GitHub variable `TRUSTED_PROXY_RANGES` in each environment. If they differ, update it and re-run the latest deploy ([setup guide 6.5](setup.md#65-address-ranges-of-a-proxy-in-front-optional-later)).

A range that is missing makes the site see Cloudflare's address instead of the visitor's for some visits, so those visitors share a sign-in limit.

### If Cloudflare is down

The public site is down with it; nothing in this repository can change that. Check <https://www.cloudflarestatus.com>. The site itself is still running, and you can reach it at the `run.app` address by sending the shared secret, from your terminal:

```sh
SECRET="$(gcloud secrets versions access latest --secret=argiva-staging-edge-secret)"
curl -si -H "x-argiva-edge: $SECRET" <RUN_APP_URL>/ | head -n 12
unset SECRET
```

A browser cannot add that header, and the admin sign-in at the `run.app` address would not work anyway (sign-in accepts only the `APP_BASE_URL` address). So this is for checking that the site is healthy, not for working in the admin. If Cloudflare is down for long, the only fix is to wait.

## 13. Email

Mailboxes are on Zoho Mail's free plan; the DNS records are at Cloudflare. Set-up and the full list of records: [setup guide section 11](setup.md#11-email-zoho-mail).

To see what the domain publishes now:

```sh
dig +short MX argivasilvers.com
dig +short TXT argivasilvers.com
dig +short TXT zmail._domainkey.argivasilvers.com
dig +short TXT _dmarc.argivasilvers.com
```

| Problem | Check |
| --- | --- |
| Mail doesn't arrive | The MX records match the setup guide, and the message isn't in Zoho's spam folder |
| Your mail lands in spam or is refused | In Gmail, **Show original**: SPF, DKIM and DMARC should say PASS. In Zoho, DKIM should be Enabled |
| A new service must send as `@argivasilvers.com` | Set up its DKIM record first: DMARC is `p=reject`, so mail that fails both SPF and DKIM is refused |
| You need a sixth mailbox | Zoho's paid plans charge for every user, not only the sixth. Use an alias instead |

## 14. Coming-soon page and daily check

`SITE_MODE` in `apps/edge/wrangler.jsonc` decides what the domain shows. Only `"open"` shows the shop; anything else shows the coming-soon page, and the Worker never contacts the shop. Change it, then deploy that environment's Worker.

The **Site check** workflow runs once a day: it checks that `https://argivasilvers.com` answers with our page and that the mail records are still published. GitHub emails you when it fails.

- To run it now: **Actions → Site check → Run workflow**.
- GitHub pauses it after 60 days without activity in the repository. To restart it: **Actions → Site check → Enable workflow**.
- If the mail check fails, compare the records with [setup guide 11.2](setup.md#112-dns-records-at-cloudflare).

## 15. Changing prices, offers and history

**A price you publish, and an offer that is running, show in the shop at once.** Everything can be rehearsed in Practice first (in Practice, the **Products** tab, then **Prices**). Why it works this way: [ADR 0021](adr/0021-price-changes-offers-and-history.md) and [ADR 0027](adr/0027-price-batches.md). The Owner and Managers can use these screens.

### When the silver rate changes

Open **Prices → Rate change**.

1. Type the new rate and press **Next: check prices**. The Owner's rate is saved now. No price has changed yet. A Manager's rate is not saved.
2. Tick the prices to change. **why?** shows the sums behind one. Press **Next: publish** (a Manager: **Next: send for approval**).
3. Read the summary and confirm. The Owner's prices apply at once. A Manager's go to the Owner with the new rate, as one batch.

The same check lists prices that no longer match after a change to charges, rounding or GST. Today and the menu show how many there are.

- **Typed by hand** starts unticked. Choose **Keep my price** or **Use worked-out price**, then tick it.
- **A price already waiting for the Owner** starts unticked too.
- **A row that can't be ticked** says why, for example a missing weight. Its saved price stays.
- **Some prices were left out:** they changed while you were looking, or a piece was sold. Check them again.
- More than 200 are sent in groups of 200. If the connection drops, try again: nothing is published twice.
- **There is no undo.** Find the old price in History and save it again.

### Approving a Manager's prices

On **Today** the batch is one card: **Approve all**, **Look at each** or **Send back**. The new rate is applied first. If it can no longer be applied, nothing is approved: send the batch back and ask the Manager to send it again. A price that no longer matches is left out and stays waiting.

### Changing many prices at once

**Prices → Change many** lists only products with a typed price. A product priced from its weight is not listed, even where a person typed its price by hand. Tick them and raise or lower by rupees or a percentage, or type a price into a row. A percentage follows your rounding rule. From **Products**, **Select**, tick products, then **Change prices**.

### Offers

For several products: **Products → Select**, tick them, **Put on offer**. For one size or piece: the product page, **More details → Offers and charges** (the address ends `/price`); that page also holds the charges of a product priced from its weight. A whole product takes a percentage off; a size or piece takes its own price before GST. **Prices → Offers** lists offers and ends them; **End offers** is also in the **…** of the ticked products.

- The most specific offer wins: a piece's, then its size's, then the product's.
- Dates are whole days in India, and the last day is included. Leave them empty to start now or to run until you remove it.
- An offer must be below the normal price. If the normal price later drops to it or below, the offer is ignored and the screen says so.
- A Manager's offer waits for the Owner.

### History

**History** shows who changed what and when, newest first, with filters for kind, person and date. The Owner sees everything. A Manager sees prices, products and stock, not staff or sign-ins. It can't be edited.

### If something looks wrong

| What you see | What to do |
| --- | --- |
| A new rate is saved but prices are the same | That is intended: publish them under **Prices → Rate change** |
| A price isn't listed | It already matches, or the product is archived, or the piece is sold or withdrawn. A price that was never set is in the product's size table or **Price** part |
| "Changed meanwhile" on a row, or a price left out | Someone changed the rate or price meanwhile. Check it and send it again |
| "Nothing was approved. These prices use ₹… a gram" | The rate changed after the Manager sent them. Send the batch back and ask for it again |
| An approval is refused as out of date | The rate, weight, charges or price changed after it was asked for. Reject it and ask for it again |
| An offer isn't running | Check its dates, whether a piece or size has its own offer, and whether it is below the normal price |

## 16. The shop's look, WhatsApp and samples

Why it works this way: [ADR 0022](adr/0022-shop-core-and-looks.md).

### Changing the look

[Looks](looks.md) explains how to make one, for example for a festival. A new look ships inside the app, so merge and release it first. Then, to wear it:

- **Online:** on github.com, **Settings → Environments →** `staging` or `production`, add the variable `SHOP_LOOK_ID` with the look's id, and deploy again (re-run the last deploy). To go back, delete the variable and deploy again. A value typed straight into Cloud Run disappears at the next deploy.
- **On your computer:** put it in your environment file and restart.

 Nothing else changes: products, prices and the admin are untouched. An unknown id stops the app at start-up with a message naming the setting.

### Ask on WhatsApp

**Settings, Ask on WhatsApp**, Owner only. It starts at **No**.

1. Choose **Yes** and type the number. Customers see it.
2. **Save WhatsApp setting.** Product pages, the footer and the contact page show "Ask on WhatsApp" on the shopper's next visit.

**No** removes every link and keeps the number for next time. Each change is in History. Rehearse it in Practice, under products, **Silver and settings**.

| What you see | What to do |
| --- | --- |
| "Enter the WhatsApp number first." | Yes needs a number |
| "That doesn't look like a phone number" | Type all 10 digits. Spaces, dashes and +91 are fine; for another country start with its code |
| The link doesn't appear | Reload the shop page. If it still doesn't, look in the logs for "the WhatsApp setting could not be read": the shop hides the link when the database doesn't answer |

### Sample products

Made-up products with computer-drawn pictures, each photo marked "Sample", for trying the design. Codes start `SAMPLE-`. The command refuses to run where `APP_ENV` is `production`, and the live site shows no sample photo even if one were there.

```sh
npx --loglevel=error pnpm@12.16.1 sample-shop add               # 12 products
npx --loglevel=error pnpm@12.16.1 sample-shop add --count 200   # for speed checks
npx --loglevel=error pnpm@12.16.1 sample-shop remove
```

It prints the database it will use and waits for you to type `yes`; anything else changes nothing. (`--yes` skips the question.) It needs an Owner ([setup section 8](setup.md#8-create-the-first-owner-and-check-sign-in)). It puts photos wherever the settings in that terminal say, so for staging it needs staging's photo storage settings as well as its database address.

## 17. Home page words and pictures, search and known limits

Why search and filters work this way: [ADR 0023](adr/0023-search-and-filters.md).

### The content file

`apps/web/src/shop-content.ts` holds what the home page says and shows. **Everything in it is a sample** for you to confirm. It is part of the app, so a change needs a developer, then a merge and a deploy.

| Entry | What it does |
| --- | --- |
| `headline` | The big line on the first screen |
| `leadCollection` | The collection listed first everywhere (`anklets`) |
| `priceShelvesRupees` | The "Shop by price" amounts (1000, 2000, 5000). A shelf shows only when something in stock is that price or less |
| `suggestedSearches` | The words offered in search (anklets, rings, jhumkas, gifts) |
| `openings` | The picture that opens each collection |
| `wornPicture` | The photo of anklets being worn, and its `credit`. `null` removes it |

The other home page text (family story, gifts, silver guide, packing video) is in `apps/web/src/components/home/`.

### Replacing the sample pictures

The six drawings are made by computer. The worn photo is another person's anklets, from Wikimedia Commons, and must keep its credit while used. **On the live site, sample pictures never show:** a collection opens with its newest product photo instead (or just its name), and the worn photo is left out.

To use your own:

1. Put the file in `apps/web/public/images/shop/`. Opening pictures float over the moon, so they need a see-through background (a cut-out). Keep files small, around 100 KB or less for openings.
2. In `shop-content.ts` set `src`, `alt` (what the picture shows), `width`, `height` and `sample: false`. For your own worn photo, also delete `credit`.
3. The test `shop-content.test.ts` accepts your own photos. While the borrowed worn photo (`walk2.webp`) is used, it checks that its credit is still there.

**The share image** (`public/images/shop/share.jpg`) is what people see when a link to the shop is shared, including from the live site. It shows only the moon and the ARGIVA name, no jewellery. To use your own picture, put a 1200 × 630 one there under the same name (no sample or borrowed picture), or edit `apps/web/scripts/share-image.mjs` (its colours and words are written in the script) and run `node scripts/share-image.mjs` from `apps/web`. The test `share-image.test.ts` checks for plain sky below the moon, so the developer updates it with a new picture. A shared product link shows the product's first real photo; on the live site, never a sample.

### Search

Search matches names, descriptions, collections, product codes, finish and silver content. From 3 letters it also forgives spelling slips in product and collection names, using the database add-on `pg_trgm`.

- **Too strict or too loose:** change `SIMILARITY_THRESHOLD` (0.35, on a scale of 0 to 1) in `apps/web/src/lib/catalog.ts`. Higher is stricter. At 0.35 "ankelt" finds anklets; "chian" does not find chains.
- **A deploy fails at the database step mentioning `pg_trgm`:** the host has not allowed the add-on (not yet verified on our host). In Neon's **SQL Editor**, on that environment's branch and signed in as the database owner, run `CREATE EXTENSION IF NOT EXISTS pg_trgm;`, then re-run the deploy. If that is refused too, ask a developer.
- Recent searches are kept only on the shopper's own device.

### Known limits

- **Search page speed.** In a simulated slow-phone Lighthouse test the largest picture or text appeared after about 2.8 s (target 2.5 s). With the slowdown actually applied it was 1.7 s. Measure again on staging with real photos.
- **Keep the database close to the app.** Our database settings (`prepare: false`) make each query with values take two round trips, so distance counts twice. A page waits for the database at most twice, which is up to four round trips.
- Lists show 24 products at a time, up to 240; after that the shopper narrows with filters.
- Search has no special index. This suits a few hundred products.
- The suggestions address has no limit on how often it is called.
- Not tried on a real phone: how the search panel fits above the keyboard. The phone's Back button does not close the panel.

## 18. The product page

Why it works this way: [ADR 0024](adr/0024-product-page.md).

### Where its words come from

The words that are not the owner's own come from [brand-content.md](brand-content.md), copied into `apps/web/src/product-copy.ts` (`productCopy`). A test checks each line against that file, so a change to the wording starts in `brand-content.md`, then the copy file, then a deploy. A piece's own care text and returns text, written in the admin, replace the brand text for that piece. Silver is described only by the composition label rules (section 5 of the brand file). **Returns** shows the "(proposed)" text of section 7 and links to the full policy page. TODO(owner): confirm the returns wording before the shop opens.

### Ask on WhatsApp

The link on the product page follows the admin switch described in [section 16](#ask-on-whatsapp). To hide it, set **Settings, Ask on WhatsApp** to **No**.

### The size guide

A piece shows a **Size guide** block only when we hold facts for it: the weight stored for each size, or the piece's dimensions. With neither, the block is left out. There is no general chart. TODO(owner): send the real size facts (for example bangle and anklet sizes in cm), then a developer can add them.

### "Only one like this"

The label shows when the piece is one of a kind (tracked by piece) and exactly one is available to buy. A size tracked by count never shows it, and neither does a sold-out piece.

### Adding to the bag

**Add to bag** (the bar fixed at the foot of a phone screen, and beside the details from 60rem) shows a message and changes the bag count. It stays on the page. The bag drawer opens only when the shopper taps the bell. A piece with several sizes starts with none chosen and the bar says **Choose a size** (or **Choose a piece** when every option is a one-of-a-kind piece), which opens the size sheet. A piece that cannot be bought says **Sold out** or **Price unavailable** instead. Tell the owner if they would rather the bag open after Add (the default is to stay on the page).

### The bar's height

The bar's height is one value, `--argiva-buy-bar-height` (5.1rem plus the phone's bottom safe area, 0 from 60rem), set in `components/product/sticky-mobile-cta.module.css`. The message toast, the page foot, the scroll padding and a focused summary all use it, so nothing hides behind the bar. It was measured at 81.4 px against 81.6 px reserved. **If the bar's size changes (padding, text size, button size), measure it again** and update the value: the browser test in `e2e/product.spec.ts` (focus not hidden by the bar) fails when they drift apart.

### Photos and previews

The photo strip lets the browser pick from the stored 400, 1200 and 2000 px sizes, and the first photo is preloaded (see [imagery](design/imagery.md#sizes-the-shop-loads)). The 2000 px copy loads only when a shopper taps to zoom.

**Sample photos never reach a link preview or search results on the live site.** When `APP_ENV` is `production`, the preview image and the structured data use only photos that are not samples, and a product whose photos are all samples (or that has none) is marked `noindex`. Staging and local runs may use samples because staging is already `noindex`. Known mismatch: a product with one real photo and one sample photo is indexable, but is left out of the production sitemap. Change the photos so none is a sample to fix it.

### Known limits

- The simulated slow-phone speed test gave 2.7 s for the largest paint on a piece with a heavy sample photo (target 2.5 s); with the slowdown actually applied it was 2.2 s. Measure again on staging with real photos.

---

## 19. Admin page speed

Compares how fast the admin pages are before and after a change. The figures come from Cloud Run's own request log, so there is nothing to add to the site and nothing to pay.

Run this **once before Part 1 of the admin redesign is deployed, and once after a day of use**. Run it from the repository folder, signed in to `gcloud`. `<SERVICE>` is `argiva-web` (production) or `argiva-web-staging`; use the same one both times.

```sh
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="<SERVICE>" AND log_id("run.googleapis.com/requests") AND httpRequest.requestUrl:"/admin"' \
  --project <PROJECT_ID> --freshness=7d --format=json | node scripts/admin-timings.mjs
```

For the second run, wait at least 24 hours after the deploy and change `--freshness=7d` to `--freshness=1d`, so that no loads from before the deploy are counted.

It prints one row for each admin page: how many times it loaded, then the median (half of the loads were this fast or faster), the 95th percentile (95 in 100 were this fast or faster) and the slowest time.

- The table counts only full page loads that succeeded. Moves inside the app, photo files, saves, redirects and errors are left out.
- The slowest figure usually shows the cold start: the first load after a quiet period, while Cloud Run starts an instance.
- With only a few loads, the 95th percentile is the same as the slowest. Check the number of loads before reading much into a change.

Write both results here, as median / 95th / slowest:

| Page | Loads before | Before | Loads after | After |
| --- | --- | --- | --- | --- |
| `/admin` | | | | |
| `/admin/products` | | | | |
| `/admin/products/[id]` | | | | |
| `/admin/prices` | | | | |
| `/admin/sign-in` | 14 | 0.15 / 0.62 / 0.62 s | | |
| `/admin/code` | 1 | 0.44 / 0.44 / 0.44 s | | |

Before figures: staging, 17 to 24 December 2026, up to the Part 1 deploy. The log held no full loads of the first four pages in that time, so they have no before figure.

Add a row for any other page you use often.

---

## 20. Staging check after admin redesign Part 1

About five minutes, on a real phone, once Part 1 is deployed to staging. Why it works this way: [ADR 0025](adr/0025-admin-frame-and-look.md).

1. Open a long screen such as **Help** and scroll up and down, so the browser's address bar slides away and back. The bottom bar stays at the foot and covers nothing.
2. Tap a box near the foot of a form, such as **Add product**. With the keyboard open you can still see what you type.
3. Tap your initials (**You**) and try **Light**, **Dark** and **System** (System follows the phone). Then open the shop in the same tab: its colours have not changed.
4. Leave the phone alone for more than five minutes, then tap **Products**. Something reacts at once (a mark, a bar or the grey loading shapes), even if the screen takes a few seconds.
5. Sign out: tap your initials, then **Sign out**. That is two taps.
6. Open a link you saved earlier, such as `<APP_BASE_URL>/admin/staff`. It asks you to sign in if needed, and the screen (now called **People**) still opens at that address.

Then take the second set of figures in [section 19](#19-admin-page-speed).

---

## 21. Staging check after admin redesign Part 2

About ten minutes, on a real phone, once Part 2 is deployed to staging. The deploy updates the database itself. Why it works this way: [ADR 0026](adr/0026-product-screens-and-preview.md). Use a made-up product.

1. Open **Products**. Search for part of a name, then tap a chip such as **Drafts**.
2. Tap **Add product**. Take a photo, fill in the name, category, silver, one price, description and care, then **Save as draft**. The product appears in the list.
3. Open it. Change the description and wait: the line at the top ends at **All changes saved**.
4. Turn on flight mode and change the description again. It says you are offline. Turn flight mode off: it saves by itself.
5. In the size table change **How many** and press its Save button.
6. Tap **Preview**. Switch between **Page** and **In a list**, then **Close preview**.
7. Back on the product, press **Publish** and see the message with **Undo**. Press **Undo**: it is a draft again.
8. Publish again. Open the shop and find the product, then **…** and **Unpublish**.
9. Open **…** and **Archive**, then **Undo**.
10. Open **Practice → Products** and add a made-up product with **Add product**.

---

## 22. Staging check after admin redesign Part 3

About twenty minutes, on a real phone, once Part 3 is deployed to staging. The deploy updates the database itself. Use only made-up things: a rate change moves every price that uses that silver type. Why it works this way: [ADR 0027](adr/0027-price-batches.md).

**Set up**

1. In **Categories**, **Add a category** named **Test silver** with a rate of 100, any **Purity** and any **Finish**. Press **Save category**.
2. **Add product** "Test weighed ring". First open **More details** and press **Work it out from the weight** (pressing it clears the **Silver** choice). Then choose any shop **Category**, choose Test silver under **Silver**, type a weight of 10 g under **More details**, and press the **Use ₹…** button under the weight. The price does not fill in by itself, and a different typed figure counts as **Typed by hand**. Add one in stock, a photo, description and care, then press **Save and publish**.
3. **Add product** "Test typed ring", leaving **Work it out from the weight** off. Choose any shop **Category**. **Silver** now lists purity and finish pairs: pick the pair you gave Test silver. Type a price of 500, one in stock, a photo, description and care, then press **Save and publish**.

Steps 4 to 13 assume GST is off.

**Rate change**

4. Open **Prices**. If other prices are already out of date it opens on step 2: press **1 Rate** first. Under **Rate change**, type 110 for Test silver. It reads back ₹10 more, 10%. Press **Next: check prices**.
5. Test weighed ring is listed and ticked. Tap **why?**: the sums and a shop tile show. Close it.
6. Press **Next: publish**, read the summary, then **Publish 1 price** (more if other prices were already out of date; untick those first).
7. Open the shop. The ring shows the new price.

**Change many**

8. **Prices → Change many**. Tick only Test typed ring, choose **Raise**, amount 20, ₹. The new price is ₹520. Press **Publish 1 price**, confirm, and check the shop.

**Offers**

9. **Products**, search "Test", press **Select**, **Tick all shown**, **Put on offer**. Leave 10%, check the preview, press **Start offer on 2 products**.
10. In the shop, both show the old price struck through.
11. **Prices → Offers**. Both are under **Running**. Tick only the two test offers (**Tick all** would also tick every other running offer on staging), press **End 2 offers**, then **End offer**. The shop shows the normal prices again.

**A Manager's prices**

12. In a private window, sign in as a test **Manager** (add one in **People** if needed). Under **Prices → Rate change**, type 120 for Test silver (press **1 Rate** first if needed), press **Next: check prices**, tick only Test weighed ring, press **Next: send for approval**, then **Send 1 for approval**. The shop does not change.
    Step 1 now says **₹120 already waiting** under Test silver. A further send of 120 joins the same batch.
13. As the Owner, open **Today**. One card shows the Manager, the rate and the price. Press **Approve it**, then **Approve 1**. The shop shows the new price.

If a card says **A newer request asks for the same silver rate**, another Manager sent that rate later. Approve the newer card first; the older one can then be approved.

If the connection drops while publishing, sending or deciding, the screen says no answer came: it may or may not have gone through. Try again on the same sheet (nothing is sent twice), or close it and look at the list, which is read again.

**Phone and Practice**

14. Type a new rate, then press the phone's Back. It asks before losing your work.
15. Try **Light** and **Dark** (tap your initials) on the Prices screens.
16. Open **Practice**, tab **Products**, then **Prices**: the same screens on made-up products. Nothing real changes.

**Tidy up**

17. Archive both test products, deactivate **Test silver**, and deactivate the test Manager if you added one.
