# Stage 2 log: products, stock and photos

Earlier entries from 8 December are in [stage-1-pricing-signin.md](stage-1-pricing-signin.md).

- 2026-12-08: decisions: one silver type and finish per product (copy for another); piece-rate pieces taking an approved size price go on sale at once, calculator pieces wait; new tables beside the old; two releases (2a, 2b).
- 2026-12-08: wrote [the design](../docs/superpowers/specs/2026-12-08-stage2-products-stock-design.md); builder check done by the controlling session (no reviewer agent). Awaiting approval. No product code.
- 2026-12-08: owner approved the design, adding that every new feature must be tryable in the playground (design, roadmap rule and state rules updated). Writing the 2a plan.
- 2026-12-08: 2a plan written (11 tasks) and self-reviewed: fixed comma-weight contradiction and two signatures. Awaiting review and execution choice.
- 2026-12-08: owner asked which execution mode is faster and more efficient. Answered: Native; suggested adding one review after Task 5 (prices and approval). Awaiting choice.
- 2026-12-08: owner chose subagent-driven (now the default). Plan accepted. Starting execution.

- 2026-12-08: owner asked which registrar to use. Suggested Porkbun for both .com and .in (Cloudflare Registrar's list has no .in), DNS on Cloudflare; GoDaddy/BigRock remain fine if INR/UPI billing matters. Owner has not chosen or bought yet.
- 2026-12-08: Task 1 (product rules, permissions) done; review clean.
- Owner (2026-12-08): business goes India-wide first, global later or alongside. Advice given: Porkbun for .com and .in, Hostinger India if USD auto-pay is a problem; keep DNS on Cloudflare; keep .com primary. Awaiting owner's choice.
- 2026-12-08: Task 2 (tables) done after one fix round: review found one version column covered stock and price; added priceVersion and a composite key; plan updated.
- 2026-12-08: Task 3 (lists, product details) done after one fix round (unaudited dropped price request; file split).
- 2026-12-08: Task 4 (sizes, quantities, pieces) done after one fix round. Ruling for the owner: changing a calculator item's weight clears its saved price.
- 2026-12-08: Task 5 (prices and approval) done, review approved. For the owner: a deactivated silver category still prices its existing products.
- 2026-12-08: owner asked for progress to be saved at each step. Added a resume note beside the build ledger; Task 6 in progress.
- 2026-12-08: Task 6 (screens) built; web unit 905, integration 622, browser 144 of 145 (flaky sign-in, to be investigated in Task 10). Ruling for the owner: editors may not change charge lines. In review.
- Task 6 review was cut off by the usage limit and resumed at the owner's request.
- Task 6 review: needs fixes. Ruling for the owner: a Catalog Editor can never change or remove a saved price, directly or indirectly (no charge changes; weights only where unpriced; cannot remove a priced size). Fix round 1 started.
- Task 6 done after one fix round. Question for the owner: a Manager can clear a saved price by reweighing or removing a priced item. Task 7 started.
- Task 7 ran unusually long and its work could not be auto safety-checked; verified no commits and activity only on the throwaway database. Waiting for its report.
- Task 7 (home, low stock, help) built; temporary test items verified removed. In review. Battery low at 13:34.
- Task 7 done after a wording fix. Task 8 (practice rules) started.
- Task 8 (practice rules) built; in review. For the owner: practice copies of real products stay in the browser after sign-out.
- Task 8 done, review approved. Next Task 9 (practice screens).
- Task 9 (practice screens) built; in review.
- Task 9 done, review approved. Open owner decision widened: practice copies of products also stay after sign-out. Task 10 started.
- Task 10 (browser tests) built: 161 browser tests passed twice; intermittent failure traced to a race in a test. In review.
- Task 10 done, review approved. Task 11 (documentation, clean-copy verification) started.
- Task 11 done: clean copy passed (unit 1485, integration 646, browser 161, image smoke). Whole-change review started.
- Whole-change review: ready to merge, 6 minor findings; fixing five of them in one round.
- 2a finished: final fix wave re-reviewed clean, controller checks pass, handover written (sdd/stage-2a-handover.md). Awaiting the owner's commit.
- Owner confirmed Neon is Postgres 18 and committed 2a (af60a98); CI running. At the owner's request restarted the local dev server and applied migration 0004 and the reference seed to the local database.
- 2a merged (PR #4). Watching CI and staging deploy; code map update started (lean, 143 files).
- Code map updated to 96e6cd8: 546 files, 1294 nodes, 3916 edges, 17-step tour, validation 0 issues. Uncommitted.
- CI on main and staging deploy passed; staging reports f6b75e9, ready 200, /admin redirects to sign-in. Screens not tried by anyone on staging.
- Owner committed the code map and notes; will try staging later. Decided: Manager price clearing requires approval; practice copies are cleared at sign-out. Asked how the approval should work.
- Owner chose A for Manager price clearing (only the Owner; Manager is told to ask). Writing the 2b plan.
- 2b plan written (12 tasks) and self-reviewed; design amended with the two owner decisions. Awaiting review.
