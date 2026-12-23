# Round 6 review, part A: a price for one piece, and Preview as customer

Date: 2026-12-23. Mock only: `apps/` and `packages/` untouched, nothing committed or published. Part B (shop tile, look preview) is not built yet and was not reviewed.

Read: [spec.md](spec.md), the part A notes in `../round-1-2/src/NOTES.md`, all of `r6.js`, `r6.css` and `walk-r6.mjs`, the piece-price and approval paths in `r3.js`, `r4.js`, `r5.js`, and 9 screenshots.

## Verdict

**Ready for the owner to try, once the full walk is green on this build.** The full walk was not run after these fixes. The Round 6 checks alone pass in all four passes: 97 each on the phone, 101 each on the computer, 0 failures, no page errors.

Until B1 is fixed, tell the owner not to edit a product's **Code** in the mock.

## Rules tested

| Rule | Result |
|---|---|
| Waiting prices and offers never reach an Editor in the preview | Holds. Tested: role switched while they were showing, opened fresh, in a list, a waiting offer, a draft whose only price is waiting, and a forced tap. No amount and no "waiting" in the page source |
| Practice never writes to the real shop | Holds. Tested: leaving during "Saving…" and during "Approving…" |
| Real work is not lost by entering Practice | Holds. Tested: entering during a save and during an approval; both landed in the real shop |
| Right piece, right old price | Holds for the request, card and approval. "why?" was wrong (fix 2) |
| Stale request | Holds for a changed price and a sold piece: it can only be sent back |
| Double taps | One request, one approval, one close |
| Signed out, offline | Typed prices and words are kept and send after sign-in or when back online |
| Failed save | Typing is kept. The "Not saved" mark was lost through Practice (fix 7) |
| Preview clearly marked, no admin action | Holds in every state in the walk. The bag key in storage is untouched |
| 44 px, no sideways scroll at 390 px | Holds (walk) |
| Focus and keyboard | Fixed (fixes 4, 8, 9). Tab order: band first, then the page |

## Fixes made

In `../round-1-2/src/r6.js` unless named. Fixes 1 to 9 have checks in `walk-r6.mjs`, except where noted.

1. **Two requests for one piece.** Ravi could send a second price while the first waited. Sending back the first then wiped the second from the product. A newer price for the same size or piece now replaces the waiting one (`r3.js`).
2. **"why?" showed the wrong price now** for a piece: the product's lowest price (₹4,950), not that piece's (₹5,600) (`r5.js`).
3. **The preview could say "Asha approved the price" when it was sent back.** It did so for any waiting offer, and when another piece had the same price. It now looks at the same piece, size or offer. If it cannot tell: "Nothing is waiting now." (that last wording was tested by script only).
4. **The page jumped to the top 4 seconds after a tap** on a lower link or +, and focus moved to another button. Both now stay put.
5. **A refused field** (no name, code taken) said "Could not save. Try again", and trying again never helped. It now gives the reason and **Go back**.
6. **"Ravi changed this" could be covered by "Could not save"**, hiding the choice. The choice now comes first.
7. **After Practice, words that had not saved read "All changes saved".** They keep their "Not saved" mark.
8. **The focus ring was almost invisible** on the light shop page in dark mode. It now uses shop colours (`r6.css`).
9. **Stay** puts focus back on Preview. **In a list** opens at the top, on this product.
10. Small, no walk check: going offline while "Saving…" no longer opens a preview (tested by script); Try again on a failed preview is off when offline; words saved by signing in from the preview appear at once (tested by script); a Round 6 sheet closes when Practice starts or ends.

## Bigger issues

| # | Severity | What happens | Where | Proposed fix |
|---|---|---|---|---|
| B1 | High for the owner's trial | Typing a new **Code** breaks the product page. The code changes with each key, so after the first key the page loses its product: the rest is not saved, and the next redraw says "We could not find this product". Preview then says it can't be found. From Round 3, not from this round | `r3.js`, `fieldInput` and `setv` | Keep the typed code apart until it saves, then call the existing `recode()`, which also moves requests and open pages. Refuse a taken code before that |
| B2 | Medium | An Editor still sees waiting prices on the product page and in lists. Only the preview is guarded. Known and in the notes | `r3.js` `pendLine`, `r4.js` list; the real `getProduct` and `listOffers` (S6) | Hide them for the Editor in the mock too, and do S6 with a test per role |
| B3 | Low | In Practice, the band hides "Missing: photo, price" and "archived" | `r6.js`, `preview6` | Add the missing list after the Practice words. The spec gives one fixed Practice message, so it is the owner's choice |
| B4 | Low | The menu item "Asha approves the waiting price" does nothing for a waiting offer | `r6.js`, `STATE6.approve` | Approve the offer request too, or name it "price only" |

## Not checked

- The full walk after these fixes. Fixes 1, 2 and 7 touch paths that older rounds use.
- A screen reader, real phones, other browsers (Chromium only), and widths other than one phone and one computer size.
- Both frames open side by side, and Add flow Option 2 with the preview.
- A new tab, headers, photo access and what the server sends: a mock cannot prove these (spec section 12).

## After the review (2026-12-23)

- **B1 fixed.** A typed code is kept apart (`p.codeT`) until it saves, then `recode()` moves the product, its requests, open pages and unsent changes. Empty or taken codes are refused.
- **Also fixed (from Round 3):** offline, leaving a field redrew the page, so the next field lost its cursor and typing.
- Both have checks in `walk-r6.mjs`. The line near the top about not editing a Code no longer applies.
- B2 and B4 are planned with part B. B3 waits for the owner.

---

# Part B review: shop tile, Shop look preview, B2, B4

Date: 2026-12-23. Mock only. Nothing committed or published.

## Verdict

**Ready for the owner to try, once the full walk is green on this build.** The full walk was not run here.

## Rules tested

| Rule | Result |
|---|---|
| The tile equals the shop after publishing | Holds in the mock, with the GST limit in C1. Four settings (₹10 nearest; ₹50 up; ₹10 up with GST; ₹1 nearest with GST), 246 tiles read from "why?" sheets, all published, then compared with the shop: 0 differences. A separate sum of the offer, date, sold-out and "From" rules also gave 0 differences |
| No waiting amount reaches an Editor | Holds after fixes 5 to 7. Tested in the page source of both frames: switching from 13 kinds of Owner and Manager screens and sheets, every menu page, 4 products (page, menu, preview, list), 4 searches and messages |
| Look preview is for the Owner only | Holds for Manager and Editor: opened directly, each tool forced, role switched while open. "Use this look" forced also does nothing |
| Looking changes nothing | Holds: look, prices, history and write count are the same after |
| Practice stays apart | Holds: a look used in Practice is gone on exit; Practice started and ended with a look preview open |
| Text contrast in all four looks | 4.5 or more on Home and Product |
| 44 px, no sideways scroll at 390 px, colours only in the theme file | Holds |

## Fixes made

1. **One offer rule.** With "Always up", the offer sheet's list said ₹3,900 and the tile ₹3,950. The list now uses the tile's numbers, "From" included (`r4.js`).
2. **An offer could raise the price:** 1% off ₹595 showed ₹600. An offer that is not lower is now left out, as in the real code (`offP`, `r4.js`).
3. **A sold-out size set the shop price.** It now counts only when nothing can be bought, as in the real code (`data6`, `r6.js`). This also corrects the product preview.
4. **Tiles for things customers will never see** are gone: a request that can only be sent back, and an offer that ends before it starts.
5. **An Editor saw a waiting silver type,** with its rate, in Categories › Silver types. Hidden, with the "Change waiting for Asha" mark (`r5.js`).
6. **A late answer reached the next person.** Asha approves, the role switches to Meena, and Meena got "Approved. GFT-0004 is ₹2,050 now." and was named in History. It now finishes as Asha, with no message for Meena.
7. **Request sheets could be forced open for an Editor** (no button led there). Refused now.
8. **Focus ring in Warm craft** was invisible on the footer and faint on the small photos.
9. Small, no walk check: four sentences said "nearest" when the setting is "Always up"; the products list no longer strikes out a price equal to the offer price; the chosen small photo has a darker outline.

Fixes 1 to 7, and the footer part of 8, have checks in `walk-r6.mjs`.

## Bigger issues

| # | Severity | What happens | Proposed fix |
|---|---|---|---|
| C1 | Medium, only with GST on (off by default) | The mock takes an offer from the price with GST. The real code takes it from the price before GST, rounds, then adds GST. Example, 10% off ₹480 before GST, "Always up" to ₹10: mock ₹450, real rule ₹453. Typed prices also never get GST added in the mock, though Settings says they do | Build the real tile on `offerPrice()` and `shopPrice()`. In the mock, keep the price before GST for each size, or tell the owner that offers with GST are approximate |
| C2 | Medium, from Round 3 (found by reading the code) | More details › Offer price for one size is saved but shown nowhere: not in the list, tile or preview. In the real rules a size's own offer beats the product's. A Manager's one is saved at once, though the page says "Send for approval" | Use it in `data6` and the list, and send a Manager's through Approvals. Or remove the field from the mock |
| C3 | Low | Batches in Approvals ("Look at each", an offer for many) have no tile. The spec asks only for the "why?" sheet | Add the tile for the first product to the offer batch sheet |
| C4 | Low | With an offer that starts later, "why?" gives the offer price in words while the tile shows the full price, with no date | Add "Offer from 25 Dec." under the tile |

## Not checked

- The full walk, a screen reader, real phones, browsers other than Chromium.
- Tiles against the shop for Change many and Approvals beyond the walk's own cases; the 246 tiles are all from Rate change.
- What the real server sends to an Editor: a mock cannot prove it.
- The saved screenshots were taken before these fixes.
