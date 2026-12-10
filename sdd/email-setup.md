# Email setup log

## 2026-12-10

- The owner chose the order: email setup first, then production readiness.
- Checked: the live DNS publishes "no mail" (null MX, SPF `v=spf1 -all`, DMARC `p=reject`). These must be replaced or mail will be refused.
- Checked: no code in `apps/` or `packages/` sends email today.
- Zoho's pricing page (undated): the free plan has 1 domain, up to 5 users, 5 GB each, no IMAP/POP (Zoho's website and app only), and only in some data centres. Whether a new India account gets it is not confirmed.
- Resend's pricing pages: free plan 100 emails a day, 3,000 a month.
- Proposed, not yet approved: accounts and DNS only (scope A); one mailbox `owner@` with `support@` as an alias; Resend on a subdomain (ADR 0002); DMARC `p=none` first, tightened after about two weeks of clean reports.

## 2026-12-10, owner decision: Gmail only for now

- Zoho is dropped for now. The scope A/B proposal above no longer applies.
- The domain keeps its "no mail" DNS records, which also stop others from faking its address.
- Recommended, not yet decided: Resend before checkout (Phase 5) for order emails; optionally Cloudflare Email Routing to forward `support@argivasilvers.com` to Gmail.
- Open: which Gmail address to publish.

## 2026-12-10, owner decision: Zoho Mail, free tier only

- Reverses "Gmail only" above. The owner does not want to pay unless the business scales up greatly.
- Next: owner signs up (Forever Free, existing domain). DNS stays unchanged until the mailboxes exist.

## 2026-12-10, owner reports no Zoho free plan

- Zoho's India pricing page (as fetched today) still links a free sign-up: https://workplace.zoho.com/signup?type=org&plan=free ("select data centers" only). Owner to try once.
- Gmail with our own domain needs Google Workspace, which is paid.
- Gmail drops "Send as" for outside addresses in January 2027 (https://support.google.com/mail/answer/17101213), so "Gmail sends as support@" is not a lasting option.
- Cloudflare Email Routing: receiving is free and unlimited; free-plan sending goes only to verified addresses.
- Fallback proposed: Email Routing to a shop Gmail, replies from Gmail; Resend for shop emails before checkout.

## 2026-12-10, Zoho signed up and DNS live

- Owner signed up with Zoho (India data centre) and set the DNS. Stopped at the wizard's Email Migration step: skip it, there is no old mail.
- Checked on Cloudflare's nameserver and 1.1.1.1: MX mx/mx2/mx3.zoho.in, one SPF (`include:zoho.in ~all`), DKIM at `zmail._domainkey`, verification TXT, DMARC `p=reject`. The null MX and `-all` are gone.
- Changed plan: keep DMARC at `p=reject` instead of relaxing it, because SPF and DKIM are both in place and Zoho is the only sender. Relax only if the test fails. Resend must pass DKIM before it sends.
- Not yet confirmed: free plan (not a trial), DKIM enabled in Zoho, real mail both ways.

## 2026-12-10, mailbox ready

- Owner confirms: free plan, DKIM enabled, their own mailbox created, `support@argivasilvers.com` added as an alias.
- Docs written: setup section 11, runbook section 13, docs index, ADR 0002. Still to do: the two-way mail test.

## 2026-12-10, done

- Owner tested both ways: mail arrives, and SPF, DKIM and DMARC all PASS. Email setup is complete.
