# Admin redesign: resume ledger

Read this after `sdd/state.json` when returning from any break. Continue from the first row not marked `done`.

## Where we are
UPDATE 2026-12-23: Rounds 0 to 6 done. Round 8 proposal waits for the owner (E1, E2). Round 7 (sign-in mock) is made during build Part 1. Older notes below are history.

Brainstorm plan APPROVED by the owner (2026-12-14) with the loophole checklist (plan section 8). Round 0 audit finished and merged; owner decides the 4 closing points in audit/README.md. No code, no mocks yet. Owner added two pointers on 2026-12-14 (own distinctive admin look; every step logged for hassle-free resume); both are recorded.

## Ledger
| # | Step | Status | Output |
|---|---|---|---|
| 1 | Brainstorm plan drafted | done | brainstorm-plan.md |
| 2 | Owner pointers recorded (look decoupled from shop; logging protocol) | done | brainstorm-plan.md sections 1, 3, 4, 6; state.json decisions.adminRedesignPointers |
| 3 | Owner approves the brainstorm plan (+ loophole checklist, section 8) | done | brainstorm-plan.md |
| 4a | Round 0 audit, part A: access, sign-in, data-integrity loopholes (static read) | done | audit/a-loopholes.md |
| 4b | Round 0 audit, part B: screen-by-screen UX and wording (words, steps, states, phone) | done | audit/b-ux.md |
| 4c | Round 0 audit, part C: speed (DB trips, load per page) | done | audit/c-speed.md |
| 4d | Merge A, B, C into one short report for the owner | done | audit/README.md |
| 4e | Owner answers Round 0 closing points (accepted all four proposals) | done | audit/README.md |
| 5a | Opus design brief: navigation, Home, 3 look directions (critical decision, owner rule) | done | mocks/round-1-2/design-brief.md |
| 5b | Mock engine + Direction B (Hallmark) + index, built from src/ by build.mjs (sonnet) | done (walk: 36 assertions pass) | mocks/round-1-2/src, direction-b-hallmark.html |
| 5c | Directions A (Bahi) and C (Kasauti) skins (theme-a.css, theme-c.css) (sonnet) | done (first pass; zero FAIL) | direction-a-bahi.html, direction-c-kasauti.html |
| 5d | Opus critique of B: 20 issues (6 must) | done | mocks/round-1-2/critique-b.md |
| 5d2 | Fix B per critique (sonnet; app.js, base.css, theme-b.css, walk.mjs) | done (walk 74 checks pass; not done: CB17 toggle, CB18 reason field) | src/NOTES.md 'Hooks for looks A and C' |
| 5d3 | Update A and C skins for the new hooks; contrast table; re-walk all three (sonnet) | done (contrast all pass; NaN bug fixed; walk zero FAIL) | src/contrast.md |
| 5e | Publish as private artifact; owner picks one look and reacts to layout | done; owner replied 2026-12-15 (see 6a) | https://claude.ai/artifact/GU2EENoMmtfXrCVBHb9qJG (slug 7d3eeb25-923e-44d1-ba33-df69cfd4e389; sources in mocks/round-1-2/, rebuild: node build.mjs, then add claude:search meta and republish) |
| 6a | Merge B+C into one look with matching light and dark modes (Opus spec, then sonnet build, then Opus check) | done: Opus review verdict ready; published (same link as row 5e, now Hallmark light+dark); waiting for owner | mocks/round-1-2/look-spec.md |
| 7a | Round 3 spec (Opus): product add/edit, both options (Quick add + one page with autosave vs short steps) in the Hallmark look | done | mocks/round-3/spec.md |
| 7b | Build Round 3 mocks: leftover fixes L1-L6 + Option 1 (sonnet) | done (walk 722 checks, contrast 0 failures) | mocks/round-1-2/ (engine) + round-3/spec.md |
| 7c | Build Option 2 (short steps) + Compare page (sonnet) | done (walk zero FAIL, contrast 0 failures) | - |
| 7d | Opus review of Round 3 mocks (done: ready; recommends Option 1 with D2a; 10 small fixes made; 12 bigger issues in mocks/round-3/review-round3.md); published; owner compares options and decides D1-D7 | published; owner chose Option 1 (2026-12-22), D2-D7 decided | - |
| 8a | Fix pass on Option 1 (12 bigger issues in round-3/review-round3.md + D3: Silver not pre-filled); Option 2 stays archived (sonnet; Opus re-check) | done 2026-12-23: Opus re-check ready (4 small fixes, walk 1272 ok, 0 FAIL); artifact updated, version 1797964249-8e51 | mocks/round-1-2/src (r3.js, r3.css) |
| 8b | Round 4: product list and bulk prices (Opus spec, sonnet build, Opus review, publish) | done 2026-12-23: built, Opus review ready (12 small fixes; walk 1962 ok, 0 FAIL), artifact updated v1797969481-664b; fix pass B1-B10 next (row 8c) | mocks/round-4/ |
| 8c | Round 4 fix pass: review-round4.md B1-B10 (B1 Approve all confirm sheet + token + badge; B2 chunks of 200; B3 Keep my price re-applies rounding/GST) (sonnet; Opus re-check) | done 2026-12-23: Opus re-check ready (4 fixes incl. GST stacking bug; walk 2126 ok, 0 FAIL); artifact updated v1797991639-07d1 | mocks/round-1-2/src (r4.js, r4.css) |
| 8d | Round 5: remaining screens (Today, Approvals, Categories and silver types, Settings, orders placeholder) (Opus spec, sonnet build, Opus review, update artifact) | spec done; D1-D5 accepted 2026-12-23; 5A built (walk 2670 ok, 0 FAIL); 5B built; Opus review ready (13 fixes, walk 3162 ok, 0 FAIL); artifact updated v1798016130-7692; done 2026-12-23: fix pass + Opus re-check (walk 3334 ok, 0 FAIL); artifact updated v1798020783-889f | mocks/round-5/ |
| 8e | Round 6: Preview as customer (Opus spec, owner decisions, sonnet build, Opus review, update artifact) | done 2026-12-23: parts A and B built and reviewed; walk 4097 ok, 0 FAIL; on the link (version 1798033281-9c38); C1 to C4 go to the build | mocks/round-6/ |
| 6 | Rounds 3 to 7: product flow, list, other screens, preview, sign-in | not started | - |
| 7 | Round 8: speed and structure | proposal written 2026-12-23; owner decides E1 and E2 | round-8/structure.md |
| 8 | Design doc, reviewer check, owner approval, then build plan | not started | - |

## Standing notes
- RFID scan-and-add is a future feature: keep room (brainstorm-plan section 9). Include the scan slot, find-by-code-or-tag lookup and Count stock mode in the module contract, Round 3 (Quick add) and Round 8 (structure).

## Blocked / waiting on owner
- Owner: use the Compare button in the control strip at https://claude.ai/artifact/GU2EENoMmtfXrCVBHb9qJG, run the 12-step script in both options, decide D1-D7 (mocks/round-3/spec.md). After the pick: one fix pass for the 12 bigger issues in review-round3.md, for the chosen option.
- (earlier, done) Owner reviews the merged light/dark look at https://claude.ai/artifact/GU2EENoMmtfXrCVBHb9qJG (row 6a). Minor open items from review-hallmark.md: GFT-0004 shows PROBLEM for a pending price; Preview appears twice on phone product page; stock label differs phone/computer; Photo label caps; faint dark practice frame; approvals count not a badge; CB17/CB18 leftovers.

## First thing to do on return (2026-12-22)
Start row 8a: spawn a sonnet agent to apply review-round3.md's 12 bigger issues and D3 to the Option 1 mock (files: src/r3.js, r3.css, app.js; rebuild with node build.mjs; walk with node src/walk.mjs, zero FAIL; republish with publish_files to slug 7d3eeb25-923e-44d1-ba33-df69cfd4e389 after adding the claude:search meta, see sdd/redesign.md 2026-12-20). Use model opus for the Round 4 spec and review (owner rule), sonnet for builds. Then row 8b.

(older note)
Read audit/README.md; once the owner answers, start Rounds 1 and 2 (clickable mocks, phone and computer, sample data marked).
