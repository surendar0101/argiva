# 0026. Product screens: fields that save by themselves, one desk for real and practice, and the preview frame

- Status: Accepted
- Date: 2026-12-25
- Deciders: Owner (approved the [admin redesign design](../superpowers/specs/2026-12-23-admin-redesign-design.md) section 4 and the price rules below) (+ agent)

## Context

Staff enter products on phones, often on a weak connection and sometimes on a shared phone. The old screens were five numbered steps with their own Save buttons: typing was lost with the page, and a product could not be seen before it was public. Two people can edit the same product. Practice must rehearse the same screens without a second copy of each. The [plan](../superpowers/plans/2026-12-24-admin-2-products.md) has the task list.

## Options considered

- **Saving.** A Save button for the page; autosave of the whole product; autosave one field at a time.
- **Clashes.** Refuse on any change to the product; a version number for each field; compare the stored value with the value the person started from.
- **How a field is sent.** A server action (Next runs them one after another, so one that hangs holds up every other, even signing out); or a plain request to our own route.
- **Publishing prices.** Publish whatever is stored; or only what the person has seen.
- **Preview.** Draw a copy of the shop page inside the admin; let the public shop show drafts to staff; or the shop's own page in a frame, read by its own query.
- **Practice.** A second set of screens; or one set of screens behind one interface.

## Decision

**Fields save by themselves.** `modules/products/saves` sends one field at a time to `POST /api/admin/products/field` (same origin, JSON only, 64 KiB at most; it answers and never redirects).

- One save is on its way per product. Typed text waits for a pause.
- **Clashes are per field.** The request carries the value the person started from. If the stored value differs, nothing is written and the person chooses. A value changed and changed back is no clash.
- **Versions.** The request also carries the product version the screen shows. The answer says what others changed since, read from History, and gives the version to use for Publish and the other actions.
- **Lost answers.** Each save has a one-time token (`admin_once`, kept 24 hours). The same token sent again returns the first answer and does nothing twice. A save with no answer is sent again, as it was, before anything newer. Quick add and Copy use the same tokens.
- **Kept changes.** What is not saved yet is kept on the device (IndexedDB), for the person who typed it, and removed on sign-out or when someone else signs in. The page says when the device cannot keep it.
- **What never saves by itself:** prices, offers, stock, sizes, pieces, charges, publishing, archiving and copying.

**Undo** is offered for Publish (an ordinary unpublish) and Archive (the server allows 60 seconds, the message shows 10, and a product goes live again only if it can still be published). Field edits have no Undo.

**Publish sends only prices the person has seen.** Publish carries a mark of each priced size and piece with its price version (`lib/price-mark.ts`): those on the screen and those the person saved. If it does not match what is stored, nothing is published and the person is told to check the price. Two related rules: a size's price skips a piece whose own price is waiting for the Owner, and a new weight is refused while a price for that size waits, for those who may not clear prices.

**The preview is the shop's page in a frame.** `/admin/preview/products/[id]` draws a band with its tools; inside it, an `iframe` of `/admin/preview/products/[id]/frame` draws the shop's own product parts from the preview's own read (`server/admin/preview.ts`), for any state, after the usual permission check. The shop's public reads still show published products only.

- Frame headers: every address keeps `frame-ancestors 'none'` and `X-Frame-Options: DENY`, except the two frame addresses (real and practice), which get `'self'` and `SAMEORIGIN` from `proxy.ts`.
- A frame address opened as a page of its own is redirected to the band page.
- Preview answers are `private, no-store` and `noindex, nofollow`. The frame is sandboxed to scripts and the same origin.

**One desk interface.** The list, Quick add, the product page and the preview are written against what they are given (`ProductDesk` in `modules/products/desk.ts`, and `QuickAddDesk`). The real pages fill it with server actions; Practice fills it from its store on the device and sends nothing. A new action needs both.

**Also.** The list is paged (50) and filtered in the database, with trigram indexes on name and code. Old step addresses (`/photos`, `/sizes`, `/check`) redirect to the section of the one page; `/products/new` is Quick add; `/price` stays, for offers and charges. Shop photos of published products are sent `private, max-age=3600`: no shared cache holds them, and a browser may keep one for up to an hour.

## Consequences

- Migrations `0010` and `0011` add columns, the `admin_once` table and indexes. The deploy applies them; nothing is removed.
- A field that cannot save stays on the device until it is sent or discarded, and only its product page sends it.
- History is the source of "who changed this". A change History does not explain names nobody.
- Every new product action needs its practice version.
- Shared caches cannot hold shop photos, so keeping copies of `/photos/` at Cloudflare before opening would need a new decision.
- Autosave does not redraw the admin, so the list is read again when the person returns to it.
