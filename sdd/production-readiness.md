# Production readiness log

## 2026-12-10, first check (read-only)

- Staging works at staging.argivasilvers.com; the last CI and deploy runs passed; photo storage and the edge secret are configured there.
- argivasilvers.com still shows Hostinger's parked page. `apps/edge/wrangler.jsonc` still has the placeholder production address.
- GitHub `production` environment: `APP_BASE_URL` is only `https://` (a deploy would refuse it); no required reviewer, so a release tag would deploy with no approval; no edge secret, R2 or proxy variables.
- `config.env` (billing account ID, service account names) is still tracked in the public repository.
- GitHub secret scanning and Dependabot security updates are off.
- Dependency audit (production): 1 moderate, in a development tool (esbuild via drizzle-kit).
- No checkout, payment or order code; no error or uptime monitoring in the app; contact and legal details show as coming soon; policies are drafts.
- Roadmap rule: no launch before Stage 4 and Phase 8.

## 2026-12-10, scope chosen

- Owner chose 1: prepare production, keep the shop closed, show a coming-soon page, then go back to building the shop.

## 2026-12-10, approach A chosen, design written

- Owner chose A (Cloudflare Worker serves the page). Design: docs/superpowers/specs/2026-12-10-production-readiness-design.md, awaiting approval.
- The old open item about adding neon.env and config.env to .dockerignore is already done; removed from awaitingOwner.

## 2026-12-10, strict ₹0 budget

- Owner: the entire system stays on free tiers unless the business booms; asked the agent to decide.
- Found: 9 active Secret Manager versions (6 free). No Google data-transfer free amount from Mumbai. Google's alerting is becoming chargeable.
- Decided: postpone the production release and backups until just before opening; use GitHub Actions for the alert; clean up secrets; lower the budget alert to ₹50. Design revised; building now.
- To check with the owner: whether the Google account is still on its free trial, because a trial that ends without an upgrade stops staging.

## 2026-12-10, built

- Coming-soon page (apps/edge, SITE_MODE), daily Site check workflow, config.env untracked (local copy kept), docs: setup 10.6, 12, 13; runbook 9, 14; ADRs 0003, 0020.
- Checked: Worker tests 44, script tests 135, lint, Worker deploy dry run; page at 320, 360 and 1280 px, no accessibility violations (axe).
- Not proven: the live Worker at the real domain. The .ua/ code map is not updated yet. Site check will fail daily until the Worker is deployed.

## 2026-12-10, Google billing

- Owner: the trial credit ends 31 January 2027 and the account is already upgraded to full. Staging will not stop; anything above the free limits is charged from 1 February. Setup 12.3 updated; check real costs before then.

## 2026-12-10, coming-soon page live

- Merged (PR #8). The owner deleted the parked-page A and www CNAME records and deployed the production Worker.
- Verified live: argivasilvers.com shows the page, www and http redirect to it, /admin redirects to it, robots.txt allows; staging still answers 200 with the shop; MX, SPF, DKIM and DMARC unchanged.

- Correction: Secret Manager has 7 active versions, not 9 (2 were already destroyed). Deleting only argiva-production-auth-secret brings it to the free 6.

## 2026-12-10, done

- Verified: 6 active Google secrets, budget alert 50 rupees, GitHub required reviewer on production, Dependabot updates, secret scanning and push protection on, no open alerts; Site check run passed; staging healthy.
- The .ua/ code map was extended by hand for this small change (6 nodes). Its recorded commit is unchanged, so the next full update re-reads these files.
