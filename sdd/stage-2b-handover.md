# Stage 2b handover (9 December 2026)

Photos, publishing, the practice versions of both, and the R2 deployment settings. Nothing is committed since `b254976` (branch `stage-2b-photos`). Stage log: [stage-2-products-stock.md](stage-2-products-stock.md). Plan: [2b plan](../docs/superpowers/plans/2026-12-08-stage2b-photos-publishing.md). Decision record: [ADR 0019](../docs/adr/0019-photo-storage-and-publishing.md). Operations: [runbook](../docs/runbook.md). Account steps: [setup, section 9](../docs/setup.md).

## What you can do after this stage

- Catalog Editors and above add up to 5 photos per product (JPEG, PNG or WebP, 10 MB each), reorder, remove, and write a description for each. Photos are resized and stripped of location and camera data.
- Owners and Managers publish and unpublish a product. A published product cannot lose its name, code, category, product photo, silver type, description or care instructions.
- The playground lets anyone try photos and publishing. Pictures stay on the device, nothing is uploaded, and all practice data is cleared at sign-out.
- Until stage 4, no photo is visible to anyone except signed-in staff.

## Before merging

1. **Migration 0005** only adds tables and two columns (`publishedAt`, `publishedBy`). Brief locks only. Rollback notes are in the runbook (rolling back roughly doubles the current rate-limit windows).
2. **Without R2 nothing breaks.** Leave the four R2 variables unset and the site deploys as before with uploading off. If you set only some of them, the deploy stops at its first step and names the missing ones.
3. **Memory is now 1Gi** for the web service (photo processing).
4. `.dockerignore` now lists `neon.env` and `config.env` (you approved this on 9 December). Commit it.

## Before real photos can be uploaded (your one-time setup)

Follow [setup.md section 9](../docs/setup.md): Cloudflare account, a **private** R2 bucket in the Asia-Pacific location, a bucket-limited access key, a cross-origin rule allowing `PUT` with `content-type` from the exact site address only, a 1-day rule for `pending/` files, the two secrets, then the four GitHub variables. The site address needs the domain route (still open). Cloudflare may ask for a payment method.

## Verification

- Clean copy (empty folder, frozen install): build, lint, type check all pass. Unit 1786 (config 81, domain 186, pricing 83, screens 47, database 72, web 1317). Script tests 117. Integration 786. Browser tests 185 (phone and desktop). Docker image: migrate, seed and smoke on an empty database 8 of 8; `sharp` loads in the image; no `neon.env`, `config.env` or `.env` in the image.
- Two earlier full browser runs failed only while the machine was heavily loaded (load 17 to 21); later runs passed with no test change.
- Whole-change review (strongest model): 0 Critical, 1 Important, 12 Minor. One fix wave done and re-checked (approved, 0 Critical, 0 Important).
- **Not proven:** a real R2 upload (needs your account; confirm on staging); the `sharp` check on the amd64 CI runner (only arm64 was run here, so the first CI run of the `container` job is the proof); screens judged by a person.

## What the review caught and we fixed

- The security rules did not limit where admin scripts may send data. Now they allow the site itself plus your R2 address only (when R2 is on).
- Next's image optimiser could be pointed at private photo links. Now limited to the site's own images.
- R2 account id and bucket names are format-checked at deploy and start-up.
- Photo descriptions now accept the joiner characters needed for Tamil, Hindi and emoji text.
- Expired-upload cleanup and leftover photo files after a late failure.
- Several doc statements that did not match the code.

## For you to know (accepted, not fixed)

- A Manager may still reweigh a priced piece-rate piece; only changes that clear a price need the Owner.
- Practice data clears when the sign-in page next opens after a self-ended session, as well as at sign-out. All practice data, including made-up items, is cleared.
- A real published product copied into practice arrives as a draft without photos.
- The guide's "publish" step goes back to not done after a product is unpublished.
- Small accessibility notes: several status messages per photo set, and the fifth step sits alone on a row on a phone.
- Under local-only settings the page rules allow any websocket address (never on staging or production).
- Alt text still accepts a couple of invisible characters (cosmetic).
- Seeded photos in tests have no files, so the server log shows harmless "stored photo could not be read" lines.

## Still open from earlier (yours)

- Remove the tracked `config.env` from the public repo.
- GST rounding after tax; 12-hour maximum session; trim `sdd/state.json`.
- "Placement proposed" roadmap items.
- Create a staging Owner and try the stage 2a screens.
- The domain route to Cloud Run (another session).

## After you commit

Ask me to update the code map (`.ua/`) and I will delete the local build workspace (`.superpowers/sdd/2026-12-08-stage2b-photos-publishing/`).

## Every ruling made on the owner's behalf

In the order made; full text with costs is in the local ledger.

1. Task 3 provides the signing helpers and Task 6 owns the upload route (file placement only).
2. Removing the last photo was allowed until Task 7 added the published check.
3. A Manager may still reweigh a priced piece-rate piece; a Catalog Editor stays refused. Cost if wrong: one more refusal.
4. The "once per document" baseline and "check before saving" fixes were added to Task 9 (cheap, same files).
5. A CI step checks that `sharp` loads inside the built image.
6. A pending file deleted after recording stands (retry possible); a leftover original is removed by R2's 1-day rule.
7. The same-tab sign-out test cannot reach the stale-baseline path in a real browser (sign-in ends with a full page load); a unit test is the guard, and the browser test stays as a regression check.
8. The `sharp` amd64 check is only provable by the first CI run; the arm64 run passed.
9. Task 11 minors accepted: weak refusal-text assertions backed by database checks, a calculator product seeded with a piece-rate-shaped price, seeded rows not cleaned in the throwaway database, log noise.
10. The whole-change review ran before the clean copy, so one clean copy covers the final tree.
11. The guide's publish step reverting after unpublish, and the minor accessibility notes, were accepted.
12. Two minors from the fix-wave check were accepted (local websocket wildcard, invisible characters in alt text).
