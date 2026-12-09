# 0019. Photo storage and publishing

- Status: Accepted
- Date: 2026-12-09
- Deciders: Owner (+ agent)

## Context

Part 2b of [stage 2](../superpowers/specs/2026-12-08-stage2-products-stock-design.md) adds up to 5 photos per product (and per piece), and publishing. Photos come from phones, so they are large and may carry the place where they were taken. Shoppers do not see any of this until stage 4. [ADR 0018](0018-product-and-stock-model.md) covers the products themselves.

## Options considered

How a photo reaches storage:

- Send the file through the web server. Simple, but a large upload ties the server up, and Cloud Run limits request size and time.
- The browser uploads straight to storage with a short-lived, one-file signed address (a presigned `PUT`). Chosen. The server never carries the upload, but must check the result afterwards.

Where files are kept:

- On the web server's disk. Lost at every restart on Cloud Run; refused.
- Cloudflare R2 online, a local folder on a developer's computer. Chosen. R2 has a free allowance and no charge for data sent out ([setup guide, section 9](../setup.md#9-photo-storage-cloudflare-r2-optional)).

How photos are shown to staff:

- A public bucket or a redirect to a signed address. Faster, but anyone with a link sees a photo that may not be published, and a link outlives a sign-out. Refused for now.
- The server reads the photo and sends it, to signed-in staff only. Chosen. It is a little slower, and shoppers' photo delivery is designed in stage 4.

Who may publish:

- Everyone who edits. Refused: a Catalog Editor never changes a live product's details.
- Owner and Manager. Chosen, matching the stage 2 design.

## Decision

### Storage interface and drivers

- One interface, `PhotoStorage` (`apps/web/src/server/storage/`): make an upload address, `size`, bounded `read`, `write`, `remove`. Keys are only `pending/<uuid>` (an upload not yet attached) or `photos/<productId>/<uuid>/<width>.webp`; anything else is refused.
- **R2** is used when `STORAGE_DRIVER=r2` (the deploy sets it when all four R2 variables are present). The **local folder** is used only when `APP_ENV=local`. Online without R2 there is no storage: `photoStorage()` gives nothing, uploading is off and the photo step says why. Files are never kept on the web server.
- The R2 driver signs with `aws4fetch`, including the content type and length in the signature. Calls from the server have a 30 second timeout and 2 retries. Errors carry only the operation and a code, never a link, secret or path.
- Locally, the same signed address points at `/admin/photo-files/<key>`, which accepts `PUT` only, checks the type and exact length, and writes to a temporary file that is then renamed. The folder refuses symbolic links.

### Uploading and the size check

- Before anything starts: JPEG, PNG or WebP, 1 byte to 10 MB, signed-in with `products.edit`, the product's own rules (an editor only on a draft; archived refused), at most 5 photos for the product or piece, and at most 30 requests per person in 10 minutes.
- `requestUpload` records an **upload row** (15 minutes; the address works for 10) and returns the address. Each request first removes expired uploads, 20 at a time.
- R2 enforcing the signed length was **not verified**, so the server does not trust it. `finishUpload` asks for the stored `size()` before reading anything, compares it with the declared size, and reads with a **bound**: no more than the declared bytes are ever held (the local driver reads in 64 KB pieces; the R2 driver sends a `Range`, refuses a stated length over the limit and cancels once the total passes it, and does not rely on the range). A mismatch gives the upload up.
- Photos waiting to be processed are limited to 3 at once; beyond that the answer is "busy", besides the rate limit.
- Both the request and the finish check that the **session still exists** and has completed its steps (not just that a role was read earlier): a person who signed out or was deactivated meanwhile gets nothing recorded.

### Image processing

- `processPhoto` (sharp 0.35.5): the type is judged from the first bytes and by sharp, so a renamed file is refused; animated WebP and PNG are refused; the picture is limited to 40 million pixels, checked from the header before decoding; a cut-off file is refused.
- The output is **WebP quality 90**, turned upright, converted to sRGB, with **all metadata stripped** (EXIF, GPS, XMP, IPTC and colour profile). Transparency is kept. Widths are 400, 1200 and 2000, never wider than the picture itself. Only these sizes are kept; **the original is deleted** after processing.
- One picture is processed at a time per server process, and each size has a 30 second timeout. At the pixel limit one process peaked at about 370 MB, which is why the deployed memory is 1 GiB instead of 512 MiB.
- `sharp.concurrency(1)` and `sharp.cache(false)` are **process-wide**, so they also apply to Next.js's own image optimiser in the same process. That is intended (it keeps memory down) but means any later use of that optimiser is also single-threaded and uncached.

### Pending uploads and cancel

- A started upload is a row plus a `pending/` file. On success the file is processed, the sizes are written, the photo is recorded in one transaction and the pending file is then removed. Removing it **after** recording is deliberate, so a failed recording can be retried; if removal fails the file is orphaned and logged.
- If the browser's `PUT` fails, it calls `cancelUpload`, which removes the row and file. A `PUT` that times out in the browser but arrives later leaves an orphan, covered by R2's 1-day rule on `pending/`.
- Replacing a photo keeps its place in the order, gets new file names (so a cached copy is never reused), and does not count as a sixth photo. Removing a photo removes the uploads waiting to replace it (the database cascades the rows; the code removes their files first).

### Staff-only delivery

- `/admin/photo-files/<key>` answers `GET` only to a signed-in person who may view products, after the same check as the admin pages (authenticator step included). The key must be a stored size of a recorded photo. The server reads the file and sends it itself, `nosniff`, `cache-control: private, max-age=3600`. A bucket that cannot be read, a wrong bucket name and a missing file all look the same: **404**.
- The proxy does not redirect this route to the sign-in page (a picture request must not be answered with HTML).
- The browser may keep a photo for up to **1 hour after sign-out**, because a stored photo never changes (new uploads get new names). `private` keeps it out of shared caches.

### Publishing

- `publishProduct` and `unpublishProduct`: Owner and Manager only, the role re-read from the database, under the pricing lock. Refused: archived, stale version, already in that state, a deactivated shop or silver category, or something missing. Publishing records `published_at` and `published_by` **together**, and unpublishing, archiving and restoring clear them together. Everything is audited.
- What is needed is one function in `@argiva/domain`, `missingForPublishing`: name, code, shop category, at least one **own** photo (a piece's does not count), silver, description, care instructions, and priced stock (by count: a size with a saved price, a quantity of 0 is fine; by piece: an available piece). The check screen, the server and the practice area all use it. A published product that sells out stays published.
- **A published product cannot lose** what publishing needs: a save that would take away the description, care instructions, silver or category, and removing the last own photo, are refused, naming the item and saying "Unpublish it first". Replacing the photo works. A price or stock may be lost: the product stays published.
- The shop reads the old tables, so publishing changes nothing shoppers see until stage 4; a test compares the shop's reads before and after.

### Roles, and who clears a price

- **Catalog Editor:** creates and edits drafts, adds and arranges photos on drafts; cannot change the details or photos of a published product, cannot publish or unpublish, and never changes or removes a saved price. They still restock a live product.
- **Manager:** everything above, plus publishing and unpublishing, and can edit a published product's details and photos.
- **Owner:** all of it.
- Only the **Owner** may make a change that clears or removes a saved price, decided by `mayClearPrice(role)` in `@argiva/domain` (owner decision, 8 December 2026). A Manager may still reweigh a priced **piece-rate** piece, because that price is not cleared (ledger ruling): the rule is about clearing a price.

### Lock order

Every change that locks more than one thing does it in this order, so two changes cannot wait for each other:

1. the acting person's `users` row (`for share`);
2. the person's **session row** (`for share`), for the actions that check that the session is still live (starting and finishing an upload);
3. the one **pricing lock** (transaction-level advisory lock for all pricing, list, product and photo changes).

Staff changes never take the pricing lock, and nothing holding the pricing lock waits for a `users` or session row it has not locked already.

### Practice photos

Practice photos are shown from **the device only**: an object URL on the page, never uploaded and never stored. Only each photo's place and description are kept, so after the page is left a practice photo reads "not kept". Practice data is cleared at sign-out. Practice publishing uses the same `missingForPublishing` and `lostForPublishing` as the real screens.

## Consequences and accepted trade-offs

- **A real R2 upload has not been tried.** The code is tested against a stand-in and the local folder. R2 enforcing the signed length, the CORS rule and the bucket and key settings are confirmed only when the owner uploads a photo on staging after creating the account.
- A photo is read through the server, so each view costs a server call and memory; fine for a few staff, to be redesigned for shoppers in stage 4.
- Uploads wait on a 15 minute row, and a failed `PUT` keeps its row until it is cancelled or expires.
- A wrong or missing R2 setting looks like a missing photo (404), not an error, so the runbook says what to check.
- Rolling back to the stage 2a app leaves the photo tables and the empty published columns in place; the earlier app ignores them. It reads the changed rate-limit rows differently (see the runbook).
- Deferred small items: the pending-file removal after a long R2 hang is slow; `finishUpload` and `cancelUpload` have no rate limit of their own; no separate signing key for upload addresses (they use the sign-in secret with a version prefix); publish columns are not tied to the state by a database check; the unpublish audit row records only the version.

**Content-Security-Policy `connect-src`.** Scripts on the admin may connect to this site and, with `STORAGE_DRIVER=r2`, to `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` only, so a script that should not be there cannot send data elsewhere. The storage address depends on the running site's settings, so the proxy sets the admin's policy on each response; the rest of the site has `connect-src 'self'` from `next.config`. In development the hot-reload sockets are also allowed. R2 settings are checked at start-up (`R2_ACCOUNT_ID` 32 hex characters, `R2_BUCKET` 3 to 63 lowercase letters, digits and hyphens) and in the deploy.
