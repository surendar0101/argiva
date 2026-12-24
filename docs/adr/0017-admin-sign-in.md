# 0017. Admin sign-in, access control and audit log

- Status: Accepted
- Date: 2026-11-27
- Deciders: Owner (+ agent)
- Adds to: [0008](0008-admin-rbac-maker-checker.md) (roles, 2FA, idle sign-out, audit log). The library choice is from [0004](0004-tech-stack.md).

## Context

Only invited people may enter `/admin`, with permissions enforced on the server ([stage 1 design](../superpowers/specs/2026-11-27-stage1-pricing-signin-design.md)). There is no email service and no domain mailbox yet, so nothing can be sent by email.

## Options considered

- Better Auth with our own role checks. Proven password, Google and authenticator support; we add the invite rule and the code step for Google. Chosen.
- Our own sign-in. Full control, but security code we would have to get right ourselves. Rejected.
- A hosted sign-in service. Less to build, but another account and possible cost. Rejected.

## Decision

- **Invited only.** Nobody can sign up. The first Owner is created by the owner command (`pnpm owner-account`); the Owner adds everyone else and hands over a one-time temporary password, which must be changed. Passwords are 12 to 128 characters.
- **Google** is optional, for added, active people whose email Google reports as verified and who have completed their password change. It never creates a person.
- **Authenticator code** for Owner and Manager on every sign-in method, with ten single-use backup codes. A session counts as verified only through the app's own check; the library's set-up, code, trusted-device and change-password endpoints are switched off and replaced, so that counting and locking happen in one transaction under the person's row lock.
- **One guard.** Every admin page and action asks it first: session, active, password change, code, permission (`can` in `@argiva/domain`), all read from the database on each request. Admin services check again.
- **Idle sign-out** after 30 minutes: the session's expiry is the idle deadline, moved forward by activity at most once a minute.
- **Limits** in the database: 10 wrong passwords or 10 wrong codes lock that step for 15 minutes; per-address and per-person speed limits.
- **Audit log:** written in the same transaction as what it records. If it cannot be written, the sign-in or change is refused.
- **No query values in logs** (added 28 November 2026): a failed query's error holds the values sent, including session tokens and password hashes. One redactor (`@argiva/db/redact`) replaces such errors with the query text and error code. It wraps `console.error` and `console.warn` at server start (which covers Next.js's own error logging, checked against the built server) and the sign-in library's logger, and the migrate and seed commands use it. Considered instead: catching errors in each service, which is easy to miss in one place.
- **Settings:** `AUTH_SECRET` (from Secret Manager in the cloud), optional Google values and optional trusted proxy ranges, through `@argiva/config`.

## Consequences and accepted trade-offs

- **Someone who knows a staff email can lock that person's password** for 15 minutes, again and again. Google sign-in and an existing session are not affected.
- The sign-in lock is checked and counted in separate steps, so attempts arriving at the same instant could slightly exceed 10; the per-address limit narrows this. Locks do not grow longer on repeats.
- **Until the first authenticator code is confirmed, the password is the only factor:** whoever signs in first sets up the authenticator. An Owner reset recovers. Since 2026-12-24 an authenticator reset also replaces the password with a temporary one, so a stolen old password cannot be used to set up a new phone.
- An authenticator code can be used again within its short validity window (about 90 seconds). Preventing this needs another database column. The backup code comparison is not constant-time.
- Backup codes cannot be regenerated on their own; the Owner resets the authenticator.
- Catalog Editors are not asked for a code unless they already have an authenticator.
- The planned `sessions.last_active_at` column was removed: the expiry does that job. A local database built from the earlier migration must be reset.
- There is no maximum session length while a person stays active.
- To keep browsing from signing people out, `proxy.ts` sends the session cookie back with a fresh 30 minutes on admin page loads **without checking the database**. This can lengthen the cookie of a session that has already ended; the guard still refuses it.
- A session ended at the very instant of a password check during authenticator set-up could still have an unconfirmed secret written; it cannot be confirmed with that session.
- The password can be changed only at the forced step. Otherwise the Owner command or another Owner resets it.
- **One secret does two jobs.** Changing `AUTH_SECRET` signs everyone out and makes every stored authenticator key and backup code unreadable, so every authenticator must be reset ([runbook](../runbook.md#changing-the-sign-in-secret)). The library can hold several secrets at once; that is not set up or tested here.
- The database's own error message and detail are not logged, because they can repeat a row's values. Diagnosis rests on the query and the error code. Text written to the log in any other way than `console.error`, `console.warn` or the library's logger is not checked.
- The library also reads some settings of its own from the environment (for example `BETTER_AUTH_SECRETS` and trusted origins). Deploys do not set them; do not add them.
- Client addresses for limits come from `X-Forwarded-For`. A proxy in front (such as Cloudflare) needs its ranges in `TRUSTED_PROXY_RANGES`, and direct access to the Cloud Run address should then be restricted. TODO(owner): decide how, before adding a proxy. Decided and built on 2026-12-09: [ADR 0020](0020-cloudflare-worker-in-front-of-cloud-run.md).
- The audit log is add-only **by code only**: the database does not prevent changes. It is never trimmed and can be flooded by refused sign-ins from many addresses. Requests refused by speed limits or as badly formed are not recorded. TODO(owner): how long to keep entries.
- Not built, although 0008 lists them: an email alert for a sign-in from a new device (no email service yet), an audit screen (since built: [0021](0021-price-changes-offers-and-history.md)), and the Fulfilment and Support roles in the admin. 0008 says only the Owner sees the full audit log. The stage 1 design lets the Owner and Manager read it in the database, but that is policy only and not enforced: whoever holds the database connection string can read (and change) it.
- Real Google sign-in is covered only by tests with a stand-in until the owner tries it with real credentials.
