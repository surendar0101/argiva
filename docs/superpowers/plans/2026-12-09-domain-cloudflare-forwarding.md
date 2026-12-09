# Domain through Cloudflare to Cloud Run Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve the shop at `argivasilvers.com` (staging first at `staging.argivasilvers.com`) through Cloudflare, with the Cloud Run address refusing visitors who bypass it.

**Architecture:** A small Cloudflare Worker (new workspace `apps/edge`) forwards each request to the environment's `run.app` address and adds the public host, the visitor address and a shared secret. The web app gets one optional setting, `EDGE_SHARED_SECRET`, and refuses any request without it (except the two health routes). Deploys pass the secret by name, like the other secrets.

**Tech Stack:** TypeScript (strict), Vitest, Cloudflare Workers with `wrangler`, Next.js 16 `proxy.ts`, `@argiva/config` (Zod), GitHub Actions, Google Secret Manager.

**Spec:** [docs/superpowers/specs/2026-12-09-domain-cloudflare-forwarding-design.md](../specs/2026-12-09-domain-cloudflare-forwarding-design.md)

## Global Constraints

- No `git commit` or `git push` by the agent; the owner reviews and commits. Ignore the "Commit" step of the skill's template.
- Tests first: write the test, watch it fail, then write the code.
- Config-driven: no domain, URL or secret in code. Only `@argiva/config` reads `process.env` in the web app. Worker values live in `apps/edge/wrangler.jsonc`.
- No real secret in the repository, in logs or in chat. Secrets go from a generator straight into Secret Manager and `wrangler secret put`.
- `EDGE_SHARED_SECRET` is optional. Unset means no gate, so local development, CI and the Docker smoke test keep working.
- Gate exemptions: only `/api/health` and `/api/ready`.
- Header name: `x-argiva-edge`. Forwarded headers: `x-forwarded-host`, `x-forwarded-proto: https`, `x-forwarded-for`.
- The Worker never caches, and passes cookies, `Set-Cookie` and redirects through unchanged.
- Every task updates the docs it touches. The last task is the documentation task.

## Review Focus

- A visitor sends their own `x-forwarded-for`, `x-forwarded-host` or `x-argiva-edge` to the Worker: all three are replaced, never passed on.
- A direct caller of the `run.app` address adds `next-router-prefetch: 1` or `purpose: prefetch` to dodge the gate: still refused (the gate has no prefetch exception).
- A wrong secret of a different length from the real one: refused, and no error from the comparison.
- The Worker is deployed without its secret or origin setting: it answers 500 with a plain message, and never forwards without the secret.
- The origin is down or slow: the Worker answers 502, not an exception page.
- A request to `www` or any host other than the public one is redirected (308) with path and query kept.

---

### Task 1: The `EDGE_SHARED_SECRET` setting

**Files:**
- Modify: `packages/config/src/schema.ts`, `packages/config/src/load.ts`
- Test: `packages/config/src/load.test.ts`
- Modify: `.env.example` (if it lists optional settings; add the new one commented out) and `packages/config/README.md`

**Interfaces:**
- Produces: `AppConfig.edgeSecret?: string`, set only when `EDGE_SHARED_SECRET` is set.

- [ ] **Step 1: Write failing tests** in `load.test.ts`, in the style of the `AUTH_SECRET` tests:
  - `loadConfig` without it has no `edgeSecret` key.
  - With a 32-character value `edgeSecret` equals it.
  - A 31-character value is refused with a message naming `EDGE_SHARED_SECRET` and "at least 32 characters".
  - A value starting `local-only` is refused when `APP_ENV` is `staging` or `production`, accepted when `local`.
  - An empty value counts as not set.
- [ ] **Step 2: Run** `npx --loglevel=error pnpm@12.16.1 --filter @argiva/config test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `EDGE_SHARED_SECRET: z.string().min(32, 'must be at least 32 characters').optional()` in `envSchema`, the `local-only` rule beside the `AUTH_SECRET` one, and `edgeSecret` in `AppConfig` and `loadConfig` (spread only when set, because of `exactOptionalPropertyTypes`).
- [ ] **Step 4: Run** the config tests and `... --filter @argiva/config typecheck`. Expected: PASS.

### Task 2: The gate in the web app

**Files:**
- Create: `apps/web/src/server/edge-gate.ts`, `apps/web/src/server/edge-gate.test.ts`
- Modify: `apps/web/src/proxy.ts`, `apps/web/src/proxy.test.ts`

**Interfaces:**
- Consumes: `AppConfig.edgeSecret` (Task 1).
- Produces:
  - `EDGE_HEADER = 'x-argiva-edge'`
  - `edgeGateRefuses(input: { pathname: string; header: string | null; secret: string | undefined }): boolean`: true when the request must be refused.
  - in `proxy.ts`: `isAdminRequest(request: NextRequest): boolean`, the exact rule the old matcher expressed (path is `/admin` or under `/admin/` except `/admin/photo-files` and below, and neither `next-router-prefetch` nor `purpose: prefetch` is present).

- [ ] **Step 1: Write failing tests** in `edge-gate.test.ts`:
  - no secret: never refuses, for any path and header.
  - secret set, header equal: not refused. Header missing, empty, wrong, longer or shorter than the secret: refused.
  - `/api/health` and `/api/ready` are not refused even without the header; `/api/health/x` and `/api/readyz` are.
  - the comparison never throws for a header of different length (use `crypto.timingSafeEqual` on equal-length digests).
- [ ] **Step 2: Write failing tests** in `proxy.test.ts`:
  - with a secret in the mocked settings, a request without the header gets status 403 and body `Forbidden`; with the header it passes on as before.
  - a request to `/admin` with `next-router-prefetch: 1` and no header is **still 403** (Review Focus).
  - `/api/health` without the header is not refused.
  - `isAdminRequest` is true and false for exactly the URLs in the existing "runs for" and "does not run for" tests, including the two prefetch cases. Turn those matcher-based tests into `isAdminRequest` tests.
  - the matcher now matches every path except `/api/health` and `/api/ready` (check with `unstable_doesMiddlewareMatch`: `/`, `/cart`, `/_next/static/x.js`, `/admin` match; `/api/health` and `/api/ready` do not).
  - content security policy and cookie refresh still apply only to admin requests: `/cart` gets neither.
- [ ] **Step 3: Run** `... --filter @argiva/web test -- proxy edge-gate`. Expected: FAIL.
- [ ] **Step 4: Implement** `edge-gate.ts`. In `proxy.ts`: first apply the gate (403 `Forbidden`, plain text, no other detail), then return `NextResponse.next()` when `!isAdminRequest(request)`, then the existing admin behaviour unchanged. Replace the `matcher` with the single catch-all that excludes `api/health` and `api/ready` (written out in full; Next reads it at build time). Read the secret from `getConfig().edgeSecret`.
- [ ] **Step 5: Run** the two test files, then `... --filter @argiva/web typecheck` and `... lint`. Expected: PASS.
- [ ] **Step 6: Run the whole web unit suite** and the browser tests (`pnpm e2e`) to prove that, with no secret set, nothing changed.

### Task 3: The forwarding Worker

**Files:**
- Create: `apps/edge/package.json` (`@argiva/edge`, private, scripts `test`, `typecheck`, `deploy:staging`, `deploy:production`; dev dependencies `wrangler`, `vitest`, `typescript`, pinned like the rest of the repo), `apps/edge/tsconfig.json` (extends `tsconfig.base.json`, lib ES2022 and DOM), `apps/edge/src/forward.ts`, `apps/edge/src/index.ts`, `apps/edge/src/forward.test.ts`, `apps/edge/wrangler.jsonc`, `apps/edge/README.md`
- Modify: `pnpm-lock.yaml` (run install). Check the root `Dockerfile` still builds: it must not need `apps/edge`; add it to `.dockerignore` if the build copies all workspaces.

**Interfaces:**
- Produces:
  - `interface EdgeEnv { ORIGIN_URL: string; PUBLIC_HOST: string; EDGE_SHARED_SECRET: string }`
  - `forwardRequest(request: Request, env: EdgeEnv, send?: typeof fetch): Promise<Response>`
  - `index.ts` default export `{ fetch(request, env) }` calling `forwardRequest`.

- [ ] **Step 1: Write failing tests** in `forward.test.ts` with a fake `send` that records the request it gets:
  - path, query, method and body arrive at `ORIGIN_URL` unchanged (POST with a body, and a path with a query string).
  - the outgoing request has `x-forwarded-host` = `PUBLIC_HOST`, `x-forwarded-proto` = `https`, `x-argiva-edge` = the secret, `x-forwarded-for` = the incoming `cf-connecting-ip`.
  - **Review Focus:** an incoming `x-forwarded-for: 1.2.3.4`, `x-forwarded-host: evil.test` and `x-argiva-edge: guess` are replaced, not appended; with no `cf-connecting-ip` the outgoing request has no `x-forwarded-for`.
  - cookies pass in; `Set-Cookie` (two of them) and status 302 with `Location` come back unchanged and the Worker does not follow the redirect (`redirect: 'manual'`).
  - an incoming host other than `PUBLIC_HOST` (for example `www.<public host>`) gets a 308 to `https://<PUBLIC_HOST><path><query>` and `send` is not called.
  - `send` throws: the answer is 502 with a plain message.
  - missing `EDGE_SHARED_SECRET`, `ORIGIN_URL` or `PUBLIC_HOST`: 500 with a plain message naming the missing setting, and `send` is not called.
- [ ] **Step 2: Run** `... --filter @argiva/edge test`. Expected: FAIL.
- [ ] **Step 3: Implement** `forwardRequest` as specified (build the origin URL from `ORIGIN_URL` plus the incoming path and query; copy the headers into a new `Headers`, delete then set the four forwarded ones; pass the body through as a stream with `duplex: 'half'` where the runtime needs it; return the origin's response without touching headers).
- [ ] **Step 4: Write `wrangler.jsonc`** with two named environments, `staging` and `production`. Each has `name` (`argiva-edge-staging`, `argiva-edge-production`), `vars` (`ORIGIN_URL`, `PUBLIC_HOST`) and `routes` as custom domains: staging `staging.<domain>`; production the bare domain and `www`. The domain values appear only in this file. No secrets in it.
- [ ] **Step 5: Run** the Worker tests, `... --filter @argiva/edge typecheck`, root `lint`, and `wrangler deploy --dry-run --env staging` (no login needed). Expected: PASS and a bundle built.

### Task 4: Deploy passes the secret, and the smoke test carries it

**Files:**
- Modify: `.github/workflows/deploy.yml`, `scripts/smoke.mjs`, `scripts/smoke.test.mjs`, `scripts/workflows.test.mjs`
- Modify: `docs/setup.md` (new optional variable rows in 5.2 and the secret steps; Task 5 finishes the prose)

**Interfaces:**
- Consumes: the app setting from Tasks 1 and 2.
- Produces: optional GitHub environment variable `EDGE_SHARED_SECRET_NAME`; when set, the Cloud Run service gets `EDGE_SHARED_SECRET=<name>:latest`; the smoke test sends `x-argiva-edge` when its `EDGE_SHARED_SECRET` environment variable is set.

- [ ] **Step 1: Write failing tests.**
  - `smoke.test.mjs`: with `EDGE_SHARED_SECRET` set in the environment the checks send the header (use the existing local test server pattern and assert the header it receives); without it they send none.
  - `workflows.test.mjs`, following the `GOOGLE_CLIENT_SECRET_NAME` cases: with the variable set the release step's `--set-secrets` includes `EDGE_SHARED_SECRET=<name>:latest`; unset, it does not; the name never contains `|` or spaces (reuse the existing refusal pattern); the smoke step reads the secret value from Secret Manager, masks it and passes it only to that step.
- [ ] **Step 2: Run** `npx --loglevel=error pnpm@12.16.1 test` (root script tests). Expected: new tests FAIL.
- [ ] **Step 3: Implement** the workflow and smoke changes. Add the variable to the check step's list of names and to the job `env`. Documented consequence: the deployer account may read this one secret (setup guide).
- [ ] **Step 4: Run** the root script tests. Expected: PASS.

### Task 5: Documentation

**Files:**
- Modify: `README.md`, `docs/setup.md`, `docs/runbook.md`, `docs/README.md`, `docs/adr/0001-domain-registrar-dns.md`, `docs/adr/README.md`, `docs/decisions.md`, `docs/plans/README.md`, `packages/config/README.md`, `apps/web/README.md`
- Create: `docs/adr/0020-cloudflare-worker-in-front-of-cloud-run.md`, `apps/edge/README.md` (finish)

- [ ] **Step 1: ADR 0020** records the choice (A over the load balancer, Singapore and Firebase, with the reasons from the spec) and the consequence that the deployer reads one more secret. Mark in ADR 0001 that the registrar is Hostinger (domain only) and link ADR 0020.
- [ ] **Step 2: `docs/setup.md`**: new section "Domain and Cloudflare" in the owner's order: Cloudflare account and nameservers (done 2026-12-09), the shared secret (generate once, store in Secret Manager for each environment and as a Worker secret; commands below), reading by the runtime and deployer accounts, `wrangler login`, deploying the Worker for staging, the DNS and custom-domain steps, `TRUSTED_PROXY_RANGES`, `APP_BASE_URL`, the Google redirect address. Mark 6.5 point 3 (restrict direct access) as done by this work.
- [ ] **Step 3: `docs/runbook.md`**: rotating the shared secret (new version in Secret Manager and `wrangler secret put`, then redeploy; order that avoids downtime), rolling back the Worker (`wrangler rollback`), refreshing Cloudflare's address list, what to do when Cloudflare is down, how to tell a gate refusal (403 `Forbidden`) from an app error.
- [ ] **Step 4:** READMEs, docs index, roadmap row, `docs/decisions.md`.
- [ ] **Step 5: Verify:** relative links in every changed Markdown file resolve; `sdd/state.json` parses; note that the `.ua/` map needs an update after the owner commits.

Secret commands to put in the setup guide (the value never appears on screen or in history):

```sh
EDGE_SECRET="$(openssl rand -base64 48 | tr -d '\n')"
printf '%s' "$EDGE_SECRET" | gcloud secrets versions add argiva-staging-edge-secret --data-file=-
printf '%s' "$EDGE_SECRET" | npx wrangler secret put EDGE_SHARED_SECRET --env staging
unset EDGE_SECRET
```

(The secret `argiva-staging-edge-secret` is created first with `--replication-policy=user-managed --locations="$REGION"`, as in setup 6.1. Production gets its own value and secret.)

### Task 6: Staging cut-over (owner and agent, together; after Tasks 1 to 5 are committed and merged)

Nothing here is automated; the agent guides each step and the owner runs the account steps.

- [ ] **Step 1:** Owner creates the staging edge secret and the Worker secret (commands above), adds `EDGE_SHARED_SECRET_NAME=argiva-staging-edge-secret` to the `staging` GitHub environment, and lets the runtime and deployer accounts read the secret. Deploy staging.
- [ ] **Step 2:** Before the Worker exists, check the gate: `curl -i <run.app address>/` answers 403; `/api/health` answers 200.
- [ ] **Step 3:** Owner runs `wrangler login` then `deploy:staging` in `apps/edge`. Agent checks `https://staging.<domain>/api/health`, then `/`, `/admin/sign-in`.
- [ ] **Step 4:** Set `TRUSTED_PROXY_RANGES` (Cloudflare's published list, IPv4 and IPv6) and `APP_BASE_URL=https://staging.<domain>` in the `staging` environment; add the Google redirect address if Google sign-in is on; redeploy.
- [ ] **Step 5: Prove it in a browser:** the Owner signs in at `https://staging.<domain>/admin`, creates a category (a server action), signs out. Then check that the new session row's `ip_address` is the owner's own public address, not a Cloudflare address.
- [ ] **Step 6:** Repeat for production only when the owner decides the site may be seen; the apex and `www` records are replaced by the Worker's custom domains then.
- [ ] **Step 7:** Update `sdd/state.json`, `sdd/phase-0-discovery.md` and the handover note; tell the owner the next step.
