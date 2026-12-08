# Stage 2b: photos, publishing and guide — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (the owner's default). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owner and staff can add photos and publish products, practise both, and two corrections from 2a are made.

**Architecture:** A small storage interface (local folder or Cloudflare R2) behind the admin services. The browser uploads straight to storage with a short-lived link; the server then checks and rewrites the image. Publishing rules are pure functions in `@argiva/domain`, shared with the practice area.

**Tech Stack:** as 2a, plus `sharp` (image processing) and `aws4fetch` (signing R2 links). Pin exact versions at least two weeks old.

**Spec:** [Stage 2 design](../specs/2026-12-08-stage2-products-stock-design.md) (part 2b and the practice area).

## Global Constraints

- **No `git commit` or `git push`.** Additive migrations only. Shop code and old product tables untouched.
- Every service checks the role in the database and audits in the same transaction; stale saves are refused.
- Photos: JPEG, PNG or WebP, at most 10 MB (10 × 1024 × 1024 bytes), at most 5 per product and 5 per piece. The type is decided by the file's content, never its name.
- Hidden data (including location) is removed; the uploaded original is deleted after processing.
- Files are never kept on the web server outside `APP_ENV=local`: without R2 settings online, uploading is off with an explanation.
- Only signed-in staff can see photos. Shoppers see nothing until stage 4, and screens say so.
- Settings through `@argiva/config`; secrets only in Secret Manager or untracked local files. No agent creates cloud resources.
- Every new feature works in the practice area, in this release. Practice sends nothing to the server.
- Phone and computer, `--argiva-*` styling, WCAG 2.2 AA, plain English. Test first.
- Commands: `npx --loglevel=error pnpm@12.16.1` (written `pnpm`); tests use a throwaway `E2E_POSTGRES_URL`, never the owner's database.
- After each task update `sdd/state.json`, `sdd/stage-2-products-stock.md` and the build ledger.

## Decisions made in this plan (owner may change)

1. At sign-out **all** practice data on the device is cleared, made-up practice included, also when a session ends by itself.
2. A published product cannot lose what publishing requires (for example its last photo or its description); unpublish first. Losing a price or stock is allowed: it shows as unavailable.
3. Photos larger than 40 million pixels are refused.
4. The staging and production servers get **1 GB** of memory instead of 512 MB, and process one photo at a time, so a large photo cannot crash them. This can raise the running cost slightly.
5. "Uploads allowed to that storage only" is done with the storage's own cross-origin rule (only your site may upload). A full browser security policy stays in Phase 8.

## Review Focus

1. A HEIC or PDF renamed to `.jpg`: refused by content with a plain message (Task 4).
2. An upload started and never finished: no photo appears, and it stops counting towards the 5 after it expires (Task 6).
3. Two uploads finishing together when 4 photos exist: at most 5 (Task 6).
4. A small file with enormous pixel size: refused before it is decoded in full (Task 4).
5. Between upload and finish the session ends, the product is archived, or an editor's draft is published: refused and the file removed (Task 6).

## File structure

| Path | Responsibility |
|---|---|
| `apps/web/src/server/storage/{index,local,r2}.ts` | Where files live |
| `apps/web/src/server/photos/process.ts` | Check and rewrite one image |
| `apps/web/src/server/admin/photos.ts`, `publishing.ts` | Services |
| `apps/web/src/app/admin/photo-files/[...key]/route.ts` | Staff-only photo delivery and local uploads |
| `packages/domain/src/publishing.ts` | What publishing requires |
| `apps/web/src/components/admin/products/photos-*.tsx` | Photo step |
| `apps/web/src/components/admin/playground/products/` | Practice photos and publishing |

---

### Task 1: Only the Owner clears a price

**Files:** `server/admin/pieces.ts`, `stock.ts`; `lib/refusal-messages.ts`; `components/admin/products/sizes-form.tsx`, `sizes-step.tsx`, `price-step.tsx`; `components/admin/playground/products/stock-actions.ts`; `app/admin/help/page.tsx`; tests beside each.

**Rule:** a change that would clear or remove a **saved** price (piece weight, piece charges, size weight on a calculator product, removing a priced size) is allowed to the **Owner only**. Managers and Catalog Editors are refused with `price_protected`: "This has a saved price, so only the Owner can change it. Ask the Owner to make this change." Where there is no saved price, current role rules stay. A Manager still sends new prices for approval.

- [ ] Failing tests: for Manager, each of the four changes refused in the service and shown read-only on screen and in practice; Owner allowed; unpriced items unchanged for all roles; a Manager's charge change on a priced piece refused. Check every other path that clears a price (`rg "priceVersion"`) and list it in the report.
- [ ] Run, fail. Implement (one shared predicate in `@argiva/domain`: `mayClearPrice(role): boolean`). Run, pass, including `pnpm test:integration`.

### Task 2: Practice data is cleared at sign-out

**Files:** create `components/admin/playground/clear-practice.ts` (`clearPractice(storage: PracticeStorage): void`); modify `sign-out-button.tsx`, `app/admin/sign-in/page.tsx` (a small client component that clears on load); tests.

- [ ] Failing tests: removes `argiva.practice.v1` and `argiva.practice.products.v1` on the sign-out click and when the sign-in page loads (covers expired sessions and another person on the same device); the "tried" flags stay; storage that throws does not block signing out.
- [ ] Implement, pass. Update the practice screen's wording and Try in playground message (data is cleared at sign-out).

### Task 3: Storage

**Files:** create `server/storage/{index,local,r2}.ts` and tests; modify `packages/config` only if a value is missing (`R2_*` and `STORAGE_DRIVER` exist).

**Produces:**

```ts
interface PhotoStorage {
  createUpload(key: string, contentType: string, bytes: number): Promise<{ url: string; headers: Record<string, string> }>; // PUT, valid 10 minutes
  size(key: string): Promise<number | null>;
  read(key: string): Promise<Buffer>;
  write(key: string, body: Buffer, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
}
function photoStorage(): PhotoStorage | null; // null: uploading is off (local driver outside APP_ENV=local)
```

Keys are generated by the server only: `pending/<uuid>` and `photos/<productId>/<uuid>/<width>.webp`. R2 uses presigned `PUT` to `https://<account>.r2.cloudflarestorage.com` (R2 does not support form `POST`). The local driver's upload link is signed with an HMAC of `AUTH_SECRET`, single key, same expiry.

- [ ] Failing tests: keys with `..`, `/` at the start or other characters are rejected; expired or altered local links refused; R2 link contains the key, method and expiry (no network in tests); `photoStorage()` is null for local driver in staging.
- [ ] Implement, pass.

### Task 4: Image checking and rewriting

**Files:** `server/photos/process.ts`, test with small fixture images; `apps/web/package.json`; check the Docker image still builds and runs `sharp` on Alpine.

**Produces:** `processPhoto(input: Buffer): Promise<{ ok: true; variants: { width: number; body: Buffer }[]; width: number; height: number } | { ok: false; reason: 'too_large' | 'wrong_type' | 'too_many_pixels' | 'unreadable' }>`

Rules: 10 MB limit; JPEG/PNG/WebP by content; 40,000,000 pixel limit; turn by the orientation tag, then drop all metadata; WebP at widths 400, 1200, 2000, never enlarged; one image processed at a time per server.

- [ ] Failing tests: a JPEG with GPS data produces outputs with no EXIF; a rotated phone image comes out upright; renamed HEIC/PDF/text → `wrong_type`; truncated file → `unreadable`; pixel bomb → `too_many_pixels`; 300 px wide input yields no enlarged variant; two calls run one after the other.
- [ ] Implement, pass.

### Task 5: Database

**Files:** `packages/db/src/schema.ts`, migration `0005_*`, README, tests.

Tables: `catalogPhotos` (`id`, `productId`, `pieceId` null, `position`, `keyPrefix` unique, `width`, `height`, `alt`, `createdBy`, `createdAt`; piece must belong to the product); `catalogPhotoUploads` (`id`, `productId`, `pieceId` null, `key` unique, `contentType`, `bytes`, `createdBy`, `expiresAt`). Add `publishedAt`, `publishedBy` to `catalogProducts` (nullable).

- [ ] Failing tests: constraints; migration only adds. Implement; apply on empty and on top of 0000–0004.

### Task 6: Photo services and delivery

**Files:** `server/admin/photos.ts`, `app/admin/photo-files/[...key]/route.ts`, integration tests.

**Produces:**

```ts
requestUpload(viewer, { productId, pieceId?, contentType, bytes, replacesPhotoId? }): PricingResult<{ uploadId: string; url: string; headers: Record<string, string> }>  // a replacement keeps the position and does not count towards the 5
finishUpload(viewer, { uploadId }): PricingResult<{ photoId: string }>
reorderPhotos(viewer, { productId, pieceId?, expectedVersion, photoIds })
removePhoto(viewer, { photoId, expectedVersion }); setPhotoAlt(viewer, { photoId, expectedVersion, alt })  // alt 1..200, filled from the product name
```

Who: `products.edit` plus `mayEditDetails` (editors on drafts only). `finishUpload` re-checks everything, checks the stored size, processes, writes variants, deletes the pending file, then records. Unexpired pending uploads count towards the 5. At most 30 upload requests per person per 10 minutes. The delivery route requires `products.view`, serves only keys that belong to a recorded photo, with `Cache-Control: private`.

- [ ] Failing tests: Review Focus 2, 3 and 5; role table; oversize actual file; unfinished upload of another person refused; removing a photo deletes its files (a storage failure is logged, not fatal); signed-out request for a photo gets nothing.
- [ ] Implement, pass.

### Task 7: Publishing

**Files:** `packages/domain/src/publishing.ts`, `server/admin/publishing.ts`; modify `products.ts`, `product-draft.ts`; tests.

**Produces:** `missingForPublishing(view): ('name'|'code'|'category'|'photo'|'silver'|'description'|'care'|'priced_stock')[]`; `publishProduct(viewer, { id, expectedVersion })`, `unpublishProduct(...)` (`products.manage`).

`priced_stock` is met by: by count, at least one size with a saved price (quantity may be 0); by piece, at least one available piece. A published product cannot be changed so that name, code, category, photo, silver, description or care would be missing (decision 2).

- [ ] Failing tests: each item missing is named; publish and unpublish by role; editor cannot edit a published product's photos or details but can still restock; archive then restore gives a draft; the shop's pages are unchanged by publishing.
- [ ] Implement, pass. Audit `product.published`, `product.unpublished`.

### Task 8: Screens

**Files:** `app/admin/products/[id]/photos/`, `components/admin/products/photos-*.tsx`, check step, product list and home; tests.

The steps become: Details, Photos, Sizes and pieces, Price, Check and publish. The picker accepts `image/jpeg,image/png,image/webp` and offers the phone camera. Show progress, per-file errors, main photo, move up/down, replace (a new upload takes the old photo's place only once it succeeds), remove with confirmation, editable description. When uploading is off, say why. Check step lists what is missing and has Publish/Unpublish, stating that shoppers see nothing until stage 4.

- [ ] Failing tests (including axe): a failed upload leaves other photos and typed text alone; editor sees published photos read-only.
- [ ] Implement, pass.

### Task 9: Practice and guide

**Files:** practice products store and screens; `components/admin/guide/steps.ts`; Help.

Practice photos are shown from the device and never uploaded; they are not kept after leaving the page, and the screen says so. Add, reorder, remove; the publish checklist from the same domain function; publish and unpublish per **Try as** role.

- [ ] Failing tests: each action reachable; no network request; guide and Help gain photo and publishing steps per role.
- [ ] Implement, pass.

### Task 10: Deployment and setup

**Files:** `.github/workflows/deploy.yml`, `scripts/workflows.test.mjs`, `docs/setup.md`, `.env.example`.

New GitHub variables: `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_SECRET_NAME`, `R2_SECRET_KEY_SECRET_NAME`. All four set: deploy with `STORAGE_DRIVER=r2` and the two secrets from Secret Manager. None set: deploy as now, with uploading off. Some set: the first step fails. Memory `1Gi`.

Setup steps for the owner, each with the trade-off: create the Cloudflare account and a **private** R2 bucket in the Asia-Pacific location; an access key limited to that bucket; cross-origin rule allowing `PUT` with `content-type` from the exact site address only; a rule deleting `pending/` files after 1 day; the two secrets and the runtime account's access; the variables. State the free allowance as checked on the day and that Cloudflare may ask for a payment method (confirm on their screens).

- [ ] Failing workflow tests: all, none and partial settings; no secret value in the workflow. Implement, pass.

### Task 11: Browser tests

- [ ] With the local storage driver, phone and computer: add, reorder, remove photos; publish a product of each tracking kind; Manager blocked from clearing a price; practice data gone after sign-out; direct requests for forbidden actions refused; axe on new screens. `pnpm build && pnpm test:integration && pnpm e2e` pass twice.

### Task 12: Documentation, verification, review

- [ ] Docs: README, setup, runbook (photos, publishing, storage failures, orphaned files, rollback), package READMEs, new `docs/adr/0019-photo-storage-and-publishing.md`, decisions, docs index, roadmap.
- [ ] Clean copy: install, build, lint, typecheck, test, integration, browser, Docker image migrate/seed/smoke (including that `sharp` loads in the image). Whole-change review, one fix wave, `sdd/stage-2b-handover.md`. Code map after the owner commits.
- [ ] Not provable by the agent: a real R2 upload. The owner confirms it on staging.
