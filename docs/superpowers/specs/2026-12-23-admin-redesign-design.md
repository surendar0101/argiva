# Admin redesign: design

Date: 2026-12-23. Status: for the owner's approval.
It joins the decisions of Rounds 0 to 6 and 8. Where it is silent, the round's own spec applies.

| Topic | Source |
|---|---|
| Navigation, Today | [design brief](../../../sdd/redesign/admin/mocks/round-1-2/design-brief.md) sections 1 and 2 |
| Look, light and dark | [look spec](../../../sdd/redesign/admin/mocks/round-1-2/look-spec.md) |
| Quick add and product page | [Round 3](../../../sdd/redesign/admin/mocks/round-3/spec.md), Option 1 |
| Products list, Prices | [Round 4](../../../sdd/redesign/admin/mocks/round-4/spec.md) |
| Other screens | [Round 5](../../../sdd/redesign/admin/mocks/round-5/spec.md) |
| Preview as customer | [Round 6](../../../sdd/redesign/admin/mocks/round-6/spec.md) |
| Speed and structure | [Round 8](../../../sdd/redesign/admin/round-8/structure.md) |
| Findings to close | [loopholes](../../../sdd/redesign/admin/audit/a-loopholes.md), [speed](../../../sdd/redesign/admin/audit/c-speed.md) |

The clickable mock is the reference for behaviour. If the mock and a spec differ, the spec's owner decisions win.

## 1. Goal

Staff add, price and publish jewellery quickly on a phone or a computer, with little to read, and nobody sees or changes more than their role allows.

Targets: a visible reaction within 0.1 s of a tap; a screen usable within 1 s; at most 10 database trips one after another per page. The first visit after a quiet period is slower, because the free tiers sleep.

## 2. Structure

1. **One app.** Shop and admin stay in `apps/web`. New screens replace old ones part by part; the old screen goes in the same part.
2. **Frame.** Menu and top bar belong to a shared layout for signed-in screens. The sign-in steps stay outside it.
3. **The check never moves into the frame.** Every page still starts with `openAdminPage(action)` and every action with `openAdminAction(action)`. A layout is not run again on each move between pages.
4. **Modules.** Today, Products, Prices, Approvals, Set-up, People, Settings, History, Help. One list names each module's label, icon, address, permission and menu group. From Part 2, each module's screens have their own folder, and a lint rule stops one module importing another's screens.
5. **Reads and writes.** Reads take no locks and run together; the person's role is still checked in the database. Writes keep the transaction, role check, version check, one-time token where the specs ask for one, and the history entry.
6. **Money rules** stay in `packages/domain` and `packages/pricing`. Screens, preview and the shop tile call `offerPrice()` and `shopPrice()`; none has its own copy.
7. **Practice.** The new screens receive their data and actions from the page. Practice gives the same screens the practice store's data and actions, so no screen is built twice. The current Playground stays until the parts replace it, and every new action gets its practice version in the same release.
8. **Later features** (Orders, Analytics, scanning) join as modules. `findPiece(code or tag)` is one server function, added in Part 2.

## 3. Look

- Hallmark, light and dark. Tokens belong to the admin only and never depend on the shop's look.
- The mode follows the device until the person picks Light, Dark or System on the "You" sheet. It is kept per device.
- Fonts: Schibsted Grotesk, and Martian Mono for product codes only; both hosted by us, with the ₹ sign.
- WCAG 2.2 AA in both modes; touch targets at least 44 px; no movement under reduced motion.

## 4. Parts

| Part | Delivers | Closes |
|---|---|---|
| 1. Foundation | Frame, menu, both modes, loading screens, light reads, timings | Editors receiving waiting prices and offers; repeated session checks |
| 2. Products | List, Quick add, product page with autosave, preview, `findPiece` | Lost typing when a session ends (A9), copy double tap (A14), unpublished photos cached for up to an hour (A16), unpaged list |
| 3. Prices | Rate change, Change many, Offers, "why?", shop tile | Review items C1, C2 and C4 |
| 4. Today and the rest | Today, Approvals, Set-up, People, Settings with Shop look, History, Help | Requests of switched-off staff (A13), GST warning (A12), history gaps and protection (A10, A11), low-stock clash (A15), staff names (A18), requests read one by one |
| 5. Sign-in | The approved 8-hour rules and the Round 7 screens | A1 to A8, A19, A21, A22 |

- A17 (clean-up rule for abandoned uploads in R2) is an owner setting; it stays on the opening checklist.
- A20 (one global lock) shrinks as reads stop taking locks; it is measured again in Part 4.
- **Part 5 must be finished before the shop opens.** Its rules are approved: a trusted browser for 8 hours, sign-in ends at 8 hours even while in use, sign-out after 60 idle minutes, "forget this browser", and trust cleared on a password or role change. The Round 7 mock is made during Part 1.

## 5. Every part ends with

Tests at every level, both modes on phone and computer, the practice version, documents, the code map, a clean Linux run like CI, one Opus review (sign-in and price code always by Opus), and steps for the owner to commit and try it on staging.

## 6. Not included

Orders, payments, analytics and scanning themselves; moving data from staging to production; email invites; any paid service.
