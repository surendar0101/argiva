# 0020. Cloudflare Worker in front of Cloud Run

- Status: Accepted
- Date: 2026-12-09
- Deciders: Owner (+ agent)

## Context

`argivasilvers.com` is registered at Hostinger (domain only, no hosting plan; see [0001](0001-domain-registrar-dns.md)). The site runs on Cloud Run in `asia-south1` (Mumbai) ([0003](0003-cloud-hosting.md)). Visitors must reach it at the real domain, with admin sign-in working, for a monthly cost inside the budget. The design is in the [domain and Cloudflare design](../superpowers/specs/2026-12-09-domain-cloudflare-forwarding-design.md) and the [plan](../superpowers/plans/2026-12-09-domain-cloudflare-forwarding.md).

## Options considered

- **A. A Cloudflare Worker.** Cloudflare (free plan) holds the DNS and a small Worker forwards each request to the `run.app` address. Chosen.
- **B. A Google global load balancer** in front of Cloud Run. The standard supported route, but it carries a standing monthly charge that is beyond the budget. Refused.
- **C. A Cloud Run domain mapping in Singapore.** Domain mapping is not offered in Mumbai. Google describes the feature as a preview, not for production use. Refused.
- **D. Firebase Hosting** in front of Cloud Run. It forwards only the cookie named `__session` to the service, so the admin sign-in cookies would never arrive and sign-in would fail. Refused.

## Decision

Option A. Cloudflare holds the DNS for `argivasilvers.com`. One Worker per environment (`argiva-edge-staging`, `argiva-edge-production`, in `apps/edge`) is attached to the public address as a custom domain and forwards each request to the environment's Cloud Run address.

- **What the Worker adds.** `X-Forwarded-Host` (the public host), `X-Forwarded-Proto: https`, `X-Forwarded-For` (the visitor's address, from `CF-Connecting-IP`) and `X-Argiva-Edge` (a shared secret). Any visitor-supplied copies of these headers are removed first. Cookies, redirects and the body pass through unchanged.
- **Why A.** It is free at this size, it passes every cookie, and it keeps the sign-in origin check, server actions and rate limits working through three small settings (`APP_BASE_URL`, `TRUSTED_PROXY_RANGES`, the shared secret) and no change to the sign-in code. The Worker is under 100 lines with its own tests.
- **Closing the side door.** The site refuses (403, plain text `Forbidden`) any request that lacks the correct `X-Argiva-Edge`, except `/api/health` and `/api/ready`. The secret is kept in Secret Manager (name in `EDGE_SHARED_SECRET_NAME`) and as a Worker secret. This also settles the "restrict direct access" item that [0017](0017-admin-sign-in.md) left open.
- **Worker behaviour.** One redirect (308) sends plain `http` and any host other than the public one to `https://<public host>`. Requests to the origin are sent with `cache: 'no-store'`, so nothing is cached. The Worker waits 30 seconds for the origin to start answering, then returns 502. `workers_dev` is off, so the Worker has no public `*.workers.dev` address.

## Consequences

- **Custom code in the request path.** Every page, including sign-in, goes through the Worker. A mistake there affects everything. It stays small and tested, and it can be rolled back with `wrangler rollback` ([runbook](../runbook.md#12-cloudflare-worker-and-shared-secret)).
- **Cloudflare is a single point of failure.** If Cloudflare is down, the public site is down. The owner can still reach the `run.app` address by sending the shared secret header with `curl`.
- **Cost.** The Cloudflare free plan allows 100,000 Worker requests a day. Above that a paid plan is needed, about US$5 a month at the time of writing: check Cloudflare's current pricing page before relying on it.
- **A second secret to look after.** The shared secret has to match in Secret Manager and in the Worker. The app accepts one value only, so rotating it has a short window ([runbook](../runbook.md#rotating-the-shared-secret)).
- **The deployer reads one more secret.** The deploy's smoke test must send the header, so the deployer account (`argiva-deployer`) gets Secret Accessor on the edge secret, and only that secret. This is an exception to "the deployer reads only the database address" in setup 6.2. The value is masked in the log and given to the smoke test step alone.
- **The gate covers `/admin/photo-files/**`.** The proxy matcher covers everything except the two health routes, so Next buffers a `PUT` body to the photo route in the proxy, up to its 10 MiB limit (larger bodies are cut off). That route exists only with the local storage driver; online, photos go straight to R2 ([0019](0019-photo-storage-and-publishing.md)). `MAX_PHOTO_BYTES` equals that limit, and `apps/web/src/next-config.test.ts` pins them together.
- **Visitor address.** The app sees Cloudflare's addresses unless `TRUSTED_PROXY_RANGES` lists Cloudflare's published ranges. Those ranges change, so the list needs checking now and then ([runbook](../runbook.md#refreshing-cloudflares-address-list)).
- **Caveats.** The Worker has not yet been tried against a real Cloudflare account or a real Cloud Run service. That `cache: 'no-store'` is accepted by the Worker runtime is checked on the first staging deploy ([setup guide, section 10](../setup.md#10-domain-and-cloudflare)).
- **Closed by default (2026-12-10).** Until the shop opens, the production Worker serves a coming-soon page and never contacts the shop. Only `SITE_MODE: "open"` changes that.
- **Email is separate.** Mail records (Zoho, Resend, SPF, DKIM, DMARC) are added at Cloudflare later, after this work.
