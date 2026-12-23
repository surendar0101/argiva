# Round 5 review: the other screens

Date: 2026-12-23. Reviewer: senior UX, money-rules and access-rules review. Mock only: `apps/` and `packages/` untouched, nothing committed.

Read: [spec.md](spec.md) with the owner decisions (D1 to D5), `../round-1-2/src/NOTES.md` (Round 5 parts A and B), all of `src/r5.js` and `r5.css`, the paths in `app.js`, `r3.js` and `r4.js` that Round 5 uses, and a spread of about 50 r5 shots over every screen (phone and computer, light and dark).

## Verdict

**Ready for the owner to try**, with the fixes below in place and the full walk green. The main money and access rules hold in the code: Settings never changes a saved price, a rate changes only in Prices after creation, the Editor gets no price field on Round 5 screens, and the last Owner is kept.

Two weak spots. First, leaving Practice while a save was still running wrote to the real shop; now fixed. Second, two people changing the same thing. A silver type could be overwritten without a word, a Manager's old request could put old charges back, and "Keep mine" on a list dropped the other person's value. All three are fixed. The rest (B1 to B9) can wait for the real build.

## Rules checked in the code

### Money

| Rule | Met? | Evidence |
|---|---|---|
| Nothing goes live without a deliberate tap | Yes, as D5 says | A single price goes live on **Approve** with no second sheet; the card shows old and new. Approve all and batches have a confirm sheet |
| No Undo after approving | Yes | No Undo on approval toasts |
| Round 4 batches | Yes | Confirm sheet, one-time token and chunks of 200 are unchanged |
| Rounding or GST never changes a saved price | Yes | Save changes the settings and the "out of date" count only; the walk compares all prices |
| Rate only in Prices after creation | Yes | The sheet has a rate field only for a new type |
| Editor never gets a price field | Yes | Silver type sheet is look only; Prices, Approvals and Settings refuse |
| Toasts tell the truth | Fixed | "Approved 3 changes" was shown even when one was skipped (fix 4) |
| Practice writes nothing real | Yes, after fix | Leaving Practice during "Saving…" or "Approving…" wrote to the real shop (fix 15, proven with a timed test). Getting started ticks also stayed (fix 8) |

### Access

| Rule | Met? | Evidence |
|---|---|---|
| Refused page on direct entry | Yes | Each screen checks the role itself, not only the menu |
| Actions checked by role too | Fixed | Approve, Send back, Settings save and Shop look relied on hidden buttons (fix 5) |
| No changing your own role; last Owner kept | Yes | Items hidden on "You", and `guard5` refuses |
| Role change signs out everywhere | Words only | Said before and after; a mock has no sessions to end |
| Temporary password shows once | Yes | Held only by the open sheet; not in History, storage or the kept sheet. Closing with X loses it too; make a new one |

### Data loss

| Case | Met? | Notes |
|---|---|---|
| List clash, "Keep mine" | Fixed | It now also keeps values the other person added, and names them (fix 1) |
| Silver type clash | Fixed | There was no check at all; not listed as a deviation (fix 2) |
| Manager request on a type that changed since | Fixed | Approving put the old charges back (fix 3) |
| Settings clash | Fixed | A field changed on another device counted as your change, and "Keep mine" undid it (fix 6) |
| Entering Practice with unsaved Settings | Fixed | Typing was dropped with no question (fix 7) |
| Retire or delete | Yes | Used values and all saved tags can only be retired; types are only switched off |
| Sheet kept after sign-out | Fixed | Closing the sign-in sheet dropped the typing (fix 9). Settings and Add person are not kept (B1) |

## Screens

| Screen | Verdict | Notes |
|---|---|---|
| Today | Good | Ranked rows, 60 words or fewer. "3/5" touched its box (fix 11) |
| Approvals, Sent for approval | Good after fixes | Oldest first. Batch Send back has no reason (B3) |
| Categories, silver types | Good after fixes | Long sheet on the phone, but plain |
| Size lists and tags | Good after fix | Clear retire line |
| People | Good | Short sheets, clear guards |
| History | Fair | On the phone, filters fill half the screen (B5). Not every action is recorded (B2) |
| Settings, Shop look | Good after fixes | Clash box was cramped on the phone (fix 11) |
| Help and guide | Good | Settings "?" opens Prices in Practice, not Settings (B6) |
| Refused | Good | Dropped a stamp that is not one of the five status words (fix 11) |

Dark matches light in the shots. Target size, sideways scroll, status lines and banned words are checked by the walk. Keyboard order was only partly checked, and no screen reader was used.

## Deviations in NOTES.md

| Deviation | Acceptable? | Why |
|---|---|---|
| Sample shop kept at ₹10 rounding | Yes | Its prices were worked out with it; a new shop shows ₹1. The script needs a change |
| "To review" is the number of products using the type; charges do not feed prices | For the mock only | The toast can say 102 while Prices shows no new rows. Tell the owner (B4) |
| Quick add's ring sizes not fed by Size lists | For the mock only | The owner may add 13 and not find it. Must be one source in the real build (B4) |
| "?" on its own line on computer | Yes | Cosmetic; costs one line (B8) |
| Getting started 3 of 5, GFT-0004 sample, purity line in the sheet, look preview in a sheet | Yes | Samples or simpler. The GFT-0004 sample card showed twice after a real Send back; fixed (fix 10) |
| History filters not in the URL | Yes for the mock | Real build must do it |
| Tags edited in a sheet; list sheet kept after sign-out | Yes | Simpler and safer |
| Last-Owner refusal seen only on your own row | Yes | The guard also runs on the action |
| "Keep mine" replaces the whole list | No | Fixed (fix 1) |
| Practice drops the Settings draft | No | It now asks first (fix 7) |

## Small fixes made

In `../round-1-2/src/r5.js` unless named.

1. List clash: Keep mine also keeps what the other person added, and says so. If they renamed a value, both names stay.
2. Silver type clash: Save now stops with Use theirs / Keep mine. Keep mine keeps only the fields you changed. Charges count as one field, so if both changed charges, yours win. A type renamed meanwhile is never saved as a second type.
3. Manager requests on a type that has changed or been renamed can only be sent back. An approved new name is now applied (it was shown on the card, then ignored).
4. Approve toasts count only what was applied: "Approved 2 changes. 1 changed meanwhile and stays waiting."
5. Owner-only actions check the role. Confirm sheets, Remove and batch Send back are off when offline (`r4.js` for the batch).
6. Settings: a field you did not touch follows the newer value and never counts as your change.
7. Settings: entering or leaving Practice, All help and Review ask about unsaved changes.
8. Practice puts Getting started ticks back on exit.
9. Closing "Sign in to save your work" goes back to the typing.
10. The sample sent-back card gives way to a real answer on the same product. The Manager's "sent for approval" count was fixed text; it is now real (`app.js`).
11. Looks: "3/5" fits its box; the Settings clash box has its own line; the extra stamp on Refused is gone (`r5.css`, `r5.js`).
12. History now records publishing, rate changes, offers and batch decisions (`r4.js`). The batch confirm says when Ravi is switched off.
13. Reset sample data crashed after a silver type was renamed (`app.js`, `r5.js`).
14. The clash question scrolls into view, with focus on Keep mine.
15. Entering or leaving Practice waits until a running save ends, so a Practice save can never land in the real shop. It covers silver types, approvals, Settings, lists, People and the Round 4 publish and batch sheets. Note for the real build: the server must take the shop (real or practice) from the request, not from the screen.

`build.mjs` has one new menu item, "Silver type saved by someone else". New checks for these are in `walk-r5.mjs`; no check was removed or loosened. One Practice step now leaves in the middle of a save on purpose.

## Bigger issues

| # | Severity | Issue | Proposal |
|---|---|---|---|
| B1 | Medium | If sign-in has ended, only the silver type and list sheets stop and keep typing. Settings, Approvals and People act as if signed in | One shared "sign in, then carry on" step for every save. Never keep a temporary password |
| B2 | Medium | History misses some actions: product page saves and publishing, and a Manager's Take back and Remove | In the real build, write History in the server action, so no screen can forget it |
| B3 | Medium | Batch Send back is one tap with no reason, unlike single requests | Use the same reason sheet and show the reason to Ravi |
| B4 | Medium | Charges and size lists do not feed prices or Quick add | Accept in the mock; in the real build use one source, with a test |
| B5 | Low | History filters take about half the phone screen | One "Filter" button with the chosen filters as chips |
| B6 | Low | "?" on Settings opens the Prices topic, and its Practice button opens Prices | Add a short Settings topic that opens Settings |
| B7 | Low | A single approval has no confirm. This is D5, but a mis-tap between customers goes live | Watch for it in the owner test; revisit only if it happens |
| B8 | Low | "?" uses its own line on computer | Put it at the right end of the title line |
| B9 | Low | Old 1.1 px toast difference: cause open | See below |

### The 1.1 px toast difference

**Cause not proven.** It did not come back with fast, slow or blocked fonts, or with the processor slowed 6 and 20 times (phone size, 3 tries each). Every toast slides up 24 px when it is drawn, so a measurement taken before it stops would look like this, but I could not make that happen. The walk now waits for one-off animations to end before measuring. The 0.5 px limit is the same. If it returns, the slide is not the cause.

## Owner test script: corrections

- **Step 3:** after step 2 only one request is left, so the sheet says "Approve 1 change?".
- **Step 4:** the toast counts the products using the type. Prices will not show new rows for the new charge (B4).
- **Step 7:** "Catalog Editor" is already chosen. For your own row, open "…": there is no Change role, and a line says why.
- **Step 8:** the sample is already at ₹10. Set rounding to **₹1**, switch GST on and type the made-up number `33ABCDE1234F1Z5`. The button says **Save 3 changes** (rounding, GST, GST number), and there is 1 entry.
- **Step 11:** Try it in Practice opens **Prices**. Then go to More › Settings to change rounding, and exit.
- **Step 12:** after step 2, Ravi's sent-back card shows your reason, "Check weight". On a brand-new shop Meena sees only "No silver types yet. Asha adds them first."
- **New step (optional):** open 92.5% plain and change a field. In the Round 5 menu choose "Silver type saved by someone else", then Save. Is the question clear?

## Walk

`node build.mjs`, then the full `node src/walk.mjs` on the final build: **3162 ok, 0 FAIL, exit 0, reached the end** (4 passes, parity, mode tests, token checks, no console errors). The `5-product` parity check passed at both sizes.

Two earlier runs crashed part way and are not counted. The first found the reset crash (fix 13), the second the Practice leak (fix 15).

## Re-check of fix pass (2026-12-23)

Read the code paths, ran timed probes on the built page, looked at shots, and drove the owner test script by real clicks at phone and computer size.

### Verdict

**Ready for the owner to try, after the fixes below.** B7, B3, B5, B6 and B8 were right as built. B1 and B2 had gaps, and one older money mistake (Round 3) turned up on the way.

| Item | Result |
|---|---|
| B7 confirm | Holds. Nothing is written before the second tap; one write on a double or triple tap; off when offline; a price that changed while the confirm was open is not approved ("Nothing approved. 1 changed meanwhile and stays waiting."); no Undo; Practice writes nothing real |
| B1 Settings, Approvals, People | Holds: no write path goes through, typing comes back, a temporary password is never held or stored. Two gaps fixed (R4, R5) |
| B1 Prices, Products | Had the same gap: save price, publish, unpublish, archive, copy, Quick add, rate and offers all saved while signed out. Fixed (R3) |
| B2 History | Entries are right, but Practice could still leak (R2) and some actions were missing (R6) |
| B3, B5, B6, B8 | Good in the light and dark, phone and computer shots looked at |

The autosave change saves only what the 0.8 second autosave would have saved anyway. It could land in the wrong shop; fixed (R2).

### Fixed

- **R1, money.** A Manager's price request did not say which size it was for. Approving size 8 changed size 7, the first size, and the confirm named the wrong size. A request now carries its size and that size's old price. Approving changes that size only and the others keep waiting. A price set meanwhile on a "New price" request now also counts as changed. Approving also marks the price as changed, so an older batch or open rate change cannot overwrite it.
- **R2, Practice.** Closing the sheet during "Publishing…" and then leaving Practice published 109 practice prices in the real shop. A photo upload, a Copy, the slow step save, the Practice switch in the control strip, and typing less than 0.8 seconds before leaving also reached the real shop or its History. All of these now finish first, in the shop they started in.
- **R3, sign-in ended.** Prices and the product page use the same sign-in sheet as Settings. Undo waits for sign-in too.
- **R4.** Product fields typed while signed out were never saved if the person signed in from another screen. They are now.
- **R5.** Entering Practice ended the "signed out" state without a sign-in, and dropped changes kept while offline. Both now stay until Practice ends.
- **R2b.** A second tap on Practice while a save was running switched it back off, and the "not saved" question was skipped. One tap counts, the question is asked, and after 0.8 seconds a message says "Finishing your save first."
- **R6, History.** Added: Copy, a price saved in the sizes table, a text clash decided with Keep mine, Undo of "sold", and a Manager's offer requests.

Files: `src/app.js`, `r3.js`, `r3b.js`, `r4.js`, `r5.js`. Five new checks per pass in `walk-r5.mjs`; no check was removed or loosened.

### Owner test script

`spec.md` section 11 corrected: step 5 (open the type again, then **Change in Prices**), tap counts in 4 to 8, step 10 (how to clear, **Show 38**), step 11 (exit brings back step 8's rounding), step 12 (open **Sent for approval**), step 13 (it left you as Meena in a brand-new shop; switch back first, and go Online again before step 14).

### Open, most important first

1. **Medium.** Products where every piece has its own price: a Manager's change says "Sent for approval", but no request reaches Asha. Seen in the code (Round 3); not fixed, as a request would need to name the piece.
2. **Medium, real build.** The server must check sign-in, the shop (real or practice), the size, and the old price on every write. The mock can only show the wording.
3. **Low.** On slow internet, entering or leaving Practice can wait up to 9 seconds, with only the message above.
4. **Low.** The sign-in sheet always says "A temporary password is never kept", even on Settings. It only matters on People.
5. **Low.** On a phone, History dates take three lines ("22 / Dec / 14:12").
6. **Low.** "Reset sample data" pressed inside Practice does not leave Practice. Exit Practice first. It is a mock control only.
7. B4 (charges and size lists do not feed prices) and B9 (the 1.1 px toast) stay as they were.

### Walk

`node build.mjs`, then the full `node src/walk.mjs` on the final build: **3334 ok, 0 FAIL, exit 0, reached the end** (4 passes; 3314 before plus 20 new). Two earlier runs are not counted: one did not start (a name used twice in the new checks), one was stopped after two of the new checks failed because of mistakes in the checks themselves.
