# Round 7 spec: Staff sign-in comfort

Date: 2026-12-23. Author: senior UX review. Status: **spec for the mock build; nothing built yet.** No product code is touched by this round.

**Owner: read section 13 (four decisions), then try section 10 once the mock is ready.**

Inputs read: [approved design](../../../../../docs/superpowers/specs/2026-12-23-admin-redesign-design.md) (Part 5), [brainstorm plan](../../brainstorm-plan.md), [audit](../../audit/README.md), [a-loopholes](../../audit/a-loopholes.md), [design brief](../round-1-2/design-brief.md), [look spec](../round-1-2/look-spec.md), [Round 3](../round-3/spec.md), [Round 5](../round-5/spec.md), [Round 6](../round-6/spec.md), [build notes](../round-1-2/src/NOTES.md), [ADR 0017](../../../../../docs/adr/0017-admin-sign-in.md), the runbook's sign-in part. Real code read: `apps/web/src/server/auth/*`, `app/admin/{sign-in,code,enrol,change-password}`, their forms, `server/admin/{staff,open-admin}.ts`, `proxy.ts`, and better-auth 1.7.28 in `node_modules`.

**Already approved (2026-12-14), not asked again:** a remembered browser skips the code for 8 hours; sign-in ends at 8 hours even while in use; sign-out after 60 idle minutes; "forget this browser" at sign-out; a password or role change makes every browser forgotten.

Paths below are under `apps/web/src/` unless they say otherwise.

---

## 0. What today's code does

| Today | Source |
|---|---|
| Order of checks: signed in, active, new password, set up code app, code, role. Read from the database on every request | `server/auth/guard.ts:59-75` |
| Signed out after 30 idle minutes. No longest time: use keeps extending it | `server/auth/access.ts:24`, `server/auth/auth.ts:339-341` |
| Owner and Manager must use a code. A Catalog Editor is asked only if already set up, and has no way to set one up | `guard.ts:48,67-71`; `app/admin/enrol/page.tsx` |
| 10 wrong passwords lock the **person** for 15 minutes; 10 wrong codes lock the code step for 15 | `access.ts:20-22`, `auth.ts:195-203`, `server/auth/mfa.ts:16-18` |
| A wrong password, an unknown email and a switched-off person get the same answer | `auth.ts:384`, `components/admin/sign-in-form.tsx:30` |
| A code works for about 90 seconds and can be used twice | `mfa.ts:279-283`; default window of 1 step each side in `@better-auth/utils` `dist/otp.mjs:36` |
| Set-up shows the picture, key and ten backup codes on one long page. A confirmed code app can be replaced only after a reset | `components/admin/enrol-form.tsx:42-82`, `mfa.ts:117-119` |
| Own password can be changed only straight after a temporary one | `app/admin/actions.ts:97` |
| After signing in you always land on the admin home, not the page you wanted | `app/admin/actions.ts:51`, `sign-in-form.tsx:52` |
| A save after sign-in ended sends you to the sign-in page | `server/admin/open-admin.ts:85-88` |
| Password and code fields already carry the right hints for password managers | `sign-in-form.tsx:62-63`, `code-form.tsx:42` |

### 0.1 Where documents and code disagree

1. The UX audit says the code page shows two fields together. It shows one, with a link to switch (`code-form.tsx:24-57`). Kept.
2. The loophole audit (A7) says a code can be reused for 30 seconds. ADR 0017 says about 90. The code agrees with the ADR.
3. The design brief calls the "fresh code" question A10. In the audit it is A6; A10 is the History gaps.
4. Round 5 says you cannot change your own role. Today the server allows it unless you are the last Owner (`staff.ts:237-248`). Part 5 must refuse it.
5. Round 5 says a role change signs the person out. Today it does not (`staff.ts:237-248`); the new role does apply at the next click.
6. The Round 3 mock's "Sign in again" sheet asks only for a password, over a page that stays readable. This round replaces it (3.7).

### 0.2 What better-auth 1.7.28 really offers

| Idea | Finding | Use |
|---|---|---|
| Built-in "trust this device" | Exists, but: lasts 30 days by default, **starts again at every sign-in**, works only for password sign-in and not Google, relies on a flag we never set, and is tied only to the person's id, so a password change does not end it (`dist/plugins/two-factor/index.mjs`, `verify-two-factor.mjs`) | **No.** Build our own small record (S2) |
| Passkeys (fingerprint or face) | **Not in the installed package.** A separate free package, `@better-auth/passkey` 1.7.28, is on npm and is not installed here | Decision D3 |
| Leaked-password check | Exists, but acts only on the library's own password pages, which we switched off. It also asks an outside service | No. A short list kept in our code (S9) |

Read from the code only; none of it was run.

---

## 1. Goals

1. A normal morning is **one password and one code**. Back after a break is **one password**.
2. Nobody loses typed work because sign-in ended.
3. Every refusal says what to do next, in one line, without helping a stranger.
4. A lost phone is a five-minute problem, not a lost shop.
5. Password plus code stays the rule. Comfort comes from fewer repeats, not fewer checks.

**Words on screen:** Sign in, Sign out, **code app**, **6-digit code**, **backup code**, **Remember this browser**, **Forget this browser**. Banned: "authenticator", "session", "2FA", "MFA", "TOTP", "token", "expired", "trusted device", "enrol", "credentials".

---

## 2. One clock

**Everything counts from the last code.** This is the strict reading of the approved rules, and the one staff can remember.

| Moment | What happens |
|---|---|
| 9:02, password and code, **Remember this browser** ticked | Signed in until 17:02 |
| 11:00 to 12:00, nobody touches it | Signed out at 12:00 |
| 12:20, same browser | Password only. Still ends at **17:02**, not 8 hours later |
| 16:52 | "Your sign-in ends at 17:02" |
| 17:02 | Ends, even in the middle of typing. Password and code start a new 8 hours |

- Not ticked: the same, but 12:20 asks for the code too, and a new 8 hours starts.
- Remembering is never extended without a new code. It covers one person in one browser.
- With Google: the same rule. Google replaces the password, never the code.
- Someone with no code app (only if D1 is "no"): 8 hours from the password.
- **Idle** means no tap, key or scroll. Typing counts, which it does not today. A page left open does not keep anyone signed in.

**The tick is off at first.** On a shared shop computer, forgetting to tick is harmless; forgetting to untick is not.

---

## 3. Screens

### 3.0 Shared frame

- Outside the admin menu, as approved. Brand line, one title, one form, one main button.
- Phone: full width, 16 px sides, starts near the top so the keyboard never covers the button. Computer: one 400 px panel, a little above the middle.
- Hallmark look and tokens only, light and dark. The QR picture is always black on white.
- Fields 48 px high; every target at least 44 px. Text in fields at least 16 px, so an iPhone does not zoom.
- Errors sit above the form in one box that takes focus, and mark the field. The email stays; the password is cleared.
- One **Need help?** link at the bottom of each step (3.9).

### 3.1 Sign in

> **Sign in**
> Email · Password (with **Show**)
> [Sign in]
> or [Sign in with Google] (only if set up)

- **Show** is new. Pasting and password managers work.
- On a remembered browser: "**Welcome back, Asha**", password only, and a link **Not Asha?** That link forgets the browser and shows the empty form.
- Wrong: "That email or password is not right."
- After 3 wrong: the same line, plus "Still not working? Ask the Owner to check your account." Shown to everyone, so it reveals nothing.
- After sign-in you go to the page you first asked for, if your role may open it.

### 3.2 Enter the code

> **Enter your 6-digit code**
> Open your code app and find ARGIVA Silvers.
> [ 6-digit code ]
> ☐ **Remember this browser until 17:02.** Not on a shared phone or computer.
> [Continue]
> Use a backup code · Sign out

- **One field, not six boxes.** Paste and autofill work; spaces are ignored. Continue does not press itself.
- Wrong: "That code is not right. Wait for the next one and try again."
- Already used: "That code was used already. Wait for the next one."
- Backup code: one text field, no **Remember** tick. After it: "Signed in with a backup code. 9 left." with **Set up a new phone** and **Later**.
- This step waits 15 minutes, then returns to Sign in: "That took a while. Sign in again."

### 3.3 First sign-in: new password

> **Choose your own password**
> Temporary password · New password (with **Show**)
> "At least 12 characters. Three or four words work well."

- One new-password field with **Show** replaces typing it twice.
- Messages: "Use at least 12 characters." · "Too easy to guess. Try something longer." · "Use a different password from the temporary one." · "That temporary password is not right."
- Temporary password over 3 days old: "This temporary password has run out. Ask the Owner for a new one." Shown only after the right temporary password.

### 3.4 First sign-in: set up the code app

One step per screen, "Step 1 of 3", with **Back**. It asks for the password first, as today.

1. **Add ARGIVA to your code app.** "Use any code app, for example Google Authenticator. It is free."
   - **On a phone:** **Open my code app**, then **Copy the key**. The QR sits under "Using another device?". Today a person on their only phone sees a picture they cannot scan.
   - **On a computer:** the QR first, then "Can't scan? Type this key".
2. **Save your backup codes.** Ten codes in mono. "Each one signs you in once if you lose your phone. They show only now." **Copy**, **Download**, **Print**. Tick: "I saved them somewhere other than this phone".
3. **Type the code your app shows.** [Finish]

Done: "All set. You sign in with your password and a code." with the **Remember** tick, then **Open the admin**.

Leaving halfway: next time it starts again with a new key. "Start again: the old ARGIVA entry in your code app will not work. Delete it."

### 3.5 You (own account)

| Item | What it does |
|---|---|
| **Signed in until 17:02** | Text. On a remembered browser it adds "This browser is remembered" |
| **Change password** | Current and new password, and a fresh code. "Done. You are signed out everywhere else." |
| **Set up a new phone** | Password and a code (or backup code), then 3.4. The old app works until the last step |
| **New backup codes** | A fresh code, then ten new ones. "Your old backup codes no longer work." Shows "6 left" |
| **Sign out everywhere else** | "Also signed in: 2 other browsers." Forgets them all |
| **Sign out** | On a remembered browser it asks: **Sign out** / **Sign out and forget this browser**. Otherwise at once |

If there is unsaved work: "2 changes are not saved. Signing out removes them." **Stay** / **Sign out**.

### 3.6 Fresh code for powerful actions (D2)

A sheet over the page, only if the last typed code is more than 15 minutes old:

> **Enter a code to continue**
> You are about to: give Ravi a new temporary password.
> [ 6-digit code ] [Continue] · Cancel

It always names the action and the person. The sheet underneath keeps its typing. A remembered browser does **not** skip this. It does not lengthen the 8 hours.

### 3.7 Sign-in ends while working

**Warnings** (needed for accessibility, and simply polite):

| When | What |
|---|---|
| 2 minutes before idle sign-out | Sheet: "Still there? Signing out in 2:00." **Stay signed in** · **Sign out now** |
| 10 minutes before the 8 hours | Bar: "Your sign-in ends at 17:02. Finish what you are doing." No way to extend it |

The 8-hour limit cannot be extended because it is a security rule; the warning and the kept work make it fair.

**When it ends:** a full cover hides the page, because nobody may be there. Names, prices and typing are not readable behind it.

> **You are signed out**
> Signed out after 60 minutes without use. · *or* · Your 8 hours are over.
> **Your 3 changes are kept.**
> Asha · Password · 6-digit code (only if needed)
> [Sign in and carry on] · Not Asha?

- Afterwards: the same page, place and typing. Kept text saves; "3 changes saved". **Prices, approvals, publishing and People actions are never sent by themselves**: tap again.
- A conflict uses the Round 3 sheet.
- **Not Asha?** says "Asha's 3 changes will be removed." first. Kept work is never shown to another person.
- If the role changed meanwhile: "You can't change this any more. **Copy my text**".

### 3.8 Signed out by something else

| Cause | Words |
|---|---|
| Signed out in another tab of this browser | "You signed out in another tab." Kept work is removed |
| Signed out from another device, password changed, code app reset, role changed, switched off | "You were signed out. Your password or access may have changed. Sign in again, or ask the Owner." |

The second row is one message **on purpose**. A person holding a stolen phone should not learn why. A switched-off person who tries again gets the ordinary "not right" message, as today. The Owner sees the real reason in History.

### 3.9 Locked, and help

- **Locked:** "Too many wrong tries. Try again at 10:57." The button is off until then. "Need to get in sooner? Ask the Owner."
- A stranger's wrong tries no longer lock out a browser you already use (S4).
- Asha's Today: "10 wrong passwords for Ravi at 10:42." It links to History. No email, as none is set up.
- Too fast: "Too many tries. Wait a minute."

**Need help?** sheet:

| Problem | Answer |
|---|---|
| Forgot my password | Ask the Owner for a temporary password |
| Lost my phone | Use a backup code. None? Ask the Owner to reset your code app |
| New phone, old one still works | Sign in, then You, **Set up a new phone** |
| My code is always wrong | Set your phone's time to automatic |
| I am the only Owner | Use a backup code. None? The recovery command in the runbook |

### 3.10 Lost phone

| Who | Way back |
|---|---|
| Anyone with a backup code | Password and backup code, then **Set up a new phone** |
| Ravi or Meena, no codes | Asha: People, **Reset code app**. The sheet says: "Call Ravi first. Make sure it is really him." |
| Asha, no codes, another Owner exists | The other Owner does the same |
| Asha, no codes, only Owner | The recovery command on her computer (`owner-account reset-code`, runbook). See D4 |

The phone may be stolen, so after a backup code we offer **Sign out everywhere else** first, then the new phone. A reset ends every sign-in and forgets every browser.

**People** (Round 5) gains: "Code app set up 23 Dec, 10:42", "No code app", "Temporary password runs out 26 Dec".

---

## 4. States every step shares

| State | What shows |
|---|---|
| Sending | Button says "Checking…", cannot be tapped twice |
| Slow (over 8 s) | "Still checking…" |
| Offline | "No connection. Nothing was sent." Button returns when back online |
| Server problem | "Sign-in is not working right now. Try again shortly." |
| Google failed | "Google sign-in did not work. Use your email and password." Never says why |
| Empty field | "Enter your password." on the field |
| Already signed in | Goes straight to the admin |
| Back button after sign-out | Sign-in page, never the old page |
| Two tabs | Signing out in one covers the other. Signing in on one uncovers the other for the same person |

---

## 5. Roles

| Thing | Owner (Asha) | Manager (Ravi) | Catalog Editor (Meena) |
|---|---|---|---|
| Password and code | Yes | Yes | Yes, if D1 is accepted |
| Remember, one clock, idle | Same | Same | Same |
| Own password, phone, backup codes | Yes | Yes | Yes |
| Fresh code | People changes, own sign-in changes | Own sign-in changes | Own sign-in changes |
| Reset someone else | Yes, never herself from People | No | No |

---

## 6. Kept and changed

**Kept:** invited people only; password or Google, then a code; ten one-use backup codes; 10 wrong tries then 15 minutes; the same answer for wrong, unknown and switched off; every step decided on the server; refused if History cannot be written; practice cleared at sign-out.

| Changed | Why | Closes |
|---|---|---|
| 8 hours at most, 60 idle minutes, remembered browser | Approved | A1 |
| Codes for Editors (D1) | An Editor's stolen password is enough today | A2 |
| Strangers cannot lock you out | Anyone knowing your email can today | A3 |
| Unknown emails lock too | "Locked" reveals real staff today | A4 |
| Temporary passwords last 3 days; change your own password any time | Neither exists | A5 |
| Fresh code for People changes (D2) | One open Owner phone can add another Owner today | A6 |
| Each code works once | Closes the 90-second reuse | A7 |
| Common passwords refused | Only length is checked | A21 |
| New backup codes, new phone, by yourself | Needs an Owner reset today | A22 |
| Typed work kept | Lost today | A9 |

**Weaker than today, by your approval of 14 December:** the idle time goes from 30 to 60 minutes, and a remembered browser asks for a password only, for up to 8 hours.

**Three small side effects, none of which skips a step:** typing now counts as use; a browser you already use has its own 10 tries, so someone holding that browser gets a few more guesses; and you can move your code app to a new phone yourself, with your password and a code, where today only an Owner reset allows it.

---

## 7. Loophole checklist

| Area | Check |
|---|---|
| Remembering | Another person in the same browser is still asked for a code. A copied cookie dies at the 8-hour mark, and on password, role, code app or switch-off changes |
| Half signed in | Password but no code: can open nothing, sees no names, cannot end other sign-ins (S6) |
| Return address | Only our own `/admin` pages. Anything else goes to Today |
| Clocks | Server time decides. Changing the phone's clock only changes the countdown |
| Guessing | Limits per person, per address, per browser; no new way to test a password |
| Messages | Nothing says that an email exists or a person is switched off |
| Secrets | Codes, keys and passwords never in the address, History, logs or browser storage |
| Shared device | Tick off at first; cover hides the page; kept work is for one person; practice cleared when sign-in ends (A19) |
| Double tap | One request; a backup code is used once |

**Accessibility (WCAG 2.2 AA), beyond the look spec:** paste and autofill allowed, no puzzles (3.3.8); warning with at least 20 seconds and one tap to stay (2.2.1); fields named for autofill (1.3.5); errors in words and announced (3.3.1, 4.1.3); the countdown is announced at 2 minutes and 30 seconds, not every second; the cover holds focus and gives it back; keyboard order follows the screen; the key is available as text, not only as a picture.

---

## 8. Practice

Sign-in is always real; there is no practice sign-in. When sign-in ends, practice ends too and its data is cleared, including when nobody pressed Sign out. Practice People show made-up code app states.

---

## 9. Screens and states to mock

Phone 390 × 844 and computer 1280 × 800, light and dark: `r7-<mode>-<frame>-<id>.png`.

| id | Screen / state |
|---|---|
| s-01 | Sign in: empty; with Google; password shown |
| s-02 | Wrong; after 3 wrong; Google failed |
| s-03 | Welcome back (remembered) |
| s-04 | Locked; too fast; offline; server problem; "Checking…" |
| c-01 | Code: empty; ticked; wrong; used already |
| c-02 | Backup code; "9 left" |
| c-03 | Code step locked; took too long |
| n-01 | New password: empty; too short; too easy; temporary password run out |
| e-01 | Set-up 1: phone version; computer version |
| e-02 | Set-up 2: backup codes; tick missing |
| e-03 | Set-up 3; all set; start again |
| w-01 | Idle warning; 10-minute bar |
| w-02 | Cover: idle, password only; 8 hours, password and code |
| w-03 | Back at work with changes saved; role changed |
| w-04 | Signed out in another tab; signed out elsewhere |
| y-01 | You; Sign out choice; unsaved work |
| y-02 | Change password; new phone; new backup codes; sign out everywhere else |
| p-01 | Fresh code sheet over a People action; wrong code in it |
| p-02 | People lines; Reset code app confirm; "10 wrong passwords" on Today |
| h-01 | Need help? sheet |

---

## 10. Owner test script

Made-up people and codes. **Never type a real password in the mock.** Tap **Fill sample** instead. Phone first, then a computer, then dark.

| # | Do | Taps |
|---|---|---|
| 1 | Round 7 menu: **Start signed out**. Sign in as Asha: **Fill sample**, Sign in, **Fill sample**, Continue. Count the taps. Fine for every morning? | 4 |
| 2 | Again, this time tick **Remember this browser**. Is it clear what it does? | 5 |
| 3 | Menu: **60 minutes idle**. Read the warning and let it end (about 14 seconds), then sign in. Were you asked for a code? | 2 |
| 4 | Open a product, change its name, menu: **8 hours over**. Sign in with password and code. The **Remember** tick shows again. Is your change still there? | 5 |
| 5 | Menu: **Start signed out**, then **Wrong password**, three times. Is the help useful? | 3 |
| 6 | Menu: **Locked**. Do you know what to do? | 1 |
| 7 | Menu: **New person: Kiran**. Go through password, code app and backup codes. Would your staff manage alone? Afterwards you are Kiran, a Catalog Editor | 12 |
| 8 | **Reset sample data**, Role **Owner**, **Start signed out**, Fill sample, Sign in. Then **Use a backup code**, Fill sample, Continue. Try **Sign out everywhere else**, then **Set up a new phone** | - |
| 9 | **Reset sample data**, Role **Owner**, menu: **16 minutes pass**. People: give Ravi a new temporary password. A code is asked. Too much, or right? | 4 |
| 10 | **Reset sample data**, **Start signed out**, sign in with **Remember** ticked. You: look at every item. Then **Sign out and forget this browser** | 3 |
| 11 | Menu: **Signed out elsewhere**. Is the message clear without being alarming? | 1 |
| 12 | **Start signed out**, then **Need help?** Find what to do if you lose your phone | 1 |

Note anything you had to read twice. **Main cost:** morning = password and code; after a break = password. Today every return after 30 idle minutes needs both.

---

## 11. Mock build notes

- **Files:** `src/r7.js`, `src/r7.css` (tokens only, no hex), `src/walk-r7.mjs` (run from `walk.mjs` after r6). `build.mjs` inlines them after r6.
- **Shared scope.** State in `var R7S = {…}`; exports on `var R7 = {}` beside R6 in `app.js`. **Every new top-level name ends in 7.** Grep `app.js` and every `r*.js` before adding one. Put `R7S` in the Practice snapshot and reset.
- **Safety of the page itself.** It is a sign-in look-alike, so: a fixed line on every step, "Mock. Do not type a real password."; fields accept only the sample values and clear anything else; nothing typed is stored or sent; `autocomplete="off"` in the mock only, so no password manager offers a real one. The QR is a drawing marked SAMPLE that encodes nothing. The page stays private.
- **Samples:** password `sample-password`, code `123456`, wrong code `000000`, backup code `aaaaa-11111`. Emails `@example.com` only.
- **Fake clock.** One `now7` moved by the menu; timers never wait in real time. Times on screen come from it.
- **Reuse:** `.sheet`, `.form`, `.field`, `.btn`, `.stamp`, `.rule`, toasts, the Round 3 queue and `flush()`, `GATE5`, `STAFF`, the Round 5 People rows.
- **Replace:** the Round 3 `signedout` and `signin` sheets, `r4signed`, `r5signin` and the Round 6 "Sign in" all lead to one cover, `cover7`. The three "Sample only" items in the You sheet become real. Keep `R3S.signedOut` as the flag, since older walks use it; update their checks where the words change, and list each change in NOTES.
- **Round 7 menu:** Start signed out, New person: Kiran, Google on/off, Wrong password, Locked, Too fast, Code used already, Temporary password run out, 60 minutes idle, 10 minutes left, 8 hours over, Signed out in another tab, Signed out elsewhere, Role changed meanwhile, 10 wrong passwords for Ravi, Editors need a code on/off (D1), Fresh code on/off (D2).
- **Build in two parts of about 60 steps:** (A) steps before the admin: 3.0 to 3.4, 3.9, states, menu. (B) inside the admin: 3.5 to 3.8, 3.10, People lines, walk, shots, NOTES.

### Acceptance checks for the automated walk

Each in both modes and both frames:

1. Sign in, code and admin work by keyboard alone; focus is on the title or error after each step.
2. Right password alone never shows `.topbar`, `.bottombar` or `.rail`.
3. Ticked: idle, then password only. Not ticked: idle, then password and code.
4. After 8 hours a code is always asked, ticked or not. After an idle return the end time has **not** moved.
5. Tick is off at first, and absent for a backup code.
6. A used backup code is refused; the count drops by one. A used 6-digit code is refused.
7. Cover: no text of the page underneath can be found in the frame; focus stays inside; Escape does not close it.
8. A changed name survives idle and 8 hours, and saves once. A typed price survives but is **not** saved until tapped.
9. **Not Asha?** removes the kept work; Ravi never sees it.
10. Wrong, unknown and switched-off sign-ins give identical words.
11. Fresh code: asked at 16 minutes, not at 14; a remembered browser does not skip it; cancel changes nothing.
12. Forget this browser: the next sign-in shows the empty form and asks for a code.
13. Set-up cannot finish without the tick and a right code. On the phone frame **Open my code app** comes before the QR.
14. After the walk, browser storage holds no password, code, key or backup code.
15. Banned words absent; targets at least 44 px; no sideways scroll at 390; no hex in `r7.css`; same elements in light and dark; the mock warning is on every step.
16. All older walks still pass.

---

## 12. Server build notes (the mock cannot prove these)

**Mock or real?** The mock proves words, order, look and tap counts. Every rule below is proved only by server tests in Part 5, with an **Opus review**.

- **S1. One clock.** Add a fixed end time to `sessions`: the last code plus 8 hours. Cap `expiresAt` at it on create and update (today's hooks, `auth.ts:347-366`) and check it in `evaluateAccess`. Idle becomes 60 minutes. `proxy.ts` must not give the cookie a longer life than the end time.
- **S2. Remembered browsers.** A new table: person, hash of a random value, end time. The cookie is http-only, secure, same-site, sent only to where it is needed. At sign-in a valid record sets the code step as passed **with the old code's time**, so the end time carries over. Never extended. Deleted on password change or reset, role change, code app reset or replacement, switch-off, Forget, and Sign out everywhere else. Covers password and Google. Do not switch on the library's version (0.2).
- **S3. Role change** ends the person's sign-ins, in the same transaction. Refuse changing your own role.
- **S4. Locks.** A browser where this person has finished signing in gets a separate mark (90 days, grants nothing) and its own count of 10. Everyone else shares the person's count, as today. Unknown emails are counted by a keyed hash, never stored as typed, and lock with the same words.
- **S5. Fresh code.** Store when a code was last really typed, separately from S2. The server checks it inside each action's transaction and answers "code needed"; it never trusts the page. Applies to add person, change role, new temporary password, reset code app, switch on and off, and own password, phone and backup codes.
- **S6. Close unused library addresses.** `/list-sessions`, `/revoke-session`, `/revoke-sessions` and `/revoke-other-sessions` are missing from `DISABLED_PATHS` (`auth.ts:99-126`). They ask only for a session, not for the code step. Refuse them, and do "Sign out everywhere else" in our own service.
- **S7. Codes.** Store the last accepted time step and refuse it or older, under the existing row lock.
- **S8. Self-service.** A replacement code app stays pending beside the old one until its first code is right. Needs the password and a code or backup code. New backup codes need a fresh code. Each is written to History.
- **S9. Passwords.** Temporary ones end after 72 hours, on the server. New ones are checked against a short common-password list, the person's name and email, and shop words. No outside service.
- **S10. Ended sign-in.** Actions return "sign-in ended" instead of redirecting (`open-admin.ts:85-88`; Round 3, B4). The return address is checked against our own `/admin` paths, on the server.
- **S11. Idle.** The page reports real use at most every 5 minutes and never on a timer alone. The countdown comes from server times.
- **S12. History.** Add sign-out and its cause, refused access, set-up started and finished, browser remembered and forgotten, fresh code passed or failed, lock started (A10).
- **S13. Half signed in** ends after 15 minutes, 30 during set-up, and is not extended.
- **S14. Direct address (A8).** Production must refuse to start without `EDGE_SHARED_SECRET`; today it is optional (`packages/config/src/schema.ts:48`) and a missing value switches the check off (`server/edge-gate.ts`).
- **S15. Documents.** Replace the rules in ADR 0017 with a new ADR; update the runbook's sign-in, limits and resets parts, and the setup guide.
- **Tests:** every row of section 7; two tabs; two sign-ins at the same moment; each cause in S2 really asks for a code again; clock edges at 59, 60 and 61 minutes and at 8 hours; a deep link per role; a foreign return address.
- **Moving over:** everyone signs in once more after the release. Existing code apps and backup codes keep working.
- **Cost:** no new service. A few small tables and columns. Free tier holds.

**Not verified:** nothing here was run. Whether **Open my code app** opens the right app on every Android phone and iPhone; try it on real phones in Part 5. Whether Google sign-in is set up on staging or production, and whether production sets the edge secret. How `@better-auth/passkey` would work with our own checks.

---

## 13. What the owner must decide

| # | Question | Options | Recommendation | Cost if wrong |
|---|---|---|---|---|
| D1 | **Does a Catalog Editor (Meena) also need a code?** Today only a password | (a) Yes, like everyone. (b) Only if she chooses to. (c) No, as today | **(a).** She can change products, photos and stock, so a stolen password would be enough to spoil the shop. With a remembered browser it is about one code a day | Low. Each Editor needs a phone with a free app. You can relax it later |
| D2 | **Ask for a fresh code before powerful actions?** Only if the last code is over 15 minutes old | (a) For People changes and your own password, phone and backup codes. (b) Also for approving and publishing prices. (c) Never, as today | **(a).** Today someone holding your unlocked phone could add themselves as an Owner. Prices are different: they show in History and can be put right | Low. If (a) is too little, someone with your open phone could approve a wrong price. Look at it again before customers can pay |
| D3 | **Sign in with fingerprint or face?** | (a) Later, after the shop opens. (b) Now, in this part | **(a).** It is the most comfortable way and also free, but it adds a new package and new recovery steps to the most sensitive part, just before opening. These screens leave room for it | Low. You type a password and a code each morning for some weeks more |
| D4 | **If you lose your phone, how do you get back in?** | (a) Backup codes on paper, **and** a second Owner you fully trust. (b) Paper codes only, then the recovery command on your computer. (c) A reset by email | **(a).** A second Owner can let you back in within minutes. Email reset would make your mailbox a key to the shop | With (a), the second person can do everything you can, so choose carefully. With (b), losing both phone and paper locks you out until the command is run |

Decided by the agent (changeable on request): one clock, counted from the last code; the Remember tick is off at first; a cover hides the page when sign-in ends; prices and approvals are never sent by themselves after signing in again; one vague message for "signed out elsewhere"; temporary passwords last 3 days; a **Show** button in place of typing a new password twice; you can move to a new phone yourself with your password and a code.
