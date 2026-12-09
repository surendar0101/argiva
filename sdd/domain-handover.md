# Domain through Cloudflare: handover (2026-12-10)

Plan: [docs/superpowers/plans/2026-12-09-domain-cloudflare-forwarding.md](../docs/superpowers/plans/2026-12-09-domain-cloudflare-forwarding.md). Design: [docs/superpowers/specs/2026-12-09-domain-cloudflare-forwarding-design.md](../docs/superpowers/specs/2026-12-09-domain-cloudflare-forwarding-design.md). Decision: [ADR 0020](../docs/adr/0020-cloudflare-worker-in-front-of-cloud-run.md).

## What is built (Tasks 1 to 5, uncommitted on branch `domain-cloudflare`)

| Task | Result |
| --- | --- |
| 1 | Optional setting `EDGE_SHARED_SECRET` in `@argiva/config` (at least 32 characters, `local-only` refused outside local) |
| 2 | The web app refuses (403 `Forbidden`) any request without header `x-argiva-edge`, except `/api/health` and `/api/ready`. The proxy now runs on every path; admin behaviour is unchanged. Covers `/admin/photo-files/**`. |
| 3 | New package `apps/edge`: a small Cloudflare Worker that forwards to Cloud Run, replaces the forwarded headers, redirects other hosts and plain http (308), answers 502 after 30 s without response headers, never caches |
| 4 | Deploy: optional GitHub variable `EDGE_SHARED_SECRET_NAME`; the smoke test sends the header to your own site only |
| 5 | Documentation: setup section 10, runbook section 12, ADR 0020, READMEs |

Reviews: every task reviewed; Tasks 2 and 3 needed one fix round each; whole-change review needed one fix wave, then a scoped re-review (approved).

## Nothing has run live yet

No Cloudflare Worker is deployed, no DNS record for `staging.argivasilvers.com` exists, and the gate is off everywhere (the secret is not set). Only the final staging cut-over (plan Task 6, setup section 10) proves these:

- workerd accepts `cache: 'no-store'` on the subrequest (fallback is named in `apps/edge/README.md`);
- the app sees the visitor's own address in `sessions.ip_address`, not a Cloudflare address;
- sign-in and a server action (create a category) work through the Worker;
- Google passes `x-forwarded-host` through;
- the secret pasted into the Worker matches byte for byte;
- `wrangler rollback`, and a custom domain being refused while an old record exists;
- a cold Cloud Run start fits in the 30 s limit.

## Owner steps still to do (in order, see setup section 10)

1. Review and commit these changes, open a pull request, wait for CI, merge.
2. Cloudflare: SSL/TLS mode Full (strict) and Always Use HTTPS.
3. Create the staging edge secret, deploy the Worker, put the value in both places, set `EDGE_SHARED_SECRET_NAME` and `TRUSTED_PROXY_RANGES` and `APP_BASE_URL` on the `staging` environment, redeploy.
4. Update the R2 cross-origin rule to the staging address.
5. Production later: delete the apex A record and `www` CNAME at Cloudflare, replace the placeholder `ORIGIN_URL` for production in `apps/edge/wrangler.jsonc`, do the Worker deploy and secret step back to back.

## Parked minors (fix when convenient)

- setup 10.6: production Worker answers 500 on the real apex between deploy and secret; do the two steps back to back.
- setup 10.6 "Then do 10.3 for production" does not name the sub-steps.
- runbook undo paragraph lacks the exact `gcloud secrets versions access ... | npx wrangler secret put ...` command.
- `::add-mask::` masks only the first line of the secret (it is one line).
- The Docker build installs wrangler needlessly (build stage only; the served image is unchanged). A pnpm filter would fix it.
- A warning when `EDGE_SHARED_SECRET_NAME` is set but `TRUSTED_PROXY_RANGES` is empty (today only shared sign-in limits would show it).
- Test-quality nits: heuristic "never written out" test, test label wording.

## Rulings made

See the list in the final message of the session; the ledger is in `.superpowers/sdd/2026-12-09-domain-cloudflare-forwarding/progress.md` (git-ignored).

## After commit

Update the `.ua/` code map (new package `apps/edge`, `edge-gate.ts`, changed `proxy.ts`).
