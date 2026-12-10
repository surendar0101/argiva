# Production readiness, shop closed: design

Date: 2026-12-10. Status: revised the same day for a strict ₹0 budget. The owner said to keep the whole system on free tiers and asked the agent to take the decisions.

## Why

The shop cannot sell yet, and the domain shows Hostinger's parked page. The owner wants production prepared safely now, with the shop closed behind a "coming soon" page, and then to return to building the shop.

## Goals

- `argivasilvers.com` shows a branded coming-soon page.
- Running costs go to ₹0 as far as free tiers allow, and the owner hears early if anything starts to cost money.
- The known security gaps are closed.
- The owner gets an email if the page goes down.

**Postponed until just before the shop opens, because they cost money or protect nothing yet:** the production release, the production edge secret, and backups (the production database is empty).

**Not included:** shop features, checkout, Resend, Sentry, rewriting git history.

**Failure would be:** the unfinished shop becoming visible, staging breaking, email breaking, or a bill.

## Approaches

| | Trade-off |
| --- | --- |
| **A. Cloudflare Worker serves the page (owner chose this)** | Instant and free, works even if Google is down, and the shop stays unreachable. Opening later is one setting and a redeploy |
| B. The website app shows the page | Slow first load, more code to remove later, and a mistake could expose the shop |

## Design

### 1. Coming-soon page (`apps/edge`)

- New Worker setting `SITE_MODE` per environment. Only the exact value `open` forwards visitors; anything else, including a missing value, shows the page. Staging is `open`, production `closed`.
- When closed, the Worker never contacts Cloud Run, so it needs neither the production address nor the secret. The page can go live before the first production release.
- `/` answers 200 with the page. Other paths go to `/` with a temporary redirect (302). `www` and `http` still go to `https://argivasilvers.com`. `/robots.txt` allows indexing.
- The page is one self-contained file: no scripts, trackers or outside fonts. Colours come from the existing design tokens. It must work on phones, pass the accessibility check, and send the same kind of security headers as the shop.
- Text, from the approved brand copy except where marked:
  - **ARGIVA Silvers**
  - Modern Silver. Timeless Stories.
  - A family legacy, carried forward with a modern touch.
  - Coming soon *(new)*
  - Links: Instagram `@argiva_silvers`, and `support@argivasilvers.com`

### 2. Keeping it free

Checked on 10 December 2026 against Google's pricing pages and the live project:

| Service | Free limit | Now | Decision |
| --- | --- | --- | --- |
| Google Secret Manager | 6 active versions, then about $0.06 each a month | 7 | Delete the unused production sign-in secret (recreated at opening). Leaves 6. Corrected: an earlier count of 9 included 2 versions that were already destroyed |
| Google image storage | 0.5 GB | 0.12 GB | Nothing |
| Google Cloud Run | 2 million requests, 180,000 vCPU-seconds a month | Staging only, switches off when idle | Nothing |
| Google data sent to visitors | No free amount from Mumbai | Staging testing only | Not avoidable while hosting is in Mumbai; expected to be tiny. Review before opening |
| Google alerting | Becoming chargeable; Google's pages disagree on the price | Not used | Use GitHub Actions instead |
| GitHub Actions | Free for public repositories | In use | Nothing |
| Cloudflare Worker, Neon, Zoho | Free plans | In use | Nothing |
| Cloudflare R2 | 10 GB, then billed | In use | Watch |

- Lower the Google budget alert from ₹500 to ₹50. It warns; it does not stop spending.
- Before the shop opens: hold each environment's secrets as one Secret Manager secret, so both environments fit in the free 6; review data charges and whether all-Cloudflare hosting would be cheaper.
- Unavoidable: the yearly domain renewal and, once selling, Razorpay's fee on each sale.

### 3. Security

- Stop tracking `config.env`, add it to `.gitignore`, keep the owner's local copy. History keeps the old copy: it holds identifiers, not passwords.
- GitHub: the owner as required reviewer on `production`; secret scanning, push protection and Dependabot security updates on. All free for a public repository.

### 4. Alert

A daily GitHub Action checks that `https://argivasilvers.com/` answers with the page and that the domain still publishes its mail records. If not, the run fails and GitHub emails the owner. GitHub pauses scheduled jobs after 60 days without repository activity; the runbook says how to turn it back on.

### 5. Documentation

Setup guide, runbook, ADRs 0003 and 0020, READMEs, docs index, roadmap and code map.

## Order

1. The agent builds the page, the check and the docs, test first. The owner reviews, commits and merges.
2. Owner: Cloudflare (remove the parked-page records for the bare domain and `www`, **leaving all mail records**), then deploy the Worker.
3. Owner: GitHub security settings and the Google clean-up.
4. Check everything, including one email each way and that staging still works.

## Left to the builder

Page layout, the exact redirect and header code, the check script, and file names.
