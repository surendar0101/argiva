# Look spec: "Hallmark", light and dark (merged B + C)

Date: 2026-12-15. Author: staff design review. Status: decided, ready to build.

**Owner decision (2026-12-15).** Direction A is dropped. B (Hallmark) and C (Kasauti) merge into one look with a light mode and a dark mode. The two modes are exact counterparts: the same layout, sizes, shapes, words and meaning. Only the palette changes.

| Taken from B | Taken from C |
|---|---|
| Hallmark stamp (status badge) | Fonts: Schibsted Grotesk and Martian Mono |
| All font sizes | Thin, sharp icons |
| Placement of everything: bottom bar, top bar, headers, rows, Today structure, rail, sheets, toasts, Ready bar | Preview screen design (band, layout) |
| Shapes: 2 px radii, clipped stamp corners, notched title rule, count boxes | Dark palette (stone, silver, brass, mineral status colours) |

Where B and C disagree on anything not listed above, **B wins**, because the owner chose B's sizes and placement. That covers C's 17 px body, 56 px rows, 40 px numerals, 6 px radii, the streak status labels, the box-less count numerals, full-width phone buttons, warm-brown Practice surfaces and brass links. C keeps only what the table gives it, plus one idea: the angled end of the active marker (section 1.2).

Name: the look stays **Hallmark**, with `data-look="h"` and `data-mode="light|dark"`.

---

## 1. Tokens

### 1.1 Token table (light and dark side by side)

Every colour in the look is one of these tokens. Component CSS may not contain a hex value (check 7.4).

| Token | Role | Light | Dark |
|---|---|---|---|
| `--bg` | page (bench / stone) | `#F1F1EE` | `#121413` |
| `--surface` | panels, rows, tables, top bar, bottom bar, rail | `#FFFFFF` | `#1C1F1E` |
| `--raised` | sheets, dialogs, dropdowns, menus | `#FFFFFF` | `#262A28` |
| `--ink` | text, primary button fill, rules, borders of secondary buttons | `#17191A` | `#ECEAE4` |
| `--ink-soft` | secondary text, placeholders, Draft stamp text | `#53585B` | `#A5A9A6` |
| `--field` | input and chip borders, Draft stamp border, dashed disabled border | `#7A7F82` | `#7C837F` |
| `--field-bg` | input fill | `#FFFFFF` | `#121413` |
| `--hair` | dividers (decorative) | `#D3D4CF` | `#343937` |
| `--mark` | **active marker**: nav bar, rail bar, selected-row edge | `#A0740A` | `#D9B26A` |
| `--glow` | bench light: preview band, toast Undo, strip accent | `#FFD24D` | `#D9B26A` |
| `--sel-bg` | selected table row / selected list row fill | `#FFF1C2` | `#2E2A1F` |
| `--focus` | focus outline (2 px) | `#17191A` | `#ECEAE4` |
| `--focus-halo` | 6 px halo outside the outline (decorative) | `#FFD24D` | `#8A7238` |
| `--live` | Live stamp text and border | `#1E6B3A` | `#6FCF97` |
| `--draft-text` | Draft stamp text | `#53585B` | `#A5A9A6` |
| `--draft-border` | Draft stamp border | `#7A7F82` | `#7C837F` |
| `--needs` | Needs price stamp, "2 left" | `#8A4B00` | `#F2B866` |
| `--waiting` | Waiting stamp | `#1F4E9A` | `#8AB4F8` |
| `--problem` | Problem stamp, errors, destructive | `#B3261E` | `#FF8A80` |
| `--stamp-bg` | inside of a stamp or count box | `var(--surface)` | `var(--surface)` |
| `--hatch-a` / `--hatch-b` | Practice page hatch stripes | `#F1F1EE` / `#E6E3D6` | `#121413` / `#1E1A15` |
| `--band-bg` / `--band-fg` | Practice band and its 6 px hatch strip | `#17191A` / `#FFD24D` | `#2B241A` / `#D9B26A` |
| `--vband-bg` / `--vband-fg` | Preview band, Close preview border and text | `#FFD24D` / `#17191A` | `#D9B26A` / `#121413` |
| `--toast-bg` / `--toast-fg` | toast slip | `#17191A` / `#FFFFFF` | `#262A28` / `#ECEAE4` |
| `--toast-action` | Undo | `#FFD24D` | `#D9B26A` |
| `--toast-border` | 1 px toast edge | `#17191A` | `#7C837F` |
| `--skel` | skeleton bars and stamp outlines | `#E3E4E0` | `#262A28` |
| `--btn-primary-bg` / `-fg` | primary button | `#17191A` / `#FFFFFF` | `#ECEAE4` / `#121413` |
| `--btn-disabled-bg` / `-fg` | disabled primary (dashed `--field` border) | `#FFFFFF` / `#53585B` | `#1C1F1E` / `#A5A9A6` |
| `--badge-bg` / `--badge-fg` | count badges on nav | `#17191A` / `#FFFFFF` | `#ECEAE4` / `#121413` |
| `--badge-warn-fg` | text on a `--problem` badge | `#FFFFFF` | `#121413` |
| `--thumb-bg` / `--thumb-fg` | photo placeholder | `#E3E4E0` / `#53585B` | `#262A28` / `#A5A9A6` |
| `--scrim` | behind sheets | `rgba(23,25,26,.45)` | `rgba(0,0,0,.6)` |
| `--shadow-sheet` | sheet shadow | `0 -8px 8px rgba(23,25,26,.12)` | `none` |
| `--shadow-dialog` | dialog shadow | `0 8px 8px rgba(23,25,26,.12)` | `none` |
| `--shop-bg` / `--shop-ink` / `--shop-soft` | Preview stand-in (storefront, fixed, see 4.10) | `#FFFFFF` / `#17191A` / `#53585B` | same as light |
| `--chrome-bg` / `-fg` / `-accent` / `--on-accent` | mock control strip only | `#17191A` / `#FFFFFF` / `#FFD24D` / `#17191A` | `#0A0B0B` / `#ECEAE4` / `#D9B26A` / `#121413` |
| `--stage-bg` / `--bezel` | mock stage and frame bezel only | `#D3D4CF` / `#17191A` | `#0A0B0B` / `#343937` |

Notes on the dark choices:
- `--field` is `#7C837F`, not C's `#6B726E`. C's grey falls to 2.95:1 on raised sheets, where inputs live. `#7C837F` passes on all three surfaces.
- Dark sheets have no shadow (a shadow cannot be seen on stone). Both modes give sheets a 1 px `--hair` top edge, so the edge is always drawn the same way.

### 1.2 One active-marker idea: bench light plus brass

B had a yellow bench-light marker. C had a brass streak. They become one system with two jobs.

- **`--mark` (brass) is the line.** It is the 3 px bar on the active bottom-bar item, the 4 px bar on the active rail item, and the 4 px left edge on a selected row.
  - In light mode it is a deep brass, `#A0740A`. B's `#FFD24D` reads only 1.44:1 on white, so it fails as a state indicator (WCAG 1.4.11).
  - Brass passes 3:1 everywhere in both modes.
  - The bar keeps B's placement: above the label on a phone, at the left on a computer.
  - From C it takes an angled right end (a 3 px diagonal cut, `clip-path:polygon(0 0,100% 0,calc(100% - 3px) 100%,0 100%)`) and the 160 ms draw-in from left to right. So it reads as a touchstone streak cut like a hallmark.
- **`--glow` and `--sel-bg` (bench light) are the light that falls on things.** They are the selected-row fill, the focus halo, the Preview band and the toast's Undo.
  - Light mode uses B's yellow at full strength for the band, halo and Undo, and a pale tint (`#FFF1C2`) for row fills.
  - Dark mode uses brass for the band and Undo, and a dim brass (`#2E2A1F`, `#8A7238`) for fills and the halo.
- **Not colour alone.** The active nav item also switches its icon to the filled variant (section 3) and its label to weight 700. The selected row has both fill and edge. So the state survives greyscale and colour-blindness.
- **Brass means "active or selected" and nothing else.** Links are `--ink` and underlined in both modes. Title rules are `--ink`. Sheets get no brass streak.

### 1.3 Computed contrast (WCAG 2.x, script run 2026-12-15)

The script's core is in the Appendix. The builder turns it into `src/contrast-modes.mjs` (check 7.1). Thresholds: 4.5:1 for text, 3:1 for UI parts (borders, markers, focus). **All 0 failures.**

| Pair | Need | Light fg / bg | Light | Dark fg / bg | Dark |
|---|---|---|---|---|---|
| Text on page | 4.5 | `#17191A` / `#F1F1EE` | 15.59 | `#ECEAE4` / `#121413` | 15.38 |
| Text on surface | 4.5 | `#17191A` / `#FFFFFF` | 17.64 | `#ECEAE4` / `#1C1F1E` | 13.81 |
| Text on raised | 4.5 | `#17191A` / `#FFFFFF` | 17.64 | `#ECEAE4` / `#262A28` | 12.09 |
| Text-soft on page | 4.5 | `#53585B` / `#F1F1EE` | 6.37 | `#A5A9A6` / `#121413` | 7.77 |
| Text-soft on surface | 4.5 | `#53585B` / `#FFFFFF` | 7.20 | `#A5A9A6` / `#1C1F1E` | 6.98 |
| Text-soft on raised | 4.5 | `#53585B` / `#FFFFFF` | 7.20 | `#A5A9A6` / `#262A28` | 6.11 |
| Text on selected row | 4.5 | `#17191A` / `#FFF1C2` | 15.64 | `#ECEAE4` / `#2E2A1F` | 11.90 |
| Text-soft on selected row | 4.5 | `#53585B` / `#FFF1C2` | 6.39 | `#A5A9A6` / `#2E2A1F` | 6.02 |
| Text-soft on thumb | 4.5 | `#53585B` / `#E3E4E0` | 5.64 | `#A5A9A6` / `#262A28` | 6.11 |
| Text on Practice hatch stripe | 4.5 | `#17191A` / `#E6E3D6` | 13.71 | `#ECEAE4` / `#1E1A15` | 14.38 |
| Text-soft on Practice hatch stripe | 4.5 | `#53585B` / `#E6E3D6` | 5.60 | `#A5A9A6` / `#1E1A15` | 7.27 |
| Live stamp text: surface / raised / page | 4.5 | `#1E6B3A` | 6.52 / 6.52 / 5.76 | `#6FCF97` | 8.74 / 7.65 / 9.73 |
| Draft stamp text: surface / raised / page | 4.5 | `#53585B` | 7.20 / 7.20 / 6.37 | `#A5A9A6` | 6.98 / 6.11 / 7.77 |
| Needs price stamp text: surface / raised / page | 4.5 | `#8A4B00` | 6.80 / 6.80 / 6.01 | `#F2B866` | 9.35 / 8.19 / 10.42 |
| Waiting stamp text: surface / raised / page | 4.5 | `#1F4E9A` | 8.03 / 8.03 / 7.10 | `#8AB4F8` | 7.88 / 6.90 / 8.78 |
| Problem stamp text: surface / raised / page | 4.5 | `#B3261E` | 6.54 / 6.54 / 5.78 | `#FF8A80` | 7.28 / 6.37 / 8.10 |
| Stamp / count-box borders on surface (Live, Draft, Needs, Waiting, Problem) | 3 | as above, Draft `#7A7F82` | 6.52, 4.05, 6.80, 8.03, 6.54 | Draft `#7C837F` | 8.74, 4.28, 9.35, 7.88, 7.28 |
| Same borders on selected row | 3 | on `#FFF1C2` | 5.78, 3.59, 6.03, 7.12, 5.79 | on `#2E2A1F` | 7.53, 3.69, 8.06, 6.79, 6.27 |
| Field border on surface / page / raised | 3 | `#7A7F82` | 4.05 / 3.58 / 4.05 | `#7C837F` | 4.28 / 4.77 / 3.75 |
| Active marker on surface / page / selected / raised | 3 | `#A0740A` | 4.20 / 3.71 / 3.72 / 4.20 | `#D9B26A` | 8.33 / 9.27 / 7.17 / 7.29 |
| Focus ring on page / surface / raised / selected | 3 | `#17191A` | 15.59 / 17.64 / 17.64 / 15.64 | `#ECEAE4` | 15.38 / 13.81 / 12.09 / 11.90 |
| Focus ring against its halo | 3 | `#17191A` / `#FFD24D` | 12.25 | `#ECEAE4` / `#8A7238` | 3.84 |
| Practice band text | 4.5 | `#FFD24D` / `#17191A` | 12.25 | `#D9B26A` / `#2B241A` | 7.68 |
| Practice hatch strip against page (the band's edge in dark) | 3 | `#FFD24D` strip on `#17191A` band | 12.25 | `#D9B26A` / `#121413` | 9.27 |
| Preview band text, Close preview border | 4.5 / 3 | `#17191A` / `#FFD24D` | 12.25 | `#121413` / `#D9B26A` | 9.27 |
| Toast text | 4.5 | `#FFFFFF` / `#17191A` | 17.64 | `#ECEAE4` / `#262A28` | 12.09 |
| Toast Undo | 4.5 | `#FFD24D` / `#17191A` | 12.25 | `#D9B26A` / `#262A28` | 7.29 |
| Primary button text | 4.5 | `#FFFFFF` / `#17191A` | 17.64 | `#121413` / `#ECEAE4` | 15.38 |
| Primary button against page (UI) | 3 | `#17191A` / `#F1F1EE` | 15.59 | `#ECEAE4` / `#121413` | 15.38 |
| Disabled button text | 4.5 | `#53585B` / `#FFFFFF` | 7.20 | `#A5A9A6` / `#1C1F1E` | 6.98 |
| Badge text / warn badge text | 4.5 | white on `#17191A` / on `#B3261E` | 17.64 / 6.54 | `#121413` on `#ECEAE4` / on `#FF8A80` | 15.38 / 8.10 |
| Error text on surface | 4.5 | `#B3261E` / `#FFFFFF` | 6.54 | `#FF8A80` / `#1C1F1E` | 7.28 |
| Input text on field fill | 4.5 | `#17191A` / `#FFFFFF` | 17.64 | `#ECEAE4` / `#121413` | 15.38 |
| Strip text / strip accent with its text | 4.5 | `#FFFFFF` / `#17191A`; `#17191A` on `#FFD24D` | 17.64 / 12.25 | `#ECEAE4` / `#0A0B0B`; `#121413` on `#D9B26A` | 16.38 / 9.27 |
| Skeleton bar on surface | decor | `#E3E4E0` / `#FFFFFF` | 1.28 | `#262A28` / `#1C1F1E` | 1.14 |
| Hairline | decor | `#D3D4CF` | n/a | `#343937` | n/a |

Two pairs are not checked on purpose:
- Shop stand-in tokens: these are the light pairs above.
- The dark Practice band against the page (1.21): the band is set off by its brass text and its brass hatch strip (9.27:1). The bezel is dashed as well.

**Stamps keep their meaning in both modes.** The shape is the same: clipped 4 px corners, a 1.5 px border, the inside filled with `--stamp-bg`. So are the word (small capitals), the size and the five meanings. Only the five colour tokens change. Dark stamps are not filled with colour, and light stamps are not tinted.

---

## 2. Type

### 2.1 Families and loading

- **Schibsted Grotesk** (variable, weight 400 to 900) is used for everything readable: text, headings, labels, buttons, stamps, counts and **prices**.
- **Martian Mono** (variable, width 75 to 112.5, weight 100 to 800) is used **only for product codes**, the sample-data ribbon, thumbnail placeholder text and the rail logo. It is never used for money, counts or weights.
- Mock load URL: `https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400..800&family=Martian+Mono:wdth,wght@75..112.5,400..600&display=swap`. I checked this on 2026-12-15: both families serve the axes above.
- Real admin: self-host the same files (for example `@fontsource-variable/schibsted-grotesk` and `@fontsource-variable/martian-mono`). Include the **latin-ext** subset. Google puts U+20B9 (₹) in latin-ext (`U+20AD-20C4`), not in latin, so a latin-only self-host loses the ₹ glyph.

Stacks (this fixes C, which put the fallback first and so always drew ₹ in Arial):
```css
--font-body:'Schibsted Grotesk','Rupee Fallback',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
--font-num: var(--font-body);
--font-mono:'Martian Mono','Rupee Fallback',ui-monospace,'SF Mono',Menlo,Consolas,monospace;
```
Keep build.mjs's `@font-face{font-family:'Rupee Fallback';src:local('Arial'),local('Helvetica'),local('Segoe UI'),local('Roboto');unicode-range:U+20B9}`. It now catches ₹ only if Schibsted fails to load.

### 2.2 Scale (B's sizes; phone and computer)

| Role | Phone px | Computer px | Weight | Family | Notes |
|---|---|---|---|---|---|
| Page H1 (`.h1`) | 26 | 26 | 700 | Schibsted | letter-spacing -0.01em, line-height 1.15 (replaces B's SemiExpanded 650) |
| Top bar title | 17 | n/a (computer has no title; breadcrumb at 16) | 700 | Schibsted | |
| Sheet title, section H2 | 18 | 18 | 700 | Schibsted | |
| Body, inputs, buttons, table cells, chips | 16 | 16 | 400 (body), 600 (buttons), 500 (chips) | Schibsted | line-height 1.4 |
| Needs-you label (`.need .lbl`), menu item, checklist | 17 | 17 | 500 | Schibsted | |
| Count numeral in box (`.cartouche`) | 28 | 28 | 700 | Schibsted | tabular, in tone colour |
| Product name in row (`.prow .nm`) | 16 | 16 | 500 | Schibsted | one line, ellipsis |
| Row price (`.prow .end .price`) | 15 | 16 (table) | 600 | Schibsted | lining figures |
| Stock and "2 left" | 13 | 14 | 400 / 700 for "left" | Schibsted | |
| Stamp | 13 | 13 | 700 | Schibsted | capitals, letter-spacing .06em (.04em inside phone rows) |
| Group label (`.label`, `th`, `.rail-group`) | 13 (rail 12) | 13 (rail 12) | 600 | Schibsted | capitals, .08em |
| Bottom-bar label | 13 | n/a | 600, active 700 | Schibsted | |
| Rail item | n/a | 16 | 500, active 600 | Schibsted | |
| Secondary line (`.sub`, `.reason`, `.pend`, `.delta`, `.who`) | 16 / 14 / 13 / 14 / 14 | same | 400 to 500 | Schibsted | as B |
| Badge | 12 | 12 | 700 | Schibsted (not mono) | tabular |
| Product code | 12 in phone rows, 13 elsewhere | 13 | 400 | Martian Mono | width 87.5% in phone rows, 100% elsewhere |
| Ribbon | 12 | 12 | 400 | Martian Mono | capitals, .08em |
| Rail logo | n/a | 14 | 600 | Martian Mono | .14em |
| Preview price | 22 | 22 | 700 | Schibsted | |

Both modes use the same weights. Do not thin the dark mode, because parity matters more than halation.

### 2.3 Numerals and ₹

- **Prices.** Schibsted with `font-variant-numeric:lining-nums` and proportional widths. Schibsted's tabular figures also widen commas and colons, which C found. Its zero has no slash, which fixes CB6. Prices are never set in Martian Mono.
- **Columns** (computer table money and stock columns `td.num-r`, count boxes, badges): `font-variant-numeric:tabular-nums lining-nums`. Wider commas are accepted there, because the digits must line up.
- **`body`.** `font-variant-numeric:normal`. Tabular figures apply only where listed above.
- **₹.** Always shown before the number with no space (`₹1,240`), Indian grouping (`₹1,24,000`). Schibsted and Martian Mono both draw U+20B9. C's NOTES.md confirmed this with a canvas-width test, and Google's latin-ext range covers it. Check 7.5 re-checks it in both modes.
- **Codes.** Martian Mono, so `0`/`O` and `1`/`l` stay distinct in codes such as `RNG-0013`. That is wanted for codes and not wanted for money.

### 2.4 Phone rows on one line at 390 px without Archivo SemiCondensed

Schibsted has no width axis. Rows still fit like this:
1. **Budget.** 390 frame, minus 16 + 16 page padding, minus 12 + 12 row padding, minus a 44 thumbnail, minus two 12 gaps = 266 px. The end column (price over stock) is fixed at `min-width:64px`, which leaves the middle column about 190 px.
2. **Line 1, the name.** One line, `white-space:nowrap; overflow:hidden; text-overflow:ellipsis`, 16 px, weight 500, letter-spacing -0.005em. It ellipsizes the way both mocks already do (see `b-phone-15-products.png`). The full name is on the product page.
3. **Line 2, code and stamp.** The code is Martian Mono at 12 px and **`font-stretch:87.5%`**. Martian's width axis replaces Archivo SemiCondensed here: about 55 px for `RNG-0013`. The stamp uses .04em letter-spacing inside `.prow`. "NEEDS PRICE" is about 119 px, so the total is about 182 px, which fits in 190 px. `.prow .meta{flex-wrap:nowrap;white-space:nowrap}`.
4. **Safety valve.** At widths under 375 px, `.prow .meta{gap:6px}` and the stamp uses `padding:4px 6px`. Never drop below 13 px text.
5. **Walk check 7.6** fails if any `.prow .meta` or `.prow .nm` wraps at 390 px, in either mode.

---

## 3. Icons

- **Set.** Google **Material Symbols, Sharp style** (Apache 2.0, free). Settings: **weight 300, grade 0, optical size 20, fill 0**. Active nav items use the same icon with **fill 1**.
- **Why.** It has sharp miter corners and thin, even strokes, it is the set C named, and it has a rupee icon. At weight 300 and optical size 20, drawn at 22 px, the stroke sits close to the 13 px weight-600 label beside it. Phosphor Light is too faint at 22 px, and Lucide or Tabler are round-capped.
- **Size.** 22 px everywhere. `.need` chevron 20 px, `.tick` check 16 px, `.decided` 18 px, `details` chevron 18 px (as B). Colour is `currentColor`.
- **Source.** Inline SVG only, with no icon font and no runtime request.
  1. Download each icon's SVG from fonts.google.com/icons with the settings above, or take it from npm `@material-symbols/svg-300`, `sharp/` folder (Apache 2.0). Check that package's optical size against the Google download before using it.
  2. Paste each `<path d>` into the `I` map in `src/app.js`, keyed by our id. Keep `-fill` variants for the five nav icons.
  3. Every icon uses `viewBox="0 -960 960 960"` and is a **filled path**, so it is drawn with `fill:currentColor; stroke:none`.
  4. Add the licence line to `src/NOTES.md`.

| Our id (used in app.js) | Material Symbols name | Where |
|---|---|---|
| `today` | `calendar_today` | bottom bar, rail |
| `products` | `diamond` | bottom bar, rail |
| `plus` | `add` | Add button, Add product |
| `prices` | `currency_rupee` | bottom bar, rail |
| `more` | `more_horiz` | bottom bar More, product "more" |
| `search` | `search` | top bar, search box |
| `help` | `help` | top bar, rail |
| `eye` | `visibility` | Preview only |
| `flask` | `science` | Practice only |
| `close` | `close` | sheets, Close preview, Exit practice |
| `chev` | `chevron_right` | Needs-you rows, checklist, More details |
| `back` | `arrow_back` | product header |
| `check` | `check` | tick, `.decided[data-d=ok]` |
| `approvals` | `fact_check` | rail, More sheet |
| `cats` | `grid_view` | Categories and charges |
| `lists` | `format_list_bulleted` | Size lists and tags |
| `settings` | `tune` | Settings |
| `staff` | `person` | Staff |
| `history` | `history` | History |
| `ret` | `undo` | `.decided[data-d=back]` |
| `wait` | `schedule` | `.decided[data-d=wait]` |
| `mode-light` / `mode-dark` / `mode-system` | `light_mode` / `dark_mode` / `contrast` | Mode toggle |

`ic(name, filled)` returns `<svg class="ico" viewBox="0 -960 960 960" aria-hidden="true" focusable="false"><path d="…"/></svg>`, using the `-fill` path when `filled` is true. The phone nav and rail pass `filled` for `aria-current=page`. Icons are always beside a visible label or carry an `aria-label` on their button, as now.

---

## 4. Components

All sizes and placements are B's as built in `base.css` and `theme-b.css` today. These rules say only what is new or what is decided between B and C.

### 4.1 Stamp (`.stamp[data-s=live|draft|needs|waiting|problem]`)
- B's two-layer stamp is kept: the outer element is filled with the tone colour and clipped with `--stamp-clip`, and `::before` is inset 1.5 px, filled `var(--stamp-bg)` and clipped with `--stamp-clip-in`. This is what draws the border on the diagonal corners too.
- `display:inline-block`, never inline (CB1). 13 px, weight 700, capitals, .06em, `padding:4px 8px`, line-height 1.2.
- Words: LIVE, DRAFT, NEEDS PRICE, WAITING, PROBLEM. No other words (CB18).
- Strike motion: scale .94 to 1, 120 ms, once, on change.
- Inside a sheet or dropdown, set `--stamp-bg:var(--raised)` on `.sheet, .dropdown`. On a selected row the stamp stays `--surface` inside, a clean punch on the tinted row.
- C's streak labels are not used.

### 4.2 Count box (`.num.cartouche[data-tone]`)
- B's box: 52 × 42, the stamp clip, a 1.5 px tone border, the numeral 28 px weight 700, tabular, in the tone colour.
- Tones: `waiting` is approvals; `needs` is prices out of date and drafts missing something; `ink` is drafts ready and low stock; `problem` is sent back.
- C's box-less numeral is not used.

### 4.3 Notched title rule (`.rule`)
B's rule is kept in both modes: 1.5 px `--ink`, with the 8 × 4 notch at the left in `--ink`. It is not brass (1.2).

### 4.4 Rows and lists
- Flat `--surface` panels on `--bg`, with 1 px `--hair` dividers, no outer border and no radius.
- Heights stay as B built them: `.need` 60, `.prow` 64, `.check`, `.pick` and menu items 56 or 48, table `td` 40 with 44 px hit buttons, sticky `th` with a 1.5 px `--ink` bottom rule.
- **Selected table or list row** (`tr[aria-selected=true]`, `.is-sel`): `background:var(--sel-bg)`, with `box-shadow:inset 4px 0 0 var(--mark)` on the first cell. The text stays `--ink`.
- C's hairline-bordered rounded panels and 56 or 72 px rows are not used.

### 4.5 Cards
Used only for phone product rows (B). Each is a row on `--surface` with no shadow and no radius.

### 4.6 Sheets and dialogs (`.sheet`)
- `background:var(--raised)` and `border-top:1px solid var(--hair)` (in both modes), `box-shadow:var(--shadow-sheet)`, 2 px top radii.
- A 40 × 4 grab handle in `--ink`, a 52 px title row with a 44 px close button, the primary action pinned in `.sheet-foot`, and a 160 ms rise.
- Dialogs use the same rules with `--shadow-dialog`.
- C's brass streak at the top is not used.

### 4.7 Toasts
- B's slip: 48 px tall, `--toast-bg`, `--toast-fg`, `1px solid var(--toast-border)`, 2 px radius.
- Undo is weight 700 in `--toast-action` and **underlined in both modes**, so it does not rely on colour.
- Placement and timing stay as built: one at a time, Undo 10 s, plain 3 s, held on hover or focus, cleared when entering or leaving Practice.

### 4.8 Skeletons
- B's skeleton: 14 px bars and clipped stamp-shaped placeholders (64 × 22) in `--skel`, with a 1.2 s opacity pulse.
- Shown on the first visit only. Turned off under reduced motion (it stays static).

### 4.9 Practice frame
B's design in both modes:
- the page (`.app`) gets a 45° hatch of `--hatch-a` and `--hatch-b` at 10 px stripes;
- surfaces stay `--surface`;
- the band is `--band-bg` with `--band-fg` text "Practice. Nothing here reaches customers." and an outlined Exit practice button;
- the band has a 6 px 45° hatch strip of `--band-fg` on its bottom edge;
- the frame bezel is dashed;
- the icon is `flask`.

In dark the band is warm brown-black with brass text and a brass strip. C's warm surface override (`.frame[data-practice] { --surface:#221D17 … }`) is **removed**, because only the page and band change, as in light.

### 4.10 Preview screen (C's design, B's full-bleed rule)
- **Full-bleed.** No admin top bar, bottom bar, rail or toasts (CB11). Only the band and the shop page.
- **Band (`.pband`), C's design.**
  - Sticky top, min-height 52 px, padding `4px 8px 4px 16px`.
  - `background:var(--vband-bg)` (bench-light yellow in light, brass in dark), `color:var(--vband-fg)`.
  - The message "Preview. Customers cannot see this yet." sits at the left in 16 px weight 700, left-aligned and allowed to wrap to two lines on a phone, as in `c-phone-6-preview.png`. It is not centred.
  - At the right: an outlined **Close preview** button, 44 px, 1.5 px `--vband-fg` border, transparent fill, `close` icon plus label, 2 px radius (B's radius, not C's 6 px).
- **Why Practice and Preview bands differ.** Preview is a bright glow band, and Practice is a dark band with a hatch. They mean opposite things (CB12), so they must never look alike.
- **Shop area (`.shop`).**
  - C's layout: a square photo or placeholder at the top (2 px radius), the name in 26 px weight 700, the price in 22 px weight 700, then "code · N in stock" in 16 px, then a soft line. Max width 520 px, centred column, 16 px padding, 12 px gaps.
  - **Colours come from `--shop-*` and do not follow the admin mode.** Preview shows what a customer sees, and the storefront is light. In the real admin, Preview opens the real shop page in a new tab, with the band injected. Its colours are then the storefront's, whatever the admin mode is.
  - Only the band follows the mode. If the storefront ever gets its own dark mode, Preview follows the storefront's setting.

### 4.11 Buttons
- B's buttons: 44 px minimum, 2 px radius, 1.5 px `--ink` border on `--surface`, weight 600, 16 px.
- Primary: `--btn-primary-bg` and `-fg`. Danger: `--problem` border and text.
- Disabled primary: dashed 1.5 px `--field` border on `--btn-disabled-bg`, with the reason kept visible or in `aria-describedby`.
- On a phone, buttons are not full width, except the primary in a sheet footer and Quick add (B). C's full-width rule is not used.

### 4.12 Inputs and chips
- Inputs: 44 px, `--field-bg` fill, 1.5 px `--field` border, 2 px radius, `--ink-soft` placeholder at opacity 1. Invalid: 2 px `--problem` border plus `.err` text.
- Chips: 44 px, `--surface`, 1.5 px `--field` border. Pressed chip: `--ink` fill with `--surface` text.

### 4.13 Focus
- `:focus-visible{outline:2px solid var(--focus);outline-offset:2px;box-shadow:0 0 0 6px var(--focus-halo)}` everywhere, as B.
- Inside the Preview band, the outline is `--vband-fg` with no halo. Inside the Practice band, it is `--band-fg`.

### 4.14 Navigation, badges, avatar, links
- **Bottom bar (B placement).** Five slots and a filled Add in the centre (`--btn-primary-*`).
  - The active marker is the 3 px `--mark` bar at the top edge, from 20% to 80% of the slot, with the angled end, drawn in over 160 ms.
  - The active icon is filled, and the label weight is 700.
- **Rail.** The active item has a 4 px `--mark` bar at the left (top and bottom inset 6 px, angled bottom end), a `--bg` fill and a filled icon.
- **Badges.** `--badge-bg` and `--badge-fg`, 2 px radius, Schibsted 700 12 px tabular. Warn badges use `--problem` with `--badge-warn-fg`. Not brass: the colour stays inverse ink in both modes.
- **Avatar.** B's clipped box, 32 px in the phone bar and 28 px in the rail, `--ink` border, initials in Schibsted 700 13 px `--ink`.
- **Links and `.shopstate`.** `--ink`, underlined, weight 600.

---

## 5. Mode behaviour

1. **Preference values.** `system` (the default), `light` or `dark`. The resolved value goes on `<html data-mode="light|dark">`, and the preference on `<html data-mode-pref>`.
2. **Default follows the system.** Use `matchMedia('(prefers-color-scheme: dark)')`. When the preference is `system`, listen for its `change` event and re-resolve live.
3. **Manual toggle.**
   - **Mock:** a "Mode" fieldset in the control strip, a three-way segment Light / Dark / System. It uses the existing `.strip .seg` radio pattern with the `mode-light`, `mode-dark` and `mode-system` icons plus words.
   - **Real admin (later):** the same three-way control on the **You** sheet, under a "Screen" group label. It is a per-device setting, not a per-account one: shop phones are shared, and daylight versus night is about the device's place.
4. **Persists** in `localStorage['argiva.admin.mode']`. A URL `?mode=light|dark|system` overrides it and is saved too. Walks and screenshots use this.
5. **No flash on load.**
   - An inline script runs **first in `<head>`**, before any stylesheet: it reads the storage and URL, resolves the mode and sets both attributes.
   - Add `<meta name="color-scheme" content="light dark">`. CSS sets `:root[data-mode=light]{color-scheme:light}` and `:root[data-mode=dark]{color-scheme:dark}`, so scrollbars, form controls and the canvas before paint match.
   - In the real admin, also update `<meta name="theme-color">` (`#FFFFFF` light, `#1C1F1E` dark, matching the top bar).
6. **Switching does not animate.** While switching, set `data-mode-switching` on `<html>` for one animation frame, with `[data-mode-switching] *{transition:none!important;animation:none!important}`. Stamps must not "strike" because the mode changed.
7. **Index page.** `index.html` embeds the merged file twice, side by side: light (`?mode=light`) and dark (`?mode=dark`). The owner can compare them at a glance.
8. **Practice and Preview in both modes.**
   - Practice uses the hatch, band and dashed bezel tokens for the current mode.
   - Preview uses the band tokens for the current mode, and the shop stand-in stays storefront light (4.10).
   - Changing the mode while in Practice or Preview keeps you there. It does not clear toasts or exit either mode.
9. **Reduced motion.** As now, it turns off the strike, the marker draw-in, the sheet rise and the skeleton pulse in both modes.

---

## 6. Build instructions (CSS tokens)

### 6.1 Files
- **New `src/theme-hallmark.css`**, the only theme file:
  - `:root[data-look="h"]{…}` holds every mode-independent token, copied from theme-b.css. Fonts (2.1), radii (`--r-panel`, `--r-btn` and `--r-field` all 2px), `--row-phone:44px`, `--row-table:40px`, motion (`--motion-sheet:160ms`, `--motion-stamp:120ms`, `--pulse:1.2s`), `--stamp-clip`, `--stamp-clip-in`, and new `--mark-clip:polygon(0 0,100% 0,calc(100% - 3px) 100%,0 100%)`.
  - `:root[data-look="h"][data-mode="light"]{color-scheme:light; …}` and `:root[data-look="h"][data-mode="dark"]{color-scheme:dark; …}` hold **only** the colour tokens in 1.1. They are the only places a hex value may appear.
  - Then the component rules. Port every theme-b.css rule (stamp, cartouche, rule, disabled btn, band strip, strike, avatar, badge, ribbon) with hex values removed. Port from theme-c.css only: the font stacks (fixed order), the `body{font-variant-numeric:normal}` and tabular-only list, the `.prow .meta` nowrap and code sizing, the nav draw-in keyframes (renamed `draw-mark`, using `--mark`) and the `.pband` layout.
- **`build.mjs`.** Replace the three looks with one entry `{k:'h', name:'Hallmark', file:'direction-h-hallmark.html', css:'src/theme-hallmark.css', fonts:'family=Schibsted+Grotesk:wght@400..800&family=Martian+Mono:wdth,wght@75..112.5,400..600'}`. Then:
  - put the mode script (5.5) at the top of `<head>`;
  - write `index.html` with the two iframes (5.7);
  - keep the old A, B and C HTML files on disk as reference, and do not delete them.
- `theme-a.css`, `theme-b.css` and `theme-c.css` stay unchanged as archive. They are no longer built.

### 6.2 Token and hook changes

| Hook / token | Change |
|---|---|
| `--light` | Removed. Use `--mark` for lines, and `--glow` / `--sel-bg` for fills |
| `--on-light` | Renamed `--on-accent` (strip only) |
| `--brass` | Removed; use `--mark` |
| `--band-bg/--band-fg` | Practice band only. **`.pband` stops using them** |
| New: `--raised`, `--field-bg`, `--mark`, `--glow`, `--sel-bg`, `--stamp-bg`, `--vband-bg`, `--vband-fg`, `--toast-border`, `--badge-bg`, `--badge-fg`, `--badge-warn-fg`, `--shop-bg`, `--shop-ink`, `--shop-soft`, `--mark-clip` | As in 1.1 and 6.1 |
| `--focus-halo` | Kept; dark value `#8A7238` |
| `--compact-stretch`, `--head-stretch` | Removed (Schibsted has no width axis). Delete every `font-stretch:var(--…)` use |
| `.nav-btn[aria-current=page]::before` | `background:var(--mark); clip-path:var(--mark-clip)`, plus the draw-in |
| `.rail-btn[aria-current=page]::before` | `background:var(--mark)` |
| `tr[aria-selected=true], tr.is-sel` | `background:var(--sel-bg)`, plus the inset 4px `--mark` on `td:first-child` (no longer the full yellow fill) |
| `.stamp::before, .cartouche::before, .avatar::before` | `background:var(--stamp-bg)` |
| `.sheet, .dropdown` | `--stamp-bg:var(--raised)` |
| `.pband`, `.pband .btn` | `--vband-*`. Message `text-align:left` |
| `.shop` and its text | `--shop-*` |
| `.link`, `.shopstate` | `--ink`, underlined (C's brass link is not used) |
| `.badge` | `--badge-*`, `font-family:var(--font-num)` |
| `svg` in `.icon-btn, .btn, .nav-btn, .rail-btn, .need, .searchbox, .tick, .decided, details` | Becomes `.ico` with fill. See 6.3 |

### 6.3 Small changes to `base.css` (layout file, colour-free)
1. Line 5, `body`: `font-variant-numeric:normal`.
2. Line 11, `.price`: `font-variant-numeric:lining-nums; font-feature-settings:"lnum" 1`, with no `tnum`. Add `.num-r, .num-r .price, .badge, .cartouche{font-variant-numeric:tabular-nums lining-nums}`.
3. Lines 13, 63, 66, 116 and 122, the icon rules: replace them with one rule, `.ico{width:22px;height:22px;flex:none;fill:currentColor;stroke:none}`. Keep the size-only overrides (`.need .ico`, `.tick .ico`, `.decided .ico`, `details.more summary .ico`). Delete the stroke properties.
4. Line 65 `.searchbox input` and line 134 `.field`: `background:var(--field-bg)`.
5. Lines 72, 107 and 143: delete `font-stretch`. Line 143 `.prow .nm` also gets `letter-spacing:-0.005em`. Add `.prow .meta{flex-wrap:nowrap;white-space:nowrap}`, and a `.prow .meta .mono{font-size:12px;font-stretch:87.5%}` hook in the theme.
6. Line 73, `.nav-btn::before`: add `clip-path:var(--mark-clip,none)`. Line 84 `.rail-btn::before`: add `clip-path:var(--mark-clip,none)`. No other geometry changes.
7. Line 76, `.badge`: `font-family:var(--font-num)`.
8. Line 183, `.pband`: `text-align:left`, and `.pband>span{flex:1;min-width:0}`.
9. Line 186, `.shop`: `background:var(--shop-bg);color:var(--shop-ink)`, and `.shop .sub{color:var(--shop-soft)}`.
10. Line 191, `.sheet`: `background:var(--raised);border-top:1px solid var(--hair)`. Line 67 `.dropdown`: `background:var(--raised)`.
11. Line 210, `.toast`: `border:1px solid var(--toast-border)`. `.toast button{text-decoration:underline}`.
12. Add `[data-mode-switching] *, [data-mode-switching] *::before, [data-mode-switching] *::after{transition:none!important;animation:none!important}`.
13. Lines 25 to 26, the strip: `--on-light` becomes `--on-accent`.

### 6.4 `app.js` changes (look only, no behaviour changes)
- Replace the `I` map with the Material Symbols paths (section 3), and add `-fill` variants for today, products, prices, more and approvals.
- `ic(n, filled)` emits `class="ico"` and `viewBox="0 -960 960 960"`. Pass `filled` when the nav or rail button is current.
- The `.decided[data-d=wait]` icon is `wait`.
- Strip: remove the Look switch (A, B, C) and add the Mode segment (5.3). The handler writes storage, sets attributes and re-resolves. It does **not** re-render frames: CSS tokens do the whole switch.
- The "NaN" line on the component sheet (noted in NOTES.md) should be fixed while you are in there.

---

## 7. Acceptance checks

### 7.1 Contrast
- `node src/contrast-modes.mjs` reads both mode blocks out of `theme-hallmark.css` (not a hard-coded copy) and prints the 1.3 table.
- It must report **0 failures** for every pair in 1.3: 4.5:1 for text, 3:1 for UI.
- Save the output as `src/contrast.md`, replacing the A/C file.

### 7.2 Screenshots to review (both modes, both frames)
- Run `node src/walk.mjs`, which now loops `mode ∈ {light, dark}` × `frame ∈ {phone, computer}` via `?mode=`.
- Shots are saved as `src/shots/h-<mode>-<frame>-<step>.png`. Steps:
  - 1 skeleton
  - 2 Today owner
  - 2b and 15 Products (phone list, computer table with one selected row)
  - 3 approved
  - 3b approve-all sheet
  - 4 Quick add with a focused field (the focus ring)
  - 5 product page with the Ready bar and a toast showing
  - 6 Preview
  - 7 search
  - 8 More sheet (phone)
  - 9 Practice Today
  - 10 Manager
  - 11 Editor
  - 12 brand-new shop
  - 13 all clear
  - 14 component sheet (all five stamps, count boxes, buttons, disabled, inputs, toast, sheet)
- The owner reviews these pairs side by side: 2, 15, 6, 9 and 14.

### 7.3 Parity, light against dark (automated in walk.mjs)
- [ ] For each step and frame, collect `getBoundingClientRect()` of every visible `.stamp, .cartouche, .nav-btn, .rail-btn, .prow, .need, .btn, .field, .sheet, .toast, .pband, .band, .rule, .ico`. The light and dark lists must be **identical** (same count, x, y, w and h within 0.5 px). This is the "only the palette flips" test.
- [ ] Same text content in both modes for every one of those elements.
- [ ] Every stamp shows one of the five words, is not `display:inline`, and its computed `color` is not equal to its inner `::before` background.
- [ ] The active nav item has `--mark` on its `::before` and a filled icon. The selected table row has the `--sel-bg` fill and the left edge.
- [ ] The Practice band and the Preview band never share a background colour, in either mode.
- [ ] Preview has no `.topbar`, `.bottombar`, `.rail` or `.toasts` children, in both modes.
- [ ] The Practice hatch is present and the bezel is dashed in both modes. Toasts are cleared entering and leaving Practice in both modes.

### 7.4 Token discipline
- [ ] `grep -nE '#[0-9A-Fa-f]{3,8}\b' src/theme-hallmark.css` matches only lines inside the two `[data-mode=…]` blocks.
- [ ] `base.css` has no hex colours. It has none today; keep it that way.
- [ ] No `font-stretch:var(--compact-stretch|--head-stretch)` is left anywhere.

### 7.5 Type and glyphs
- [ ] After `document.fonts.ready`, `document.fonts.check('16px "Schibsted Grotesk"','₹')` and `document.fonts.check('12px "Martian Mono"','₹')` are both true.
- [ ] Canvas test: the width of `₹` in Schibsted differs from its width in `'Rupee Fallback'` (proves Schibsted, not Arial, drew it).
- [ ] No price element (`.price`) has a computed `font-family` starting with Martian Mono.
- [ ] Every text element is 13 px or larger, apart from the badge and ribbon (12) and the thumbnail code (9).

### 7.6 Layout
- [ ] At 390 px, no `.prow .nm` or `.prow .meta` wraps (`scrollHeight` is at most one line-height + 1). Both modes.
- [ ] No visible SVG is over 48 px. Every `svg` has class `ico`.
- [ ] Every tap target is 44 × 44 or larger.

### 7.7 Mode behaviour
- [ ] Playwright `colorScheme:'dark'` with no storage gives `data-mode="dark"`; `'light'` gives `light`.
- [ ] Choosing Dark, then reloading, still gives dark (storage). Choosing System, then flipping the emulated scheme, makes the page follow live without a reload.
- [ ] No flash: on `domcontentloaded`, `document.documentElement.dataset.mode` is already set, and the computed `body` background equals that mode's `--stage-bg`. The script runs before the first stylesheet (check that the source order in the built HTML puts the script first).
- [ ] Switching mode starts no animation: no `animationstart` events during a switch.
- [ ] The only network requests are fonts.googleapis.com and fonts.gstatic.com. There are no icon requests.
- [ ] Zero console errors in all 4 runs (2 modes × 2 frames).

### 7.8 Owner sign-off items
- Light against dark pairs of Today, Products, Preview and Practice (7.2).
- The one judgement call to confirm: the Preview shop area stays storefront-light even in dark admin mode (4.10).

---

## Appendix: contrast formula used (WCAG 2.x)

```js
const L=h=>{h=h.replace('#','');const c=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255)
  .map(v=>v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const ratio=(a,b)=>{const x=L(a),y=L(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
// For each [label, fgToken, bgToken, need] in 1.3: ratio(light[fg],light[bg]) and ratio(dark[fg],dark[bg]) >= need.
```
