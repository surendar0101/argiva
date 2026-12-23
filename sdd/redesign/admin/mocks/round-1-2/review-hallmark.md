# Senior design review: "Hallmark", light and dark (2026-12-15)

Scope: the merged B + C look in `direction-hallmark.html`. I checked every `src/shots/h-*.png` (both modes, phone 390 and computer) against `look-spec.md` and `src/NOTES.md`. After the fixes: `node build.mjs` is OK and `node src/walk.mjs` passes 263 checks with 0 FAIL, including the parity test.

## Verdict
**Ready to show the owner.** The look matches the brief: B's stamps, sizes and placement, C's fonts and preview, clean Sharp icons, and true light and dark counterparts. It is not ledger-like. Four small defects were fixed (below). The larger points are refinements, and none of them blocks the owner review.

## Fixes made
1. **Preview said something false for live products** (`app.js`, `previewHTML`). The band always said "Customers cannot see this yet.", even when you preview a live piece, for example from the Ghungroo anklet page. It now says "Preview. This product is live: customers see this page now." for a live product, and keeps the old text otherwise.
2. **Brand-new Today contradicted itself** (`app.js`, `checklist`/`glance`). The step "Add your first product" was ticked because of a product added earlier in the session, while the line under it said "No products yet." Now the brand-new toggle records a starting count. The tick and the summary line ("1 product so far.") only count products added after it.
3. **"You" in the More sheet used the Staff icon** (`app.js`). Two rows had the same person icon for different things. "You" now shows the avatar box ("A", "R", "M"), as the rail and top bar already do.
4. **The "You" label was out of line in the rail and More** (`theme-hallmark.css`). The 28 px avatar pushed its label about 6 px to the right of the labels with 22 px icons. The avatar now has a -3 px side margin, so it takes the icon column's width and the labels line up.

## Findings by question
1. **Light/dark parity.** Same layout, and only the colour flips (the walk's geometry parity test is green). Hierarchy holds in both modes: inverse primary buttons, inverse count badges, toned count boxes and stamps. Two weak spots in dark, both mock-stage only or low-impact:
   - The Practice frame's dashed bezel (`--bezel:#343937` on `#0A0B0B`) is almost invisible. In light it is a strong black dash. The real admin has no bezel, so the band and hatch carry the meaning.
   - The dark Practice hatch (`#121413`/`#1E1A15`) is faint, but visible.
2. **Today at first glance.** It reads clearly. The "Needs you" count boxes are the strongest element, followed by the toned numbers and the short labels. The notched rule under the title, the mono ribbon and the stamps make it distinctive rather than generic SaaS. On the computer, the two columns (Needs you | Waiting for approval) work well.
3. **Stamps.** They are legible in both modes at 13 px uppercase, with a 1.5 px tone border and clipped corners. All five tones are distinct in dark (green, grey, amber, blue, coral). They are the same in phone rows, the product header, the table and the component sheet.
4. **Icons.** They have a consistent weight. The 22 px base, 20 px in Needs rows and the filled state for the active tab are right. They sit centred on their labels. The phone nav badges overlap the icon's top-right corner by design and stay readable.
5. **Phone rows at 390 px.** Codes (Martian Mono 13), prices (Schibsted, ₹ from latin-ext) and stamps fit on one line. Names truncate with an ellipsis. "Plain chain anklet ..." cuts early next to the wide NEEDS PRICE stamp, which is acceptable. The rupee glyph renders in both families.
6. **Preview.** It is C's layout: brass/yellow band at the top left, an outlined "Close preview" button, then the square photo, name, price and code line. It is clearly marked. The white shop inside dark mode is **right, not jarring**: Preview must show what customers see, and the bright band says "this is a different place". Keep it.
7. **Practice vs Preview vs real.** These are unmistakable in both modes. Practice is a dark band with brass text, a hatch strip and a hatched page. Preview is a bright band with a full-bleed white shop and no admin chrome. The real admin has neither band.
8. **Accessibility.**
   - Focus is a 2 px ink outline plus a halo: yellow in light, brass `#8A7238` in dark. It is visible in both, though the dark halo is subtle and the outline does the work.
   - Targets are 44 px or more: buttons, chips, rows, nav, the steppers and the 44 px close.
   - `prefers-reduced-motion` turns off all animation and transition.
   - Contrast: 88 pairs, 0 failures (`src/contrast.md`).
9. **Things that could mislead.**
   - Fixed: the Preview wording and the brand-new checklist.
   - Approve-all is honest: "Prices change in the shop as soon as you approve. Nothing is published." It lists each item and shows the count on the button.
   - Roles read correctly. The Manager sees "Sent for approval" and has no Staff or Settings. The Editor has no Prices tab.

## Larger issues (not fixed, with proposals)
- **A. Sample data story for GFT-0004.** On Products it shows a red PROBLEM stamp with "New price waiting: ₹2,050". The owner sees the same change as a normal pending approval, and the component sheet teaches "pending change on a live product = LIVE + waiting line". A real user would read this as an error.
  - Proposal: give it `status:'live'` in the owner view, so the stamp is LIVE plus the pending line.
  - Keep PROBLEM only for the Manager's "Sent back" case, or use a different product for PROBLEM, for example one with a missing price on a live item.
- **B. Duplicate Preview on the product page (phone).** Preview is in the header row and in the Ready bar at the same time, on one screen. Proposal: keep only the Ready-bar one on phone, and keep both on computer, where the bar is far from the header.
- **C. Stock column wording.** The phone says "6 pcs" and "1 left", while the computer table says "6" and "1 left". On the computer, "1 left" is also set smaller than the plain numbers. Proposal: the computer table shows numbers only, with the low ones in `--needs` at the same size. The phone keeps "N pcs" / "N left".
- **D. Quick add "PHOTO" label.** It is an uppercase eyebrow, while every other field label is sentence case ("Name", "Category", "Price"). Proposal: use the field-label style, "Photo".
- **E. Dark Practice bezel and hatch (mock only).** If the owner judges Practice from the mock stage, the dark frame looks less "practice" than the light one. Proposal: in dark, set the Practice bezel to `--band-fg` (brass, dashed), and raise `--hatch-b` slightly, to about `#241E16`. Then re-run `contrast-modes.mjs`.
- **F. More sheet tail counts.** "Approvals 2" is plain grey text. In the rail and nav, the same count is an inverse badge. Proposal: use `.badge` (static) for the count tail, for consistency.

## Files touched
- `src/app.js`: preview band wording; `sinceNew()`/`S.newMark` for the brand-new checklist and summary line; avatar for "You" in More.
- `src/theme-hallmark.css`: `.rail-btn .avatar,.menu-item .avatar{margin:0 -3px}`.
- Rebuilt `direction-hallmark.html` and `index.html`, and regenerated the shots.
