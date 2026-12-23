# Admin redesign: Round 0 audit (merged report)

Date: 2026-12-14. Read-only, from the code; nothing was run or changed. Three detail files: [a-loopholes.md](a-loopholes.md), [b-ux.md](b-ux.md), [c-speed.md](c-speed.md). Counts and word numbers are estimates; real timings need measuring on staging (list in c-speed.md).

## The short version

1. **Security: one high finding.** Sessions never end while in use, and the authenticator code is checked once per session. One open Owner phone gives full control of staff and approvals (A1). The 8 h and idle rules you approved are not built yet; they fix this.
2. **Speed: Home is the slowest page** (about 28 + 3N database trips in a row). Every page pays for a 3-query session check and a transaction per read, and nothing shows while loading.
3. **Adding a product:** about 12 taps and 10 fields from Home to published for a one-size product. Home has no "Add a product" button. Every step is a full page load.
4. **What already holds:** role checks on the server on every page, action and the photo route; Manager prices wait for the Owner; only the Owner can clear a price; drafts stay out of the shop, sitemap and public photos; the practice area is isolated; uploads are checked.

## Loopholes (22 found; severity in a-loopholes.md)

| Severity | Findings | In plain words |
|---|---|---|
| High | A1 | No absolute session limit; code checked once |
| Medium | A2, A3, A5, A6, A8, A9, A10, A11, A12 | Editors have no authenticator; anyone knowing the Owner's email can lock them out repeatedly; temporary passwords never expire and own-password change is missing; staff resets and approvals need no extra check; the Cloudflare-only gate is off if the shared secret is unset (production value unverified); session expiry can lose typed work; audit log gaps (sign-out, refused attempts, authenticator set-up, failed uploads); nothing in the database stops audit rows being edited (production DB rights unverified); switching GST on does not warn about saved prices without GST |
| Low | A4, A7, A13 to A22 | Lock message reveals real emails; authenticator code reusable within 30 s; a deactivated Manager's request can still be approved; copy product lacks double-tap guard; unpublished photos cached up to 1 h; copied real rates linger in the browser; R2 cleanup of abandoned uploads unverified; others |

Not covered (need a run or your accounts): phone and browser behaviour, Cloudflare and Cloud Run settings, real production values.

## Speed (13 ranked fixes in c-speed.md)

Top causes: session check 3 queries per request; each read in its own transaction re-checking the person; independent reads awaited one after another; no loading screens or shared layout; unpaged lists; N+1 in pending requests; most saves re-render the whole admin; photo route goes through session check and R2 over a pool of 5.
Measure first on staging: Cloud Run to Neon round trip (everything scales with it), then cold vs warm on a throttled phone.

## UX (top 10 in b-ux.md)

Quick add for simple products (name, category, photo, price, quantity) with the rest behind "More details"; one sticky "Save and next"; per-size table with one Save; each missing item on the Check page links to its field; loading screens; unsaved-work guard on product steps; Products list paging; Help (about 1,900 words) needs search and deep links; charge templates take three routes for a rare feature; the details form has 22 to 30+ controls with a hint under nearly every one.
Already good: tables stack on phone, tap targets and bottom menu, announced errors, photos upload on pick.

## Needs your decision (Round 0 closing)

1. **Which findings matter most?** Agent proposal: security A1 plus the medium items go into the build as "must fix" (A1 is already covered by the approved sign-in rules); speed fixes 1 to 5 and loading screens go into the foundation part; the UX list shapes Rounds 1 and 3.
2. **Speed targets** (usable in 1 s, reaction in 0.1 s): keep as proposed until measured on staging? Proposal: yes, then adjust after the measurement.
3. **Staging measurement:** should I measure (needs a run against staging; read-only) before Round 1, or after the mocks? Proposal: after, so mocks are not delayed; the numbers feed Round 8.
4. **A5, A6 (Editor authenticator, self-service password) and A9 (Cloudflare gate):** these touch sign-in rules. Proposal: include them in the sign-in round (Round 7) for your decision, with an Opus review.
