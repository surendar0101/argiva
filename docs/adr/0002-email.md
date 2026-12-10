# 0002. Email (mailboxes and transactional email)

- Status: Accepted
- Date: 2026-10-31
- Deciders: Owner (+ agent)

## Context
The business needs branded mailboxes for the family (support, owner) and automated emails (order confirmation, password reset, admin alerts) at near-zero cost.

## Options considered
- Mailboxes: Google Workspace (paid per user), Zoho Mail free/Lite, or forwarding only.
- Transactional email: Resend free tier, Amazon SES, or the mailbox provider's SMTP.

## Decision
- Mailboxes: Zoho Mail free or Lite, with SPF, DKIM and DMARC set up on Cloudflare DNS.
- Transactional email: Resend free tier, sent from a subdomain, behind an `EmailProvider` interface.

## Consequences
- Keeping mailbox and transactional sending on separate services protects the reputation of the main domain.
- Moving off Resend later means writing a new adapter, not changing the app.
- The support address is `support@argivasilvers.com` (created 2026-12-10; an alias of the owner's mailbox).

## Update, 2026-12-10
The owner confirmed Zoho Mail on the free plan only; paid plans wait until the business has grown a lot. Accepted limits: 5 users, one domain, and no IMAP or POP (Zoho's website and app only). Resend stays the choice for transactional email, to be set up before checkout.
