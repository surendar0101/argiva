# Round 7 final review: staff sign-in

Date: 2026-12-23. Mock only: `apps/` and `packages/` untouched, nothing committed or published.

Read: [spec.md](spec.md), the Round 7 notes in `../round-1-2/src/NOTES.md`, all of `r7.js`, `r7.css` and `walk-r7.mjs`, every change to the older walks, and about 25 screenshots. The sign-in, reset and code parts of the real server code were read for the loopholes below.

## Verdict

**Ready for the owner to try**, with the corrected test script below.

Full walk on the final build: **6,176 passed, 1 failed**, no page errors. The failure was in the walk, not in the mock: "dark/computer focus outline 1.19px". The walk's window shrinks the computer frame to 84%, which rounds the 2 px focus ring down; the last committed build measures the same. The old check passed only when the 30th Tab landed on the mock's own control strip. It now measures a control inside the admin at full size (`walk.mjs`).

After that change the Round 7 checks and this part ran again on the same build: 493 each on the computer, 490 each on the phone, 0 failures. **The full walk was not run a second time.**

## Rules tested

| Rule | Result |
|---|---|
| Nothing of the page can be read or reached behind the cover | Holds. The page is not drawn at all; focus stays inside, Escape does nothing |
| Typed work kept for the same person, removed for another | Holds. **Sign out now** on the idle warning dropped it without a word (fix 3) |
| A price is never sent by itself | Holds after idle and after 8 hours; it saves only on a tap |
| 60 minutes, then password only if remembered; the end time does not move | Holds |
| 8 hours from the last code | Broken near the end: **Stay signed in** could pass it (fix 2) |
| Fresh code at over 15 minutes, also on a remembered browser | Holds at 14 and 16 minutes; the 8 hours do not move |
| Wrong, unknown and switched off give the same words | Holds |
| Nobody is stuck | Broken on the cover for someone without their phone (fix 1) |
| Sample values only, nothing stored or sent, warning on every step | Holds |
| 44 px, no sideways scroll at 390 px, same in light and dark | Holds |

## Fixes made

In `../round-1-2/src/r7.js`. Each has a check in `walk-r7.mjs`, marked `rv` unless named.

1. **The cover was a dead end without the phone.** It took only a 6-digit code; the one way out removed the typed work. It now has **Use a backup code** and **Need help?**.
2. **Staying could pass the 8 hours.** An idle warning that reaches the end time now goes straight to "Your 8 hours are over."
3. **Sign out now** on the idle warning removed unsaved work silently. It now says so, with **Stay**.
4. **The cover had no Remember tick.** A page left open overnight always ends in the cover, so a person who works that way could never have the browser remembered again. The tick is there when a code is asked, off at first. The spec did not list it, so the owner should look at it.
5. **One tap on New backup codes** stopped the paper codes at once. It now asks first, and the new ones have Copy, Download and Print.
6. **After a backup code,** **Sign out everywhere else** was missing (spec 3.10). It comes first now. Set-up from there can be left with **Do this later**; before, the only way out was to sign out and spend another backup code.
7. **A missing code cleared the typed password.** It stays now. A wrong code is cleared, so nobody has to delete it.
8. **After the cover, the page opened at its top.** It opens at the same place.
9. **Wrong backup codes did not count** towards the 10 tries.
10. **Forms in You worked while offline.** They now say "No connection. Nothing was sent."
11. **Role changed with nothing typed** offered "Copy my text". It now shows **Close**.
12. **"will be removed" and "is kept"** showed together after **Not Asha?** (check in the Not Asha part).
13. Mock menu: **16 minutes pass** on a sign-in step opened the admin. Now a lock ends and the code step gives up. **Locked**, **Wrong password**, **Too fast** and **Server problem** also work on the cover.

## Older checks the builder changed

| Change | Right? |
|---|---|
| Round 6: preview band and status checks not run when signed out | **Right.** The cover replaces the preview, so there is no band to check. The new check is stricter: no preview is drawn at all |
| Round 5: closing the sign-in sheet went back to the typing; now Escape does nothing and the typing is not drawn | **Right.** The old way let anyone read the page |
| Round 5: "typed while signed out survives Practice" became "no way into Practice, and it saves after sign-in" | **Right.** Practice ends with sign-in (spec 8) |
| Rounds 3 to 5: "Sign in to publish" and "Sign in again" became the cover's words | **Right.** The kept count and what happens next are still checked |
| "Reset authenticator" became "Reset code app" | **Right.** The old word is banned |

## Owner test script: corrections to spec section 10

The other steps match, tap counts included. The mock's clock moves on, so later times differ (for example "until 1:02").

| # | Correction |
|---|---|
| 3 | Let the warning run out: about 14 seconds. Signing in is 2 taps |
| 4 | Signing in asks for password and code, and shows the Remember tick again. That is right |
| 5 | First choose **Start signed out**. Each **Wrong password** is one choice in the menu |
| 7 | 12 taps. Afterwards you are Kiran, a Catalog Editor |
| 8 | First tap **Reset sample data** and set Role to **Owner**, then **Start signed out**, Fill sample, Sign in. Then **Use a backup code**, Fill sample, Continue. Try **Sign out everywhere else**, then **Set up a new phone** |
| 9 | First **Reset sample data** and Role **Owner**, then menu: **16 minutes pass**. Without it no code is asked, because you have just signed in. The code comes after the last tap on "New temporary password" |
| 10 | **Sign out and forget this browser** shows only if you ticked **Remember** when signing in. So: Reset sample data, Start signed out, sign in with the tick, then You. **New backup codes** now asks first |
| 11 | Works from anywhere in the admin |
| 12 | First **Start signed out**. Also look at **Need help?** on the "You are signed out" cover |

## For the owner to decide

**Decided 2026-12-23: yes to Q1 and Q2. L1 is fixed straight after Part 1, not in Part 5.**

| # | Question | Recommendation |
|---|---|---|
| Q1 | Keep the **Remember** tick on the "You are signed out" cover (fix 4)? | Yes |
| Q2 | On a computer, put the cursor straight in the first field, not on the title? It saves one click a step. On a phone it would open the keyboard at once | Yes, on a computer only, in Part 5 |

## Loopholes the real build would copy (Part 5)

| # | Severity | Loophole | Proposed rule |
|---|---|---|---|
| L1 | **High** | **The first set-up of a code app needs only the password.** After **Reset code app**, and on release day for every Editor (D1), someone with a stolen password can set up their own phone. The real reset already works this way (`server/admin/staff.ts`, `applyAuthenticatorReset`) | Reset code app also gives a new temporary password. Existing Editors get one at release, handed over in person. Tell the Owner on Today when a code app is set up |
| L2 | **High** | **Kept work can be saved as another person.** Tab A is covered with Asha's changes; Ravi signs in in tab B; the cookie is now Ravi's | Each save carries the person it was typed by, and the server refuses a mismatch. Tab A uncovers only for the same person |
| L3 | High | **The cover is only paint.** If it only hides the page, the page is still in the browser (Back, page tools, saved copies) | Remove the page from the document, send no-store on every admin page, clear on Back. Keep typed work in memory only, never in browser storage; the mock's Round 5 sheets use session storage |
| L4 | Medium | **Not every code or password field counts wrong tries:** the fresh code sheet, Change password, Set up a new phone, set-up step 3, the temporary password | One count per person for passwords and one for codes, used by every field. Say what a lock does inside the admin |
| L5 | Medium | **Set up a new phone** after a backup code asks only for the password | The server checks that a code or backup code was typed in the last 15 minutes |
| L6 | Medium | Replacing the code app forgets browsers (S2), but **other sign-ins stay open** | End them too. The phone may be stolen |
| L7 | Medium | **Sign out while offline** cannot end the sign-in on the server, and the page cannot delete the cookie | Say "You are still signed in until you are back online", hide the page, and send it when online |
| L8 | Medium | S7 refuses a code twice, so a fresh code within 30 seconds of signing in is refused | Right rule. Use the "used already" words there too |
| L9 | Medium | S11 reports use every 5 minutes, so someone typing can be signed out up to 5 minutes early | Report again just before the warning, if there was real use |
| L10 | Low | Unknown emails could answer faster than real ones, or never reach "Too many wrong tries" | Same work and same limits for both; test the time |
| L11 | Low | "Welcome back, Asha" shows a name to anyone at that browser | Only while the server still accepts the remembered record |
| L12 | Low | S4 still lets a stranger lock someone out on a **new** browser | Accept, and put it in the runbook |

## Not checked

- A screen reader, real phones, and browsers other than Chromium.
- Whether **Open my code app** opens the right app (spec 12).
- Anything the server must do: a mock cannot prove it.
- In the mock, a reason or note typed in some sheets is kept but not counted in "2 changes", so **Sign out** does not name it. The real build should count it.
- After "Role changed meanwhile", only saved-field text is offered to copy, not text in an open sheet or an unsaved price.
