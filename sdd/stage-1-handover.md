# Stage 1 handover (2026-11-28)

Pricing module, sign-in and roles, dashboard, playground and guide. Nothing is committed; the last commit is `5e9fa10`. Stage log: [stage-1-pricing-signin.md](stage-1-pricing-signin.md). Setup: [setup guide](../docs/setup.md). Operations: [runbook](../docs/runbook.md).

## Fixed on 29 November: deploy settings check

The owner approved the fix. The first deploy step now refuses a bad `APP_ENV` (anything but `staging` or `production`), `APP_BASE_URL` (not a full `https://` address) or `INSTAGRAM_URL`. The app and the check are tested against one list, [deploy-setting-cases.json](../scripts/deploy-setting-cases.json). A wrong but well-formed `APP_BASE_URL` still passes; a wrong `AUTH_SECRET` value is still only caught at start-up. Deploying without traffic, testing, then switching traffic remains a possible later change.

The original problem, as found on 28 November:

The last fix removed a safety check that ran before release. A wrong `APP_BASE_URL` (not `https`), `APP_ENV` or `INSTAGRAM_URL` now passes the database steps and is only caught when the new version starts. The reviewer measured the server accepting connections for about 0.1 s before exiting, so Cloud Run could plausibly send all traffic to a broken version (not tested on Cloud Run). The runbook line saying the old version keeps serving is unverified for this case.

Recommended fix at the time: check these three settings in the first deploy step, with tests in `scripts/workflows.test.mjs`. A separate later change could deploy without traffic, test, then switch traffic.

## Verification

29 November, clean copy including the deploy check: install, build, lint, type check, unit and script tests, integration 287, browser 141, and a Docker image migrate, seed and smoke on an empty database all passed. The lines below are the earlier 28 November record.

- Run on the final code by the controlling session: unit tests (7 of 7 packages), script tests 88, type check, lint, `git diff --check`.
- Reported by the last implementer: integration 287, browser 141, build, and a Docker image smoke on an empty database.
- Not proven: a real deploy, real Google sign-in, the cloud commands in the setup guide.

## Incidents

- A review check without a port number tried a login to the local database on port 5432 (`argiva-db-1`); refused, nothing changed.
- A test server fell back to port 5432 and tried a database that does not exist there; refused, nothing read or written. The test scripts now require an explicit address.
- Typing `pnpm owner` ran npm's own `owner` command, which contacts the public registry. Our command is now `pnpm owner-account`.
- One agent ran `git stash create` against instructions. No stash entry; files and branch unchanged.
- Another Claude session added a "headroom" evaluation to `sdd/` during this work. Left as is.

## Decisions made on the owner's behalf

Each line states what it costs if wrong.

- Setup: Ruling: no commits (owner rule), so each task's review range is a pair of git tree snapshots taken with a temporary index — cost if wrong: review packages are built by hand instead of the skill script.
- - T4 -> T5: sessions.lastActiveAt may be unused if the library's expiry gives the idle timeout. Ruling: T5 decides and removes it before the migration is final.
- - T9 -> T10, T11: Ruling: a menu entry is added by the task that builds its screen (spec: only built sections appear).
- Task 1: Ruling: implementer's rulings 1-9 accepted (reviewer agrees) — cost if wrong: message wording and edge reasons change.
- Task 2: Ruling: an unticked row keeps its saved price, for every row (overview: customers see saved prices only; nothing changes until published). `changed` means "changes if ticked"; add `typedPriceAffected` (before final differs from `after` final) so screens can list hand-set rows the new settings touch — cost if wrong: after a GST switch-on, unticked hand-set items keep a price without GST until the owner acts (stage 3 must warn).
- Task 4: Ruling: upgrade 'two_factors.user_id not unique' to Important (fixing after release needs another migration and duplicates break code lockout) — cost if wrong: the library may need two rows; the fixer must check.
- Task 5: Ruling: sessions.last_active_at removed (expiry is the idle deadline); per-account lock added (10 failures, 15 min) in two new users columns — cost if wrong: someone knowing a staff email can lock them out for 15 minutes.
- Task 5: Ruling: upgrade minor 7 (local-only AUTH_SECRET accepted outside local) into the fix — cost if wrong: none.
- Task 5: Ruling: proxy ranges become typed config, no invented Cloudflare list in code — cost if wrong: owner must set it when Cloudflare is put in front.
- Ruling: no separate reviewer for the version bump (diff is version lines only; final review covers it) — cost if wrong: a lockfile oddity found only at final review.
- Ruling: auditing of sign-ins and sign-in failures (spec section 2) has no task; it goes into Task 7 with recordAudit — cost if wrong: Task 7 slightly larger.
- Task 6: Ruling: close the enable race in code rather than document it; unconfirmed enrolment may still be restarted — cost if wrong: a little extra code around one library call.
- Task 6: Ruling: include minor "forwardCookies swallows every error" in the fix — cost if wrong: none.
- Task 6: Ruling: the residual (session/hash can change by a library writer during the ~0.1 s password check) is Minor, no fourth round — outcome equals set-up finishing just before the change, a revoked session cannot confirm, and Task 7 removes the library password-change writer — cost if wrong: an unconfirmed authenticator secret written for a session revoked in that instant.
- Task 6: Ruling: Task 7 replaces HTTP /change-password with our own server function under the users-row lock, revoking all other sessions — cost if wrong: Task 9 screen calls our function instead of the library.
- Ruling: audit records sign-in success/failure and code success/failure; unknown emails are recorded without the typed text — cost if wrong: less detail when investigating.
- Ruling: owner command works on Owners only and prints the database host and name before acting — cost if wrong: staff resets must go through the screen.
- Task 7: Ruling: rename the script to `owner-account` (so `pnpm owner-account ...` works and a bare name can never fall through to `npm owner`, which sends the arguments to the npm registry), in the Task 7 fix round — cost if wrong: owner types a different command name.
- Task 7: Ruling (implementer, accepted pending review): failed audit write refuses a sign-in; later password changes need the authenticator code first.
- Task 7: Ruling: fix round also takes the command rename, printing the real ?host=, and refusing non-boolean `active` — cost if wrong: none.
- Task 8: Ruling: carry T10 — in request mode, saving the current values while a request is pending supersedes (audited) that request; a new "create" request supersedes a pending create of the same kind and name (case-insensitive); the pending list flags a taken name — follows "a newer request replaces the older" — cost if wrong: small change to revert.
- Ruling: Task 9 menu shows only sections that exist (spec: only built sections appear); Tasks 10 and 11 add their entries — cost if wrong: none.
- Task 9: Ruling: carry T10 — confirm role changes (always when it is yourself or moves away from Owner), reset the role box after a refused save, add openAdminAction tests for enter_code/enrol_code/change_password — cheap and screen-level — cost if wrong: one extra confirmation click.
- Task 10: Ruling: include in fix round: stale/name-taken wording in the notice, failed pending read shows unavailable, clear the value when switching between percent and rupee bases — cost if wrong: none.
- Task 10: Ruling: carry T11 — Home cards for a Manager must not say "Waiting for the Owner" / "Reject it" for stale or name-taken requests (match the corrected notice) — cost if wrong: none.
- Task 11: Ruling: piece-rate prices stay ticked (module behaviour; hand-set means typed over a calculated price); fix the wording — cost if wrong: owner wants piece-rate prices unticked on GST switch-on (stage 3 review list).
- Ruling: carry T12 — playground move sentence becomes neutral ("This piece is now priced from X, so ...") so a later edit to that category is not credited to the move — cost if wrong: wording only.
- Ruling: carry T12 — e2e and server scripts require E2E_POSTGRES_URL (no silent default to port 5432), with CI setting it and the docs saying so — cost if wrong: the owner types one variable to run browser tests; easy to revert.
- Task 12: Ruling: carry T13 — deploy proxy-range check requires address/prefix per part (with tests) and test.slow() on the long admin browser tests — cost if wrong: none.
- Ruling: Task 13's whole-change review is the skill's final review, run by the controller after the documentation work — cost if wrong: none.
- Task 13: Ruling: include all listed documentation minors and the exact IPv6 deploy check in the fix round — owner-facing instructions — cost if wrong: none.
- Ruling: final whole-branch review runs on opus, with a source-only package to read first — cost if wrong: a less capable pass than the largest model would give.
- Final review: Ruling (replaces the Task 8 ruling in part): saving unchanged values withdraws only the saver's own pending request — a colleague's request must not vanish silently — cost if wrong: a Manager cannot withdraw a colleague's mistaken request by saving.
- Final review: Ruling: fix wave = C1, I1, M1, M2 and the docs they change; M3 (practice data after sign-out) and M5 (maximum session length) are owner decisions; M4 (smoke does not catch a wrong APP_BASE_URL) deferred — cost if wrong: another small round later.

## Deferred items

- Task 1: minor (deferred): no calculator test where suggestion differs from subtotal; overflow after GST rounding untested; some messages use internal words ("basis points", ids) — screens must map them; roundPaise trusts its types.
- Task 2: minor (deferred): a typed price equal to the new suggestion loses hand-set status (stage 3 publish should keep it); one test name overclaims.
- Task 2: minor (deferred): README/comment call `after` "your typed price" even for rows without one.
- Task 3: minor (deferred): test role/action lists not compiler-exhaustive; domain README reads as if enforcement exists already.
- Task 4: minor (deferred): no DB CHECKs on pricing values; additive-migration test allows unique index or FK on existing tables.
- Task 5: minor (deferred): lock check not atomic and locks don't escalate or expire; no absolute session lifetime; library reads BETTER_AUTH_SECRETS/TRUSTED_ORIGINS from env; Google error text differs for unknown vs deactivated; report says log level info, code warn.
- Task 5: minor (deferred): get-totp-uri call does not extend the idle deadline; no direct test of wrong-password counting on get-totp-uri.
- Next upgrade: minor (deferred): lockfile hand-reduced to next lines, a later install may reapply a jsdom/vitest dedupe; two historical plans still say 16.4.3; owner's argiva-web-1 image needs a rebuild to get the fix (tell owner).
- Task 6: minor (deferred): an authenticator code can be reused within its ~90 s window (needs a column to stop).
- Task 6: minor (deferred): backup code compare not constant-time; deactivation mid-attempt can still mark the session (guard refuses next request; needs comment); sessionToken returned for non-admin enrolled roles (docstring).
- Task 6: accepted risk (T13 ADR/runbook): before the first code is confirmed the password is the only factor; recovery is an Owner reset (T7).
- Task 6: minor (deferred): sign-in and change-password hooks have the same non-atomic check-then-count (rate limit 3 per 10 s per address narrows it) -- final review should weigh a shared atomic helper.
- Task 6: minor (deferred): one person's enrolment queue can hold all pool connections (rate limit in T9 bounds it).
- Task 6: minor (deferred): timing-based sign-in-not-blocked test (300 ms) may flake; one person's burst can hold pool connections (T9 rate limit).
- Task 7: minor (deferred): audit log add-only by code only (no DB trigger); library server-only setPassword not blocked; 429 and validation 400s not audited.
- Task 7: minor (deferred): cookie not cleared if compensating session delete fails; refusal audit write failure not logged; no recovery note if audit writes fail (T13 runbook); audit rows can be flooded, bounded by rate limit (T13); changeOwnPassword lets non-admin roles change with password only; all-Owners-deactivated recovery needs a new email (T13); secret-key pattern blocks "keyword".
- Task 7: minor (deferred): '&' or ';' in place of '?' prints a password parameter (exclude & ; = from DATABASE_NAME); address cut off before @host or token-as-user can print; Cloud SQL style socket (':' in path), '@' in query value and trailing-dot host are refused.
- Task 8: minor (deferred): timestamps use transaction start not clock time; invisible characters allowed in GST number and names; getPricingSettings logs nothing on error; whileHeld test helper does not prove the wait; case-insensitive uniqueness only enforced by service lock. Owner should know limits: GST rate max 40%, percent charge max 1000%, GST number format unchecked.
- Task 9: minor (deferred): temporary-password heading uses the browser-sent name; sign-in refusal reason visible in the redirect header; proxy re-issues cookie of a dead session (document); owner limits: password change only at the forced step (T13 docs).
- Task 10: minor (deferred): Manager cannot see rejections; renamed new-item request leaves both waiting; saving unchanged withdraws another Manager's request; unreadable settings error wording; reload after stale clears typing.
- Task 10: minor (deferred): rename title shows only new name; approval success does not name the request; note wording "not shown on screen yet"; mixed-case charge messages and stale charge numbers; template picker cramped on phones; "Add a category" heading after save.
- Task 10: minor (deferred): notice wording slightly inaccurate on a freshly loaded form; "was cleared" sentence stays and may not re-announce.
- Task 11: minor (deferred): practice data (with copied real categories incl. hidden charges) stays after sign-out (ask owner); two tabs overwrite; Manager category step ticks on any request; guide sits above approvals on phone; small working height on phones.
- Task 12: minor (deferred): screen list not tied to scans; no browser replay for settings/staff-change actions; only presence of AUTH_SECRET_NAME checked before build.
- Task 13: minor (deferred): shared proxy-range-cases.json not tracked by turbo cache.
- Task 13: minor (deferred): runbook says a non-https APP_BASE_URL fails at Deploy (it fails at Migrate); revisions list may not show traffic; setup 3.8 empty secret silently skipped; no unset after repeated 8.2.

Also from the final review: practice data stays in the browser after sign-out; no maximum session length; the deploy smoke test does not catch a wrong `APP_BASE_URL`; the log redactor misses contrived shapes (for example a database error converted to a text string before logging); the final reviewer only sampled the dashboard screen components; the setup guide requires only two CI checks, so a failing browser test would not block a merge; how to block direct `run.app` access behind Cloudflare is not designed.
