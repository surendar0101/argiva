# Round 8: speed and structure of the new admin

Date: 2026-12-23. Status: approved by the owner 2026-12-23 (E1: B; E2: order as in the table). No code changed.
Built on the Round 0 audit ([speed](../audit/c-speed.md), [loopholes](../audit/a-loopholes.md)) and the server notes in the Round 3 to 6 specs.

## In short

- **Why the admin is slow today:** every page makes 6 to 40 trips to the database, one after another, and shows nothing until the last one is back. Home is the worst (about 28 trips, plus 3 for each waiting request).
- **Proposal:** keep one app, split the admin into modules, and replace the old screens part by part (approach B).
- **Targets:** something visible within 0.1 s of a tap, a screen usable within 1 s, at most 10 database trips per page.
- **Cost:** nothing here needs a paid service.

The trip counts are estimates; they come from reading the code. Real times have not been measured yet; that is the first job of Part 1.

## Three ways to do it

| | A. Patch the old admin | B. Modules in the same app (recommended) | C. A separate admin app |
|---|---|---|---|
| What happens | Add loading screens and faster queries, then restyle each old screen | New frame, look and read layer first; each new screen then replaces its old one | A second app, with its own address and deployment |
| Good | Quickest first gain | Rules for prices, permissions and history are reused; old screens keep working until replaced; later features plug in | Admin and shop fully apart |
| Bad | The old structure stays, so analytics and orders are hard to add; screens are touched twice | More work before the first new screen shows | Sign-in, preview and photos must work across two apps; two deployments to run and keep free; the longest |
| Speed gain | Good | Best for the effort | No better than B |

**Why B:** the slowness comes from how pages read data, not from sharing an app with the shop. Preview as customer also needs the real shop page, which is simplest in the same app.

## How B is organised

1. **Frame.** The menu and top bar move into the shared admin layout, so they stay in place while a page loads. Each page has its own loading screen. The sign-in and role check still runs on the server for **every page and every action**: a shared layout is not re-run on each move, so it must never be the only check.
2. **Own look.** Hallmark light and dark live in admin-only design tokens. Shop looks never affect the admin.
3. **Modules.** Today, Products, Prices, Approvals, Set-up (categories, silver types, lists), People, Settings, History, Help. Each module has the same parts:
   - an entry in the menu list, with the roles that may open it;
   - its reads and its actions on the server;
   - its screens;
   - its Today tile, if it has one;
   - its history words;
   - its practice version;
   - its Help topic.

   A new feature such as Orders or Analytics is added as a module. The frame does not change. A lint rule stops modules from reaching into each other's screens.
4. **Two kinds of server work.**
   - *Reads* are light: one sign-in check per request, no locks, independent reads run together, lists come 50 at a time.
   - *Writes* stay strict: transaction, role re-check, version check, one-time token, history entry.
5. **Money rules stay where they are:** `packages/domain` and `packages/pricing`. Screens, preview and the shop tile all call the same functions.
6. **Room for scanning (RFID or QR) later:** one `findPiece(code or tag)` on the server, used by search and Quick add.

## Speed work

| Work | Effect | Part |
|---|---|---|
| Measure staging first: trip time, cold start, Home and Products on a slow phone | Shows whether the targets fit | 1 |
| Frame stays, loading screen per page | Reaction to a tap is immediate | 1 |
| One sign-in check per request instead of up to three queries each time | Fewer trips everywhere | 1 |
| Light reads, run together | Product pages from about 20 to 36 trips down to about 6 to 10 | 1 and 2 |
| Products in pages of 50, search done by the database | Stays fast as the catalogue grows | 2 |
| Today shows counts only | About 40 trips down to about 5 to 8 | 4 |
| Requests loaded together, not one by one | Removes 3 trips per request | 4 |
| Saves refresh only what changed | Quicker saves | each part |
| Start-up boost on Cloud Run, only if it stays inside the free allowance | Shorter wait after a quiet period | 1 |

The first visit after a quiet period will still be slower, because the free tiers put the server and the database to sleep.

## Build order

Each part ends with tests, a practice version, documents, an update on staging and something for the owner to try.

| Part | What the owner gets | Also included |
|---|---|---|
| 1. Foundation | New frame, menu, light and dark look, loading screens; the old screens keep working inside it | Measurements; light reads; one sign-in check per request; **Editors stop receiving waiting prices (a leak in today's code)** |
| 2. Products | Products list, Quick add, one product page with autosave, preview as customer | Per-field conflicts, unsaved-work guard, paging and search |
| 3. Prices | Rate change, Change many, Offers, "why?", shop tile | Manager rate change as one request; batches of 200; the tile uses the shop's own price rules (review items C1, C2, C4) |
| 4. Today and the rest | Today, Approvals, Set-up, People, Settings with Shop look, History, Help | Counts, versions on lists, protected history |
| 5. Sign-in | The approved 8-hour rules and the Round 7 screens | The sign-in findings of the loophole audit (list in the design document); Opus review |

- Part 1 needs no more mocks, so it can start as soon as the plan is approved. The Round 7 sign-in mock is made during Part 1.
- **Sign-in must be finished before the shop opens.** The one high finding (a session never ends while it is in use) stays open until Part 5. If the owner prefers, Part 5 can move to straight after Part 1.
- The old screen is removed in the part that replaces it, so there are never two ways to do one thing.

## For the owner to decide

- **E1. Approach.** Recommended: B, modules in the same app.
- **E2. Order.** Recommended: as in the table, Products before Sign-in, because the shop is closed and Products is the most used screen. Sign-in then becomes a fixed condition for opening the shop. The other choice, sign-in straight after Part 1, closes the high finding sooner and delays Products by one part.

## After the decision

1. One design document that joins Rounds 1 to 8, with a reviewer check.
2. The detailed plan for Part 1, in small tasks. Later parts get their plan when their turn comes.
3. The owner approves the plan, and the build starts.
