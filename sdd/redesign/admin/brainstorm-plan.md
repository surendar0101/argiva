# Admin redesign: brainstorm plan

Status: **approved by the owner 2026-12-14**, with one addition: cover every loophole in the admin (section 8). Later rounds still need owner agreement. No product code is written during the brainstorm.

## 1. What we are solving (owner's words, 2026-12-14)

- Pages load slowly.
- Adding a product takes too many steps.
- Too much reading: the dashboard is wordy.
- Phone layout is poor and needs too much scrolling.
- The look feels dated ("70s-80s"); wanted: modern, fast, interactive, works on every device.
- ~~Same styling family as the shop~~ **Superseded 2026-12-14 (owner):** the admin does not have to match the shop. It is admin-only, so it should be intuitive, KISS and responsive first, with its own distinctive look that does not read as generic AI-made software.
- Room for analytics and later additions; the core stays robust, pluggable, modular and maintainable.
- "Preview as customer" for draft products in production: yes.
- Sign-in comfort: approved as proposed (trusted browser 8 h, sign-in ends at 8 h, idle sign-out 60 min, "forget this browser" on sign-out, trust cleared on password or role change).
- Not wanted: moving data from staging to production.

## 2. How we work

1. Each round below ends with something for the owner to look at: a short report or clickable mocks.
2. The owner reviews, asks for changes, and we loop until the round is agreed. Deviations are caught here, while they are cheap.
3. Only when every round is agreed: one design document, a reviewer check, owner approval; then the build plan, owner review of the plan, then the build.
4. Mocks are clickable HTML pages, published as private artifacts (only the owner sees them until the owner shares them). Each shows a phone and a computer view and uses made-up sample data, clearly marked.

## 3. Proposed working principles (for the owner to accept, change or drop)

These are the agent's proposals, from widely used methods:

- **KISS**: one job per screen, one main button per screen.
- **Nielsen's 10 usability heuristics** as the review checklist (for example: show status, recognise rather than recall, minimal design, help users recover from errors).
- **Phone first**: designed for a phone held in one hand, then widened for a computer; main actions within thumb reach.
- **Explain on demand**: short labels; longer explanations behind a small info button or in Help.
- **Speed budget**: proposed targets, to be confirmed after the audit: a screen usable within 1 second on staging, a visible reaction within 0.1 second of a tap.
- **WCAG 2.2 AA** accessibility, as for the shop.
- **Design craft (owner, 2026-12-14):** use the design skills as a senior staff UX engineer: frontend-design, Impeccable (critique, polish, anti-slop checks), design critique and accessibility review, and the humanizer for on-screen wording. Test: if a screen could be any other admin template, redo it. Avoid the usual tells: purple gradients, identical card grids, emoji icons, generic hero stats, filler copy.
- **Own look, shared plumbing (agent proposal):** the admin gets its own design tokens and components, kept separate from the shop's theme so festival looks never touch it; working logic (permissions, data access, forms) is reused, not rebuilt.

## 4. The rounds

| Round | Topic | What the owner gets | What the owner decides |
|---|---|---|---|
| 0 | **Measured audit** of all 26 admin screens (read-only) | A short report: per screen, load time, database trips, words on screen, scroll length on a phone, problems found against the heuristics, empty and error states, gaps (for example double taps, two tabs) | Which findings matter most; whether the speed targets fit |
| 1 | **Layout and navigation**: what the menu holds, which screens merge or go, how Home works (proposal: a to-do board) | Mock: menu on phone and computer, Home | The screen list and Home's contents |
| 2 | **Look and feel**: two or three distinct visual directions made for an admin tool (free of the shop's style; one of a kind, not a template look); the building blocks (cards, tables, status labels, pop-up messages, bottom sheets, loading placeholders) | Side-by-side mocks of the directions | One direction |
| 3 | **Adding and editing a product**: fewer steps (options to compare, for example one page with sections and auto-save versus a shorter step-by-step) | Clickable mock of each option | One option |
| 4 | **Product list and bulk prices**: search, filters, paging, tables on a computer, cards on a phone | Mock | Layout and which filters |
| 5 | **The other screens**: categories and charges, size lists, approvals, stock, staff, settings, history, help, practice area, guide | Mocks, grouped | Each group |
| 6 | **Preview as customer**: where the button sits, what the preview shows, how it is marked as a preview | Mock | Behaviour |
| 7 | **Sign-in screens** with the approved 8-hour rules | Mock of the sign-in, code and sign-out screens | Wording and flow only (rules already approved) |
| 8 | **Speed and structure** (technical, in plain words): how pages load data, how the admin is split into modules so analytics and later features plug in | Two or three approaches with trade-offs and a recommendation | One approach |

Proposed order: 0, then 1 and 2 together, then 3 to 7, then 8. Round 8 may move earlier if the audit shows the speed fix shapes the screens.

## 5. Out of scope for this redesign

- Moving data between staging and production (dropped by the owner).
- Payments, orders, tracking and analytics themselves (only room for them is designed).
- The shop's look (Parts 1 to 3 are done).
- Shop Part 4 (bag, checkout, practice order): moved after the admin redesign, to be planned with payment and delivery (owner, 2026-12-14).
- New admin features beyond what exists today, unless a round shows a gap the owner wants closed.

## 6. Logging and resuming (owner, 2026-12-14)

Every step is logged so that work can resume after any outage without rework. The protocol:

1. **Before** a step starts: write the plan to `nextActions` in `sdd/state.json` and a line to the ledger [RESUME.md](RESUME.md) (status `started`).
2. **After** each step: flip the ledger line to `done` with the output file, update `currentStep`, append to `sdd/redesign.md`, validate `state.json`.
3. Every question for the owner is written to `awaitingOwner` **before** it is asked.
4. Mocks and reports are saved as files in `sdd/redesign/admin/` (never only in chat), so nothing lives only in a session.
5. [RESUME.md](RESUME.md) always says: where we are, what is done, what is next, what is blocked, and the first command to run on return.
6. Start of every session: read `sdd/state.json`, then `RESUME.md`, then continue from the first line not marked `done`.

## 7. Rules that still apply

- Every admin feature stays tryable in the practice area, in the same release.
- Free tiers only.
- Every check stays on the server; speed work must not weaken permissions.
- Sign-in changes get the Opus review.
- Docs and the code map are updated with the build.
- The architecture and every critical workflow are written down so someone new can follow the code (owner, 2026-12-14). The full guide (`docs/architecture/`) is written later, once the architecture is mature (owner, 2026-12-14); until then the ADRs, READMEs and runbook stay current.
- The agent never commits or pushes; the owner does.

## 8. Loopholes: cover them all (owner, 2026-12-14)

Round 0 and every later round carry a loophole checklist, so nothing is only fixed on the surface. Findings go in the audit with a severity; the owner decides what is fixed.

- **Access:** every screen and every action checked on the server for the right role; direct links, guessed ids, back button after sign-out, two roles at once, Editor reaching Owner-only things, stale permissions after a role change.
- **Sign-in:** trusted browser, 8 h limit, idle sign-out, lost authenticator, backup codes, password reset, invite reuse, brute force, session left open on a shared phone.
- **Money and data integrity:** price changes without approval, a Manager clearing a price, double submit, two people editing the same product (lost update), publish with missing fields, deleting something still in use, rounding, GST switched on later.
- **Stale and half-done states:** session expires mid-edit (is the work kept?), upload fails halfway, photo orphaned, draft vs live mix-ups, back button after publish, offline or slow network.
- **Inputs:** missing validation or length limits, special characters, huge uploads, wrong file types, pasted junk, export injection.
- **Visibility:** audit history complete (who, what, when), errors that say something useful, empty states, loading and failure states on every screen, silent failures.
- **Device and access:** phone, tablet, desktop, keyboard only, screen reader, slow connection, small screens, double-tap.
- **Practice area:** nothing in it can reach customers or real data.
- **Preview as customer:** drafts never leak to the public shop, search engines or sitemap.

## 9. Future: RFID scan-and-add (owner, 2026-12-14; recorded as room to keep, not built now)

Assumption (agent): "RFI" means RFID tags on pieces. To confirm with the owner when this is picked up (tag type, reader, who scans).

What we design in now, at no cost:
- **Every physical piece already has its own code** (ANK-0142 style). Plan one more identifier per piece: a tag id (RFID or QR/barcode), stored beside the code, so a scan resolves to exactly one piece.
- **Search takes scans.** Most readers type like a keyboard, so the search box (codes first) and a "Scan" slot in Quick add must accept a pasted or typed code and react at once. No special hardware code needed to start.
- **One lookup, one place.** A single "find piece by code or tag" function serves search, Quick add, stock count and later order picking; a new input method plugs into it.
- **Room in the layout:** a Scan button slot in the top bar and Quick add (hidden until the feature exists); a "Count stock" mode in the module contract (scan many, see matched / missing / unknown).
- **Data-model room:** a tag table (tag id, piece, kind, active, added by, when) kept separate from products, with the audit log covering every tag change. No change to prices or approvals.
- **Roles:** scanning to find is open to every role; assigning or retiring a tag follows the stock permission (Editor allowed); counting that changes stock needs the same rule as manual stock changes.

Features this would later enable (to brainstorm then): scan to add a piece to a product, scan to find and edit, bulk stock count (walk the shelf), reconcile shop vs online stock, scan-to-pick for orders, theft/missing report.

Open questions for later: tag type (UHF, NFC, QR/barcode labels), reader (phone camera or NFC, Bluetooth handheld, desk reader), tag cost on small silver pieces, free-tier fit (no paid service needed for reading; hardware is the cost).
