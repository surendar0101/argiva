# Stage 3 log: price changes

## 2026-12-10

- The owner asked for a faster pace. Stage 3 started at once; requirements were already agreed on 27 November 2026.
- Found: saving a rate already changes no saved price, so one "prices out of date" review covers rates, charges, rounding and GST. Design: docs/superpowers/specs/2026-12-10-stage3-price-changes-design.md, awaiting approval.
- Agent decisions to confirm: product-wide offers are a percentage; after GST, round to the nearest rupee only (settles the open rounding question).
- The owner approved the design, including both decisions.
- Task 1 (price rules) done: after GST rounds to the nearest rupee; adjustPrice and reviewPrice in @argiva/domain.
- Task 2 (review, publish and batch approval service) done.
- Task 5 (history screen) built and reviewed in a separate worktree; to be merged after Task 3.
- Task 3 (prices and approvals screens) done; Task 5 (history) merged.
- Task 4 (offers) done; migration 0006.
- Docs written (ADR 0021, runbook 15). Independent review of tasks 1 to 5: 1 critical (a bulk rise could be applied twice), 3 important, 8 minor. Fix wave follows Task 6.
- Task 6 (practice, help, one-row phone menu) done. All ten review findings fixed and re-reviewed. Task 7 done.
- Final checks: web 1697, integration 886, domain 220, db 73, pricing 86, scripts 135, lint and typecheck clean; browser suite 200 of 201, the one failure (a colour-contrast sample under load) passed on rerun.
- Not done by the agent: staging check; timing a 200-price publish on staging.
- Awaiting the owner's commit and merge.
- Merged (PR 11). Dependabot's warnings (esbuild, glob, minimatch, cross-spawn, all developer tools) fixed with pnpm overrides on branch package-fixes; pnpm audit finds nothing.
