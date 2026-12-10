# @argiva/edge

A small Cloudflare Worker that sits in front of the Cloud Run web app. Why it exists and what it
costs: [ADR 0020](../../docs/adr/0020-cloudflare-worker-in-front-of-cloud-run.md). **Not yet tried
against a real Cloudflare account or a real Cloud Run service**; the tests run against a stand-in.

## What it does

- Forwards each request (method, path, query, body, cookies) to `ORIGIN_URL` and returns the answer
  unchanged, redirects and cookies included (`redirect: 'manual'`).
- Adds `x-forwarded-host` (`PUBLIC_HOST`), `x-forwarded-proto: https`, `x-forwarded-for` (from
  `cf-connecting-ip`) and `x-argiva-edge` (the shared secret). Visitor-supplied copies of these
  headers, and `host`, `forwarded` and `x-real-ip`, are dropped first.
- Redirects (one `308`) plain `http`, and any host other than `PUBLIC_HOST`, to
  `https://<PUBLIC_HOST>` with the same path and query.
- The origin gets 30 seconds to start answering (then `502`, plain text). Bodies are not cut off.
- Subrequests are sent with `cache: 'no-store'`: nothing is cached at the edge.
- A missing `EDGE_SHARED_SECRET`, `ORIGIN_URL` or `PUBLIC_HOST`, or an `ORIGIN_URL` that is not a URL,
  answers `500` with a plain text line naming the setting.

## Coming-soon page

`SITE_MODE` must be exactly `open` for a visitor to reach the shop (`src/coming-soon.ts`). Any other
value, or none, shows the coming-soon page: `/` answers `200`, `/robots.txt` allows search engines,
other paths redirect (`302`) to `/`, and the origin is never contacted, so `ORIGIN_URL` and
`EDGE_SHARED_SECRET` are not needed. Production is `closed`; staging is `open`.

## Configuration

- Domains and origins are in `wrangler.jsonc`, environments `staging` and `production`. Each is its
  own Worker (`argiva-edge-staging`, `argiva-edge-production`) with a custom-domain route; the DNS
  record for a custom domain is created by Cloudflare on deploy. `workers_dev` is `false`, so there
  is no public `*.workers.dev` address.
- Production `ORIGIN_URL` is a **placeholder** until the first production Cloud Run deploy. Replace
  it (edit that one line of `wrangler.jsonc`, then run the package's tests) before `deploy:production`. For production, the existing apex `A` record and the `www`
  `CNAME` must be deleted in Cloudflare first (setup guide, section 10.6).
- Secret: `npx wrangler secret put EDGE_SHARED_SECRET --env <staging|production>`, run in this
  folder. It is never stored in the repo, and must match `EDGE_SHARED_SECRET` on the web app (setup
  guide, section 10.3 has the exact commands).

## Commands

- Test: `pnpm --filter @argiva/edge test`; typecheck: `pnpm --filter @argiva/edge typecheck`
  (run pnpm as in the [runbook](../../docs/runbook.md#how-we-run-pnpm)).
- Deploy (owner only): always use the package scripts, `pnpm --filter @argiva/edge deploy:staging`
  or `deploy:production`. Never run a bare `wrangler deploy`: it targets no environment.
- Roll back: `npx wrangler rollback --env <staging|production>` ([runbook](../../docs/runbook.md#12-cloudflare-worker-and-shared-secret)).

## If the Worker answers 500 or 502 on every request after the first deploy

`cache: 'no-store'` is in the type definitions of this wrangler version, but it has not been
confirmed that Cloudflare's runtime accepts it on a subrequest. If it does not, every request fails.
Fix: in `src/forward.ts` remove `cache: 'no-store'` from the subrequest `init`. If caching must still
be prevented, add `cf: { cacheTtl: 0 }` or `cf: { cacheEverything: false }` instead. Then update the
cache assertion in `src/forward.test.ts`, run `npx --loglevel=error pnpm@12.16.1 --filter @argiva/edge test`
and deploy again. Confirm this on the first staging deploy (setup guide, 10.8).

## Notes

- `workerd: false` in `pnpm-workspace.yaml` skips only workerd's own postinstall check; the binary
  still comes from its platform package. If `wrangler dev` has trouble, run `pnpm rebuild workerd`
  or look at that setting first.
