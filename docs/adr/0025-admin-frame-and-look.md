# 0025. The admin's frame and look, light page reads, and start-up CPU boost

- Status: Accepted
- Date: 2026-12-24
- Deciders: Owner (approved the [admin redesign design](../superpowers/specs/2026-12-23-admin-redesign-design.md) and its Part 1) (+ agent)

## Context

Staff use the admin mostly on phones. Each screen drew its own menu, a tap showed nothing until the server answered, and page reads repeated the session check and held locks. The admin also borrowed the shop's theme, so a change to the shop's look could change it. After a quiet period Cloud Run has to start an instance first. The whole system must still cost nothing.

## Options considered

- **Permission check.** Once in the shared layout; or in every page and action. A layout is not run again on each move between pages, so it cannot guard.
- **Loading screens.** One file for the whole admin; or one for each signed-in screen.
- **Look.** Another theme beside the shop's; or tokens that exist only inside the admin.
- **Reads.** Transactions with locks, as for writes; or plain reads side by side.
- **Cold start.** An always-on instance (idle time is billed); startup CPU boost; or nothing.

## Decision

- **One frame.** Signed-in screens sit in the route group `app/admin/(signed-in)`, whose layout draws the menu: down the side on a computer, along the bottom on a phone. The sign-in steps stay outside it. The menu is one list, `components/admin/frame/modules.ts`.
- **The check stays in each page.** Every page starts with `openAdminPage(action)` and every action with `openAdminAction(action)`. The layout only asks who is signed in, so that it can draw the menu.
- **No `loading.tsx` at or above `app/admin`.** It would send a skeleton before the layout knew who was asking: someone signed out would see the frame flash instead of getting a real redirect. Loading files sit beside the signed-in screens. Today has its own folder, `(today)`, so that its skeleton does not also cover unknown addresses.
- **The admin's own look.** `admin.css` is built apart from `argiva.css` and applies only inside the admin's wrapper, light and dark ([design-tokens](../../packages/design-tokens/README.md#admin-look)). The mode follows the device until the person picks Light, Dark or System, and is kept on the device, not the account, because shop phones are shared. Two fonts are bundled with the site: Schibsted Grotesk, and Martian Mono for product codes.
- **Light reads.** One page render reads the session once. Page reads go through `readFor` (`server/admin/read.ts`): no transaction, no locks, and the person's role is checked in the database alongside the data, which is dropped if they are refused. Writes are unchanged.
- **A tap shows at once.** Next fetches a screen's skeleton ahead of time, and that copy goes stale after 5 minutes. Menu and step links therefore show a small mark, and the frame a bar and a spoken "Loading", from the tap until the skeleton or screen arrives. The 5 minutes are not raised, because the setting also governs the shop's caching.
- **Unused sign-in addresses are closed.** The library's addresses for listing and ending sessions, listing linked accounts and following a password reset link are switched off: a person who had only a password could use some of them, and the admin uses none. `/get-session` stays open; it returns only the caller's own details.
- **Startup CPU boost is on** (`--cpu-boost` in `deploy.yml`), for the reason below.

## Cost of the start-up boost

Read on 2026-12-24: [pricing](https://cloud.google.com/run/pricing), [CPU boost](https://docs.cloud.google.com/run/docs/configuring/services/cpu).

- Free each month, shared by every project on the billing account: 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests. Mumbai (`asia-south1`) is a Tier 1 region, so the whole allowance applies.
- We are billed only while an instance starts, serves a request or shuts down (request-based billing). The service runs 1 CPU and 1 GiB.
- With the boost, a 1 CPU service gets 2 while it starts and for 10 seconds after: **1 extra vCPU**. Memory is unchanged.

Assumptions, none measured yet: 100 instance starts a day for staging and production together, 10 seconds to start, and 1,000 requests a day of 1 second each, none overlapping.

| Each month | vCPU-seconds |
| --- | --- |
| Extra CPU from the boost: 100 × 30 × (10 + 10) s × 1 vCPU | 60,000 |
| Starting up, as before: 100 × 30 × 10 s | 30,000 |
| Requests: 1,000 × 30 × 1 s | 30,000 |
| **Total** | **120,000 of 180,000 (two thirds)** |

Memory comes to about 60,000 of 360,000 GiB-seconds. This counts the boost as not shortening the start at all, so it leans high. It fits.

**What would change the answer:** about 200 starts a day with the same requests would use the whole CPU allowance; so would much more traffic, or another project on the same billing account using it. Past the allowance CPU costs $0.000024 a vCPU-second, and the [budget alert](../setup.md#34-set-a-500-monthly-budget-alert) only sends email. If Cloud Run's billing report shows CPU being charged, remove `--cpu-boost` and add `--no-cpu-boost` (leaving the flag out keeps the old setting on a service that already has it).

## Consequences

- A new screen needs its own check, loading file and menu entry ([how](../../apps/web/README.md#adding-an-admin-screen)).
- While the frame stays on screen, the menu can show an entry the person has just lost. The page and the action still refuse.
- With scripts off, the menu works but a screen with a loading file stays on its skeleton. Staff need scripts to save anything already.
- Screens built before Part 1 take the new look through the `--argiva-*` variables, without being rewritten. The shop is unchanged.
- How much faster the admin is has to be measured ([runbook section 19](../runbook.md#19-admin-page-speed)).
