# Domain through Cloudflare to Cloud Run (design)

Status: draft for owner review, 2026-12-09. Route A chosen by the owner the same day.

## Why this is needed

- `argivasilvers.com` is registered at Hostinger (domain only, no hosting plan).
- The app runs on Cloud Run in `asia-south1` (Mumbai). Cloud Run domain mapping is not offered in that region, and Firebase Hosting forwards only the `__session` cookie, which would break admin sign-in. A Google load balancer costs more than the budget allows.
- So Cloudflare (free) sits in front: it holds the DNS and a small **Worker** forwards each request to the Cloud Run address.

## How a request flows

1. A visitor opens `https://argivasilvers.com`. Cloudflare answers and runs the Worker.
2. The Worker sends the same request (method, path, query, body, cookies) to the environment's `run.app` address and returns the answer unchanged, including cookies and redirects.
3. The Worker adds:
   - `X-Forwarded-Host: <public host>` and `X-Forwarded-Proto: https`, so the app sees the public address, not `run.app`;
   - `X-Forwarded-For: <visitor address>` (from Cloudflare's `CF-Connecting-IP`);
   - `X-Argiva-Edge: <secret>`, a shared secret proving the request came through the Worker.

## Things the app must handle (each needs a test first)

| Concern | Today | Change |
| --- | --- | --- |
| Sign-in origin check | Compares with `APP_BASE_URL` | Set `APP_BASE_URL` to the public address; no code change expected. Verify in a browser on staging. |
| Next.js server actions | Compare the `Origin` with the host | Check that `X-Forwarded-Host` is honoured; add `serverActions.allowedOrigins` from config only if it is not. |
| Visitor address for rate limits | Reads `X-Forwarded-For`; trusted ranges come from `TRUSTED_PROXY_RANGES` | Set `TRUSTED_PROXY_RANGES` to Cloudflare's published ranges (setup guide 6.5). Verify with a test request what address the app sees. |
| Direct access to `run.app` | Open to everyone | Refuse requests without the correct `X-Argiva-Edge`, except `/api/health` and `/api/ready` (used by the deploy smoke test). Secret in Secret Manager, name in config. New config value: `EDGE_SHARED_SECRET_NAME` (deploy) and `EDGE_SHARED_SECRET` (app). |
| Caching | Cloud Run answers every request | Worker never caches anything that has a cookie, `/admin`, `/api`. Public catalogue pages may be cached later; not in the first version. |

## Environments

| Address | Points to | When |
| --- | --- | --- |
| `staging.argivasilvers.com` | `argiva-web-staging` | First, to prove everything above |
| `argivasilvers.com` and `www` | `argiva-web` (production) | After staging works and the owner decides the site may be seen. `www` redirects to the bare domain. |
| `argivasilvers.in` | Redirect to the `.com` | Optional, if the owner buys it |

## Email (separate, after DNS is on Cloudflare)

Zoho Mail for mailboxes, Resend for the shop's own messages, with SPF, DKIM and DMARC. The domain currently publishes "no mail" records (null MX, `v=spf1 -all`, DMARC `p=reject`); these are replaced then.

## Risks

- A Worker is custom code in the request path of every page, including sign-in. It is kept to about 40 lines with its own tests.
- Free Worker limit is 100,000 requests a day. Above that the next plan is about US$5 a month. Revisit when traffic grows.
- If Cloudflare is down, so is the site; the `run.app` address still works for the owner with the shared secret.

## Documentation to update when built

README, `docs/setup.md` (Cloudflare account, nameservers, Worker deploy), `docs/runbook.md` (rotating the shared secret, rolling back the Worker, Cloudflare ranges), ADR 0001 (registrar is Hostinger), a new ADR for this route, the `.ua/` map.
