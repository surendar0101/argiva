// Round 7 click path, parts A (before the admin) and B (inside it). Run by walk.mjs after r6walk, once per mode and frame.
import { readFileSync } from 'node:fs';

export async function r7walk({ pg, f, frame, tag, ok, shot }) {
  const phone = frame === 'phone';
  const ev = (fn, a) => pg.evaluate(fn, a);
  const st = async (k) => { await ev((key) => document.querySelector('[data-r7state="' + key + '"]').click(), k); };
  const reset = async () => { await pg.locator('#go-reset').click(); await f.locator('.r5needs:not(.skel)').waitFor(); };
  const net = (n) => pg.locator('#n-' + n).check({ force: true });
  const txt = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
  const panel = () => txt(f.locator('.r7panel'));
  const h1 = () => txt(f.locator('.r7h'));
  const box = () => txt(f.locator('.r7err'));
  const btn = (name) => f.getByRole('button', { name, exact: true });
  const main = () => f.locator('.r7panel [data-act="r7-go"]');
  const fld = (n) => f.locator(`[data-r7f="${n}"]`);
  const fill = () => btn('Fill sample').click();
  const chrome = () => f.locator('.topbar, .bottombar, .rail').count();
  const focused = () => ev((fr) => { const e = document.activeElement; if (!e || !e.closest(`[data-frame="${fr}"]`)) return 'outside'; return e.matches('.r7h') ? 'title' : e.matches('.r7err') ? 'error' : e.dataset.r7f ? 'field:' + e.dataset.r7f : e.tagName === 'MAIN' ? 'main' : e.textContent.trim().slice(0, 30); }, frame);
  const banned = /\b(authenticator|session|2FA|MFA|TOTP|token|expired|trusted device|enrol\w*|credentials)\b/i;
  /* every auth screen: warning, no admin chrome, banned words, targets, sideways scroll */
  const check = async (id) => {
    const t = await panel();
    ok(t.startsWith('Mock. Do not type a real password.'), `${tag} r7 ${id} mock warning`);
    ok(await chrome() === 0, `${tag} r7 ${id} no menu or top bar`);
    ok(!banned.test(t.replace('Google Authenticator', '')), `${tag} r7 ${id} no banned words: ${(t.match(banned) || [''])[0]}`);
    ok(!t.includes('—'), `${tag} r7 ${id} no em dash`);
    const small = await f.evaluate((fr) => [...fr.querySelectorAll('.r7panel button, .r7panel summary, .r7panel label.chk, .r7panel input.field')].filter((e) => e.getClientRects().length).filter((e) => e.offsetWidth < 44 || e.offsetHeight < 44).map((e) => e.textContent.trim().slice(0, 20) + e.className));
    ok(small.length === 0, `${tag} r7 ${id} targets >= 44px ${JSON.stringify(small.slice(0, 4))}`);
    ok(await f.locator('.content').evaluate((e) => e.scrollWidth <= e.clientWidth), `${tag} r7 ${id} no sideways scroll`);
    ok(await f.evaluate((fr) => [...fr.querySelectorAll('.r7panel input')].filter((i) => i.type !== 'checkbox').every((i) => i.autocomplete === 'off' && parseFloat(getComputedStyle(i).fontSize) >= 16)), `${tag} r7 ${id} fields: autocomplete off, 16px or more`);
  };
  const see = async (id) => { await check(id); await shot('r7-' + id); };
  const key = async (name) => { await btn(name).focus(); await pg.keyboard.press('Enter'); };

  // ============ s-01, c-01: sign in by keyboard alone ============
  await reset(); await st('out');
  ok(await h1() === 'Sign in' && await chrome() === 0, `${tag} r7 s-01 sign-in only`); await see('s-01');
  ok(await f.locator('.r7or').count() === 0, `${tag} r7 s-01 no Google unless set up`);
  await main().click(); ok((await panel()).includes('Enter your email.') && await focused() === 'field:email', `${tag} r7 empty email on the field`);
  await fld('email').pressSequentially('asha@example.com'); await main().click(); ok((await panel()).includes('Enter your password.') && await focused() === 'field:pw', `${tag} r7 empty password on the field`); await see('s-01-empty');
  await fld('pw').fill('MyRealPassword1!'); ok(await fld('pw').inputValue() === '' && (await panel()).includes('Only sample values work here.'), `${tag} r7 a password that is not a sample is cleared`);
  await fld('email').fill('someone@gmail.com'); ok(await fld('email').inputValue() === '', `${tag} r7 an address that is not a sample is cleared`); await fld('email').fill('asha@example.com');
  await fld('pw').fill('sample-password'); ok(!(await panel()).includes('Enter your password.'), `${tag} r7 the empty-field line goes once typed`); await btn('Show password').click(); ok(await fld('pw').getAttribute('type') === 'text' && await fld('pw').inputValue() === 'sample-password', `${tag} r7 Show shows the password and keeps it`); await see('s-01-shown');
  await fld('pw').focus(); await pg.keyboard.press('Enter');
  ok(await h1() === 'Enter your 6-digit code' && await focused() === 'title', `${tag} r7 Enter signs in, focus on the title (${await focused()})`);
  ok(await chrome() === 0, `${tag} r7 a right password alone shows no menu`);
  ok(!(await f.locator('[data-r7tick]').isChecked()), `${tag} r7 the Remember tick is off at first`);
  ok((await panel()).includes('Remember this browser until 17:02.'), `${tag} r7 the tick names the time`); await see('c-01');
  await fld('code').fill('000000'); await fld('code').press('Enter'); ok((await box()) === 'That code is not right. Wait for the next one and try again.' && await focused() === 'error' && await fld('code').getAttribute('aria-invalid') === 'true', `${tag} r7 c-01 wrong code`); await see('c-01-wrong');
  await st('used'); ok((await box()) === 'That code was used already. Wait for the next one.', `${tag} r7 c-01 used already`); await see('c-01-used');
  await fld('code').fill('123 456'); ok(await fld('code').inputValue() === '123 456', `${tag} r7 spaces in a code are fine`);
  await f.locator('[data-r7tick]').check(); await see('c-01-ticked');
  ok(await f.locator('label.r7chk').evaluate((l) => l.querySelector('input').getBoundingClientRect().right <= l.querySelector('span').getBoundingClientRect().left), `${tag} r7 the tick box sits beside its words`);
  await fld('code').press('Enter');
  ok(await chrome() > 0 && await focused() === 'main' && await f.locator('.r7panel').count() === 0, `${tag} r7 the code opens the admin, focus on the page (${await focused()})`);

  // ============ s-03: remembered ============
  await st('out'); ok(await h1() === 'Welcome back, Asha' && await fld('email').count() === 0, `${tag} r7 s-03 welcome back, password only`); await see('s-03');
  await fill(); await main().click(); ok(await chrome() > 0 && await f.locator('.r7panel').count() === 0, `${tag} r7 remembered: the password is enough`);
  ok(await ev(() => window.__mock.S.r7.end) === 17 * 60 + 2, `${tag} r7 the end time has not moved`);
  await st('out'); await btn('Not Asha?').click(); ok(await h1() === 'Sign in' && await fld('email').inputValue() === '', `${tag} r7 Not Asha: empty form`);
  await fill(); await main().click(); ok(await h1() === 'Enter your 6-digit code', `${tag} r7 after forgetting, a code is asked`);
  await btn('Sign out').click(); ok(await h1() === 'Sign in', `${tag} r7 Sign out on the code step`);

  // ============ s-02, s-04: wrong, locked, help ============
  await reset(); await st('out');
  const tryAs = async (email) => { await fld('email').fill(email); await fld('pw').fill('sample-password'); await main().click(); return box(); };
  const unknown = await tryAs('nobody@example.com');
  ok(unknown === 'That email or password is not right.' && await fld('email').inputValue() === 'nobody@example.com' && await fld('pw').inputValue() === '' && await focused() === 'error', `${tag} r7 s-02 wrong: email stays, password cleared`); await see('s-02');
  const off = await tryAs('suresh@example.com');
  await fld('email').fill('asha@example.com'); await fld('pw').fill('sample-pass'); await main().click(); const wrong = await box();
  ok(off === unknown && wrong.startsWith(unknown), `${tag} r7 unknown, switched off and wrong give the same words`);
  ok(wrong === unknown + ' Still not working? Ask the Owner to check your account.', `${tag} r7 s-02 help line after 3 wrong`); await see('s-02-three');
  await st('gfail'); ok((await box()) === 'Google sign-in did not work. Use your email and password.' && await btn('Sign in with Google').count() === 1, `${tag} r7 s-02 Google failed`); await see('s-02-google');
  await st('google'); ok(await f.locator('.r7or').count() === 0, `${tag} r7 Google off`);
  await st('google'); await st('out'); await see('s-01-google'); await btn('Sign in with Google').click(); ok(await h1() === 'Enter your 6-digit code', `${tag} r7 Google still needs the code`); await st('google');
  await fill(); await main().click(); /* switching Google goes back to Sign in: walk to the code step again */
  await st('locked'); ok((await box()) === 'Too many wrong tries. Try again at 9:17. Need to get in sooner? Ask the Owner.' && await main().getAttribute('aria-disabled') === 'true' && await h1() === 'Enter your 6-digit code', `${tag} r7 c-03 code step locked: ${await box()}`); await see('c-03-locked');
  await st('out'); await st('locked'); ok((await box()).includes('Try again at 9:17.') && await main().getAttribute('aria-disabled') === 'true', `${tag} r7 s-04 locked, button off`); await see('s-04-locked');
  await st('out'); await st('fast'); ok((await box()) === 'Too many tries. Wait a minute.', `${tag} r7 s-04 too fast`); await see('s-04-fast');
  await st('out'); await st('server'); ok((await box()) === 'Sign-in is not working right now. Try again shortly.', `${tag} r7 s-04 server problem`); await see('s-04-server');
  await st('out'); await net('offline'); ok((await panel()).includes('No connection. Nothing was sent.') && await main().getAttribute('aria-disabled') === 'true', `${tag} r7 s-04 offline`); await see('s-04-offline');
  await net('online'); ok(await main().getAttribute('aria-disabled') === null, `${tag} r7 the button returns when online`);
  await net('slow'); await fill(); await main().click(); ok((await txt(main())) === 'Checking…' && await main().getAttribute('aria-disabled') === 'true', `${tag} r7 s-04 Checking…`); await see('s-04-checking');
  await f.locator('[data-act="r7-go"]', { hasText: 'Still checking…' }).waitFor({ timeout: 5000 }); ok(true, `${tag} r7 Still checking…`);
  await f.locator('.r7h', { hasText: '6-digit code' }).waitFor({ timeout: 5000 }); await net('online');
  await st('codewait'); ok(await h1() === 'Sign in' && (await panel()).includes('That took a while. Sign in again.'), `${tag} r7 c-03 took too long`); await see('c-03-late');

  // ============ c-02: backup code ============
  await reset(); await st('out'); await fill(); await main().click(); await btn('Use a backup code').click();
  ok(await h1() === 'Enter a backup code' && await focused() === 'title' && await f.locator('[data-r7tick]').count() === 0, `${tag} r7 c-02 backup code, no Remember tick`); await see('c-02');
  await fill(); await main().click(); ok(await h1() === 'Signed in with a backup code. 9 left.' && await btn('Set up a new phone').count() === 1 && await btn('Later').count() === 1, `${tag} r7 c-02 9 left`); await see('c-02-left');
  await btn('Later').click(); ok(await chrome() > 0, `${tag} r7 Later opens the admin`);
  await st('out'); await fill(); await main().click(); await btn('Use a backup code').click(); await fld('backup').fill('aaaaa-11111'); await main().click();
  ok((await box()) === 'That backup code was used already. Use another one.', `${tag} r7 a used backup code is refused`);
  await fill(); await main().click(); ok((await h1()).includes('8 left.'), `${tag} r7 the count drops by one`);
  await btn('Set up a new phone').click(); ok(await h1() === 'Set up your code app', `${tag} r7 Set up a new phone asks for the password`);

  // ============ n-01, e-01 to e-03: a new person ============
  await reset(); await st('kiran'); await fill(); await main().click();
  ok(await h1() === 'Choose your own password' && await focused() === 'title' && await chrome() === 0, `${tag} r7 n-01 new password first`); await see('n-01');
  await main().click(); ok((await panel()).includes('Enter the temporary password.'), `${tag} r7 n-01 empty`); await see('n-01-empty');
  const np = async (old, nw) => { await fld('pw').fill(old); await fld('newpw').fill(nw); await main().click(); return box(); };
  ok(await np('sample-password', 'sample') === 'Use at least 12 characters.', `${tag} r7 n-01 too short`); await see('n-01-short');
  ok(await np('sample-password', 'password1234') === 'Too easy to guess. Try something longer.', `${tag} r7 n-01 too easy`); await see('n-01-easy');
  ok(await np('sample-password', 'sample-password') === 'Use a different password from the temporary one.', `${tag} r7 n-01 same as temporary`);
  ok(await np('sample', 'sample-new-words') === 'That temporary password is not right.', `${tag} r7 n-01 temporary not right`);
  await st('tempold'); ok(await np('sample', 'sample-new-words') === 'That temporary password is not right.', `${tag} r7 run out is not said before the right password`);
  ok(await np('sample-password', 'sample-new-words') === 'This temporary password has run out. Ask the Owner for a new one.', `${tag} r7 n-01 run out`); await see('n-01-old');
  await st('kiran'); await fill(); await main().click(); await fill(); await main().click();
  ok(await h1() === 'Set up your code app' && await focused() === 'title', `${tag} r7 set-up asks for the password`); await see('e-00');
  await fill(); await main().click();
  ok(await h1() === 'Add ARGIVA to your code app' && (await panel()).includes('Step 1 of 3') && await f.locator('.r7key').count() === 1, `${tag} r7 e-01 step 1`); await see('e-01');
  if (phone) {
    ok(await f.locator('.r7panel').evaluate((e) => { const h = e.innerHTML; return h.indexOf('Open my code app') > -1 && h.indexOf('Open my code app') < h.indexOf('r7qr'); }) && !(await f.locator('.r7qr').isVisible()), `${tag} r7 e-01 phone: Open my code app comes before the picture`);
    await f.locator('summary', { hasText: 'Using another device?' }).click(); ok(await f.locator('.r7qr').isVisible(), `${tag} r7 e-01 the picture is under "Using another device?"`);
  } else {
    ok(await f.locator('.r7qr').isVisible() && !(await f.locator('.r7key').isVisible()), `${tag} r7 e-01 computer: the picture first`);
    await f.locator('summary', { hasText: 'Can’t scan? Type this key' }).click(); ok(await f.locator('.r7key').isVisible(), `${tag} r7 e-01 the key is there as text`);
  }
  ok((await txt(f.locator('.r7qr'))) === 'SAMPLE' && await f.locator('.r7qr svg rect').evaluate((e) => getComputedStyle(e).fill) === 'rgb(255, 255, 255)', `${tag} r7 the picture is marked SAMPLE, black on white`); await see('e-01-open');
  await btn('Back').click(); ok(await h1() === 'Set up your code app', `${tag} r7 Back from step 1`); await fill(); await main().click(); await main().click();
  ok(await h1() === 'Save your backup codes' && await f.locator('.r7codes li').count() === 10, `${tag} r7 e-02 ten codes`); await see('e-02');
  await btn('Copy').click(); ok((await txt(f.locator('.toast'))) === 'Mock: nothing was copied.', `${tag} r7 Copy copies nothing`);
  await main().click(); ok((await box()) === 'Tick the box when you have saved your codes.' && await h1() === 'Save your backup codes', `${tag} r7 e-02 cannot go on without the tick`); await see('e-02-tick');
  await f.locator('[data-r7saved]').check(); await main().click();
  ok(await f.locator('.toast').count() === 0, `${tag} r7 an old message does not follow to the next step`);
  ok(await h1() === 'Type the code your app shows' && await focused() === 'title', `${tag} r7 e-03 step 3`); await see('e-03');
  await main().click(); ok((await panel()).includes('Enter the 6-digit code.') && await chrome() === 0, `${tag} r7 e-03 cannot finish without a code`);
  await fld('code').fill('000000'); await main().click(); ok((await box()).startsWith('That code is not right.'), `${tag} r7 e-03 wrong code does not finish`);
  await fill(); await main().click(); ok(await h1() === 'All set.' && !(await f.locator('[data-r7tick]').isChecked()) && await chrome() === 0, `${tag} r7 e-03 all set, tick off`); await see('e-03-done');
  await btn('Open the admin').focus(); await pg.keyboard.press('Enter'); ok(await chrome() > 0 && await ev(() => window.__mock.S.role) === 'editor', `${tag} r7 Open the admin, as Kiran`);
  await st('half'); ok((await panel()).includes('Start again: the old ARGIVA entry in your code app will not work. Delete it.'), `${tag} r7 e-03 start again`); await see('e-03-again');

  // ============ D1, page asked for, help ============
  await reset(); await pg.locator('#r-editor').check({ force: true }); await st('edcode'); await st('out'); await fill(); await main().click(); ok(await chrome() > 0, `${tag} r7 D1 off: an Editor needs only the password`);
  await st('edcode'); await st('out'); await fill(); await main().click(); ok(await h1() === 'Enter your 6-digit code', `${tag} r7 D1 on: an Editor needs a code`);
  await reset(); await ev((fr) => document.querySelector(`[data-frame="${fr}"] ${fr === 'phone' ? '.nav-btn' : '.rail-btn'}[data-arg="products"]`).click(), frame);
  await st('out'); await fill(); await main().click(); await fill(); await key('Continue'); await f.locator('h1', { hasText: 'Products' }).waitFor(); ok(true, `${tag} r7 after sign-in, the page asked for`);
  await st('out'); await btn('Need help?').click(); const sh = f.locator('.sheet');
  ok((await txt(sh)).includes('Lost my phone') && (await txt(sh)).includes('Do not type a real password.') && (await sh.locator('dt').count()) === 5, `${tag} r7 h-01 help sheet`); await shot('r7-h-01');
  await pg.keyboard.press('Escape'); ok(await f.locator('.sheet').count() === 0 && await focused() === 'Need help?', `${tag} r7 Escape closes help, focus back (${await focused()})`);

  // ============ nothing kept, no hex ============
  const kept = await ev(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, window.__mock.S.r7]));
  ok(!/sample-password|sample-new|123456|aaaaa|SAMP LE00/.test(kept), `${tag} r7 storage and state hold no password, code, key or backup code: ${kept.slice(0, 200)}`);
  ok(!/#[0-9a-fA-F]{3,8}\b/.test(readFileSync(new URL('./r7.css', import.meta.url), 'utf8')), `${tag} r7 no hex in r7.css`);
  // ============ part B: helpers ============
  const sheet = () => f.locator('.sheet');
  const s7 = (k) => ev((key) => window.__mock.S.r7[key], k);
  const nav = (n) => ev(([fr, n]) => document.querySelector(`[data-frame="${fr}"] ${fr === 'phone' ? '.nav-btn' : '.rail-btn'}[data-arg="${n}"]`).click(), [frame, n]);
  const act = (a, arg) => f.locator(`[data-act="${a}"]` + (arg ? `[data-arg="${arg}"]` : '')).first().click();
  const toast = async (t) => { await f.locator('.toast', { hasText: t }).waitFor({ timeout: 6000 }); return true; };
  const cover = () => f.locator('.r7cover');
  const go = () => f.locator('[data-act="r7-cgo"]').click();
  const enterCover = async () => { await fill(); await go(); };
  const openName = async () => { await nav('products'); await f.locator('[data-act="product"][data-arg="ANK-0142"]').first().click(); await f.locator('[data-fid="pg-name"]').waitFor(); };
  const prod = () => ev(() => { const p = window.__mock.S.products.find((x) => x.code === 'ANK-0142'); return { name: p.name, ver: p.ver, price: p.price, sizes: JSON.stringify(p.sizes && p.sizes.map((r) => r.price)) }; });
  /* type and sign out in one go, so the 800 ms autosave cannot run first */
  const typeThen = (sel, val, states) => ev(([fr, sel, val, states]) => { const e = document.querySelector(`[data-frame="${fr}"] ${sel}`); e.focus(); e.value = val; e.dispatchEvent(new Event('input', { bubbles: true })); states.forEach((k) => document.querySelector('[data-r7state="' + k + '"]').click()); }, [frame, sel, val, states]);
  const coverCheck = async (id) => {
    const t = await txt(cover());
    ok(t.startsWith('Mock. Do not type a real password.'), `${tag} r7 ${id} mock warning`);
    ok(await chrome() === 0 && await f.locator('.sheet, .toast, .pick, [data-fid^="pg-"]').count() === 0, `${tag} r7 ${id} nothing of the page is drawn`);
    ok(!banned.test(t) && !t.includes('—'), `${tag} r7 ${id} words`);
    const small = await f.evaluate((fr) => [...fr.querySelectorAll('.r7cover button, .r7cover input:not([type=checkbox]), .r7cover label.chk, .r7cover summary')].filter((e) => e.getClientRects().length && (e.offsetWidth < 44 || e.offsetHeight < 44)).map((e) => e.className + e.textContent.slice(0, 20)));
    ok(small.length === 0, `${tag} r7 ${id} targets >= 44px ${JSON.stringify(small)}`);
    ok(await f.locator('.content').evaluate((e) => e.scrollWidth <= e.clientWidth), `${tag} r7 ${id} no sideways scroll`);
  };
  const sheetCheck = async (id) => {
    const small = await f.evaluate((fr) => [...fr.querySelectorAll('.sheet button, .sheet input')].filter((e) => e.getClientRects().length && (e.offsetWidth < 44 || e.offsetHeight < 44)).map((e) => e.className + e.textContent.slice(0, 20)));
    ok(small.length === 0, `${tag} r7 ${id} targets >= 44px ${JSON.stringify(small)}`);
    ok(await sheet().locator('.sheet-body').evaluate((e) => e.scrollWidth <= e.clientWidth), `${tag} r7 ${id} no sideways scroll`);
    const t = await txt(sheet()); ok(!banned.test(t) && !t.includes('—'), `${tag} r7 ${id} words`);
    if (await sheet().locator('input[data-r7f]').count()) ok(t.includes('Mock. Do not type a real password.'), `${tag} r7 ${id} mock warning`);
  };

  // ============ w-01, w-02: idle, remembered or not; the end time ============
  await reset(); await pg.locator('#r-owner').check({ force: true });
  await reset(); await st('out'); await fill(); await main().click(); await f.locator('[data-r7tick]').check(); await fill(); await main().click();
  await openName(); const before = await prod();
  await st('idle'); ok((await txt(sheet())).includes('Still there?') && (await txt(sheet())).includes('Signing out in 2:00.') && await btn('Stay signed in').count() === 1 && await btn('Sign out now').count() === 1, `${tag} r7 w-01 idle warning`); await sheetCheck('w-01'); await shot('r7-w-01');
  await btn('Stay signed in').click(); ok(await sheet().count() === 0 && await cover().count() === 0, `${tag} r7 Stay signed in`);
  await st('idle'); await f.locator('.sheet', { hasText: '0:30' }).waitFor({ timeout: 12000 }); await cover().waitFor({ timeout: 10000 }); ok(true, `${tag} r7 w-01 the countdown ends in the cover`);
  let t = await txt(cover()); ok(t.includes('Signed out after 60 minutes without use.') && await fld('code').count() === 0 && t.includes('Not Asha?'), `${tag} r7 w-02 ticked: idle asks the password only`); await coverCheck('w-02-idle'); await shot('r7-w-02-idle');
  ok(!(await txt(f)).includes('Toe ring') && !(await f.evaluate((e) => e.textContent.includes('ANK-0142'))), `${tag} r7 cover: no text of the page underneath`);
  ok(await focused() === 'title', `${tag} r7 cover takes focus (${await focused()})`);
  const inside = []; for (let i = 0; i < 9; i++) { await pg.keyboard.press(i < 6 ? 'Tab' : 'Shift+Tab'); inside.push(await ev((fr) => !!document.activeElement.closest(`[data-frame="${fr}"] .r7cover`), frame)); }
  ok(inside.every(Boolean), `${tag} r7 cover: focus stays inside ${JSON.stringify(inside)}`);
  await pg.keyboard.press('Escape'); ok(await cover().count() === 1, `${tag} r7 cover: Escape does not close it`);
  const endWas = await s7('end'); await enterCover(); ok(await cover().count() === 0 && await f.locator('[data-fid="pg-name"]').count() === 1, `${tag} r7 back on the same page`);
  ok(await s7('end') === endWas && endWas === 17 * 60 + 2, `${tag} r7 after an idle return the end time has not moved`);
  ok((await prod()).ver === before.ver, `${tag} r7 nothing saved by signing in`);
  await reset(); await st('out'); await fill(); await main().click(); await fill(); await main().click(); await st('idle'); await st('idle');
  ok(await fld('code').count() === 1, `${tag} r7 not ticked: idle asks password and code`);
  await fld('pw').fill('sample-password'); await fld('code').fill('000000'); await go(); ok((await box()).startsWith('That code is not right.'), `${tag} r7 cover: wrong code`);
  await enterCover(); ok(await cover().count() === 0 && await s7('end') > 17 * 60 + 2, `${tag} r7 not ticked: a new 8 hours`);

  // ============ 10 minutes left ============
  await reset(); await st('ten'); ok((await txt(f.locator('.r7bar'))) === 'Your sign-in ends at 17:02. Finish what you are doing.', `${tag} r7 w-01 10-minute bar`); await shot('r7-w-01-bar');

  // ============ kept work: a name saves once, a price waits; 8 hours always asks a code ============
  for (const [kind, ticked] of [['idle', true], ['over', true], ['over', false]]) {
    await reset(); await st('out'); await fill(); await main().click(); if (ticked) await f.locator('[data-r7tick]').check(); await fill(); await main().click(); await openName();
    const p0 = await prod();
    await typeThen('[data-fid="pg-name"]', 'Kept name', kind === 'idle' ? ['idle', 'idle'] : ['over']);
    t = await txt(cover()); ok(t.includes('Your 1 change is kept.') && (kind === 'over' ? t.includes('Your 8 hours are over.') && await fld('code').count() === 1 : await fld('code').count() === 0), `${tag} r7 ${kind}${ticked ? ' ticked' : ''}: cover keeps the name, code ${kind === 'over' ? 'asked' : 'not asked'}: ${t.slice(0, 160)}`);
    if (kind === 'over' && ticked) { await coverCheck('w-02-over'); await shot('r7-w-02-over'); }
    await enterCover(); await toast('1 change saved.'); await pg.waitForTimeout(1500);
    const p1 = await prod(); ok(p1.name === 'Kept name' && p1.ver === p0.ver + 1 && await f.locator('[data-fid="pg-name"]').inputValue() === 'Kept name', `${tag} r7 ${kind}: the name saved once ${p0.ver} -> ${p1.ver}`);
    if (kind === 'over' && ticked) await shot('r7-w-03');
  }
  for (const kind of ['idle', 'over']) {
    await reset(); await openName(); const price = f.locator('[data-fid^="pg-price-"]').first(), sel = '[data-fid="' + await price.getAttribute('data-fid') + '"]', p0 = await prod();
    await typeThen(sel, '4321', kind === 'idle' ? ['idle', 'idle'] : ['over']); await enterCover(); await pg.waitForTimeout(1500);
    const p1 = await prod(); ok(await f.locator(sel).inputValue() === '4321' && p1.sizes === p0.sizes && p1.price === p0.price && p1.ver === p0.ver, `${tag} r7 ${kind}: a typed price is kept and not saved`);
    await f.locator('[data-act="saveprice"]').first().click(); await pg.waitForTimeout(1500); const p2 = await prod(); ok(p2.sizes !== p0.sizes || p2.price !== p0.price, `${tag} r7 ${kind}: it saves when tapped`);
  }

  // ============ Not Asha? ============
  await reset(); await openName(); const n0 = (await prod()).name; await typeThen('[data-fid="pg-name"]', 'Only for Asha', ['over']);
  await btn('Not Asha?').click(); ok((await txt(cover())).includes('Asha’s 1 change will be removed.') && !(await txt(cover())).includes('is kept'), `${tag} r7 Not Asha says what is removed`); await shot('r7-w-02-notme');
  await btn('Stay').click(); ok((await txt(cover())).includes('Your 1 change is kept.'), `${tag} r7 Stay keeps it`);
  await btn('Not Asha?').click(); await btn('Remove and continue').click(); ok(await h1() === 'Sign in' && await fld('email').inputValue() === '', `${tag} r7 Not Asha: the empty sign-in`);
  await fld('email').fill('ravi@example.com'); await fld('pw').fill('sample-password'); await main().click(); await fill(); await main().click(); await pg.waitForTimeout(1200);
  ok((await prod()).name === n0 && await chrome() > 0 && !(await f.evaluate((e) => e.textContent.includes('Only for Asha'))), `${tag} r7 Ravi never sees the kept work`);
  await openName(); ok(await f.locator('[data-fid="pg-name"]').inputValue() === n0, `${tag} r7 Ravi sees the old name`);

  // ============ w-04, w-03: other tab, elsewhere, role changed ============
  await reset(); await openName(); await typeThen('[data-fid="pg-name"]', 'Gone', ['tab']);
  t = await txt(cover()); ok(t.includes('You signed out in another tab.') && !t.includes('kept'), `${tag} r7 w-04 other tab: kept work removed`); await coverCheck('w-04-tab'); await shot('r7-w-04-tab');
  ok((await prod()).name === n0, `${tag} r7 w-04 the typing is gone`);
  await reset(); await st('elsewhere'); ok((await txt(cover())).includes('You were signed out. Your password or access may have changed. Sign in again, or ask the Owner.') && await fld('code').count() === 1, `${tag} r7 w-04 signed out elsewhere`); await shot('r7-w-04-else'); await enterCover();
  await openName(); await typeThen('[data-fid="pg-name"]', 'Role text', ['role']); await enterCover();
  t = await txt(sheet()); ok(t.includes('You can’t change this any more') && t.includes('Role text') && await btn('Copy my text').count() === 1 && (await prod()).name === n0, `${tag} r7 w-03 role changed: not saved, copy offered`); await sheetCheck('w-03'); await shot('r7-w-03-role');
  await btn('Copy my text').click(); ok(await toast('Mock: nothing was copied.'), `${tag} r7 Copy my text`);

  // ============ y-01, y-02: You ============
  await reset(); await st('out'); await fill(); await main().click(); await f.locator('[data-r7tick]').check(); await fill(); await main().click();
  const you = async () => { if (phone) { await act('nav', 'more'); await act('menu', 'you'); } else await act('nav', 'you'); await sheet().waitFor(); };
  await you(); t = await txt(sheet()); ok(t.includes('Signed in until 17:02') && t.includes('This browser is remembered') && t.includes('10 left') && t.includes('Also signed in: 2 other browsers.') && !t.includes('Sample only'), `${tag} r7 y-01 You: ${t}`); await sheetCheck('y-01'); await shot('r7-y-01');
  await act('r7-signout'); ok(await btn('Sign out').count() >= 1 && await btn('Sign out and forget this browser').count() === 1, `${tag} r7 y-01 sign-out choice`); await sheetCheck('y-01-choice'); await shot('r7-y-01-choice');
  await f.locator('.sheet-head [aria-label="Close"]').click();
  await you(); await act('r7-pw'); ok(await f.locator('.sheet [data-r7f="pw"]').count() === 1, `${tag} r7 y-02 no code asked just after sign-in`); await sheetCheck('y-02-pw'); await shot('r7-y-02-pw');
  await f.locator('.sheet [data-r7f="pw"]').fill('sample-password'); await f.locator('.sheet [data-r7f="newpw"]').fill('password1234'); await act('r7-sheetgo'); ok((await txt(sheet())).includes('Too easy to guess.'), `${tag} r7 y-02 too easy`);
  await sheet().getByRole('button', { name: 'Fill sample' }).click(); await act('r7-sheetgo'); ok(await toast('Done. You are signed out everywhere else.') && await s7('remember') === null, `${tag} r7 y-02 password changed`);
  await you(); ok((await txt(sheet())).includes('No other browser is signed in.'), `${tag} r7 y-02 others gone`);
  await act('r7-phone'); ok((await txt(sheet())).includes('Your old code app works until the last step.'), `${tag} r7 y-02 new phone`); await sheetCheck('y-02-phone'); await shot('r7-y-02-phone');
  await sheet().getByRole('button', { name: 'Fill sample' }).click(); await act('r7-sheetgo'); ok((await panel()).includes('Step 1 of 3') && await btn('Cancel, keep the old app').count() === 1, `${tag} r7 y-02 new phone goes to step 1`);
  await main().click(); await f.locator('[data-r7saved]').check(); await main().click(); await fill(); await main().click(); await btn('Open the admin').click(); ok(await chrome() > 0 && await s7('end') === 17 * 60 + 2, `${tag} r7 y-02 new phone does not lengthen the 8 hours`);
  await you(); await act('r7-codes'); ok((await txt(sheet())).includes('You have 10 left. New codes stop the old ones, also on paper.') && await sheet().locator('li').count() === 0, `${tag} r7 y-02 a tap on New backup codes asks first`); await sheetCheck('y-02-codes-ask'); await shot('r7-y-02-codes-ask'); await btn('Make new codes').click(); ok((await txt(sheet())).includes('Your old backup codes no longer work.') && await sheet().locator('li').count() === 10, `${tag} r7 y-02 new backup codes`); await sheetCheck('y-02-codes'); await shot('r7-y-02-codes'); await btn('Done').click();
  await reset(); await you(); await act('r7-others'); ok((await txt(sheet())).includes('Also signed in: 2 other browsers.'), `${tag} r7 y-02 sign out everywhere else`); await sheetCheck('y-02-others'); await shot('r7-y-02-others'); await btn('Sign them out').click(); ok(await toast('Signed out everywhere else.'), `${tag} r7 y-02 done`);
  await reset(); await openName(); await net('offline'); await f.locator('[data-fid="pg-name"]').fill('Not sent yet'); await pg.waitForTimeout(1200); await you(); await act('r7-signout');
  ok((await txt(sheet())).includes('1 change is not saved. Signing out removes it.') && await btn('Stay').count() === 1, `${tag} r7 y-01 unsaved work`); await shot('r7-y-01-unsaved'); await btn('Stay').click(); ok(await f.locator('[data-fid="pg-name"]').inputValue() === 'Not sent yet' && await chrome() > 0, `${tag} r7 Stay keeps the typing`); await net('online');

  // ============ forget this browser; Back; two tabs ============
  await reset(); await st('out'); await fill(); await main().click(); await f.locator('[data-r7tick]').check(); await fill(); await main().click();
  await you(); await act('r7-signout'); await btn('Sign out and forget this browser').click();
  ok(await h1() === 'Sign in' && await fld('email').inputValue() === '' && await chrome() === 0, `${tag} r7 forget: the empty form`);
  await pg.goBack().catch(() => {}); await pg.waitForTimeout(200); ok(await h1() === 'Sign in' && await chrome() === 0, `${tag} r7 Back after sign-out stays on sign-in`);
  const other = phone ? 'computer' : 'phone', o = pg.locator(`[data-frame="${other}"]`);
  if (await o.isVisible()) { ok((await txt(o)).includes('You signed out in another tab.') && await o.locator('.topbar, .rail').count() === 0, `${tag} r7 two tabs: the other one is covered`); }
  await fill(); await main().click(); ok(await h1() === 'Enter your 6-digit code', `${tag} r7 after forgetting, a code is asked`); await fill(); await main().click();
  ok(await o.locator('.r7panel').count() === 0 && await o.locator('.topbar, .rail').count() > 0, `${tag} r7 two tabs: signing in uncovers the other`);
  await reset(); await you(); await act('r7-signout'); ok(await h1() === 'Sign in', `${tag} r7 not remembered, nothing unsaved: signed out at once`);

  // ============ p-01: fresh code ============
  await reset(); await pg.locator('#r-owner').check({ force: true });
  const people = async () => { if (phone) { await act('nav', 'more'); await act('menu', 'staff'); } else await act('nav', 'staff'); await f.locator('.r5person').first().waitFor(); };
  const askReset = async () => { await f.locator('[data-act="r5-person"][data-arg="ravi"]').click(); await f.locator('[data-act="r5-pdo"][data-arg="reset"]').click(); await f.locator('[data-act="r5-presetok"]').click(); };
  const asked = async () => (await txt(sheet())).includes('Enter a code to continue');
  await reset(); await people(); await ev(() => { window.__mock.S.r7.now += 14; }); await askReset(); await f.locator('[data-pw5]').waitFor(); ok(!(await asked()), `${tag} r7 p-01 at 14 minutes no code`); await btn('Done').click();
  await reset(); await people(); await ev(() => { window.__mock.S.r7.now += 16; }); const vr = () => ev(() => window.__mock.S.r5.people.find((p) => p.id === 'ravi').ver); const v0 = await vr(), end0 = await s7('end');
  await askReset(); ok(await asked() && (await txt(sheet())).includes('You are about to: give Ravi a new temporary password.'), `${tag} r7 p-01 at 16 minutes a code is asked`); await sheetCheck('p-01'); await shot('r7-p-01');
  await f.locator('.sheet [data-r7f="code"]').fill('000000'); await act('r7-sheetgo'); ok((await txt(sheet())).includes('That code is not right.') && await vr() === v0, `${tag} r7 p-01 wrong code`); await shot('r7-p-01-wrong');
  await btn('Cancel').click(); await pg.waitForTimeout(700); ok((await txt(sheet())).includes('New temporary password?') && await vr() === v0, `${tag} r7 p-01 Cancel changes nothing`);
  await f.locator('[data-act="r5-presetok"]').click(); await sheet().getByRole('button', { name: 'Fill sample' }).click(); await act('r7-sheetgo'); await f.locator('[data-pw5]').waitFor(); ok(await s7('end') === end0, `${tag} r7 p-01 a right code does it, the 8 hours do not move`); await btn('Done').click();
  await reset(); await people(); await f.locator('[data-act="r5-padd"]').click(); await f.locator('[data-r5="pname"]').fill('Latha'); await f.locator('[data-r5="pemail"]').fill('latha@example.com'); await ev(() => { window.__mock.S.r7.now += 16; }); await f.locator('[data-act="r5-paddok"]').click(); await btn('Cancel').click();
  ok(await f.locator('[data-r5="pname"]').inputValue() === 'Latha', `${tag} r7 p-01 the sheet underneath keeps its typing`);
  await reset(); await st('out'); await fill(); await main().click(); await f.locator('[data-r7tick]').check(); await fill(); await main().click(); await st('idle'); await st('idle'); await enterCover(); await people(); await askReset(); ok(await asked(), `${tag} r7 p-01 a remembered browser does not skip it`);
  await reset(); await st('d2'); await people(); await ev(() => { window.__mock.S.r7.now += 16; }); await askReset(); await f.locator('[data-pw5]').waitFor(); ok(true, `${tag} r7 D2 off: no code`); await btn('Done').click();

  // ============ p-02: People lines, reset code app, 10 wrong passwords ============
  await reset(); await people(); t = await txt(f.locator('.r5rows')); ok(t.includes('Code app set up 23 Dec, 10:42') && t.includes('No code app') && t.includes('Temporary password runs out 26 Dec'), `${tag} r7 p-02 People lines`); await shot('r7-p-02');
  await f.locator('[data-act="r5-person"][data-arg="ravi"]').click(); await f.locator('[data-act="r5-pdo"][data-arg="auth"]').click(); ok((await txt(sheet())).includes('Call Ravi first. Make sure it is really him.'), `${tag} r7 p-02 Reset code app confirm`); await sheetCheck('p-02-reset'); await shot('r7-p-02-reset');
  await f.locator('[data-act="r5-pauthok"]').click(); await toast('Code app reset.'); ok((await txt(f.locator('[data-person="ravi"]'))).includes('No code app'), `${tag} r7 p-02 reset shows No code app`);
  await reset(); await st('ravi10'); await f.locator('.r5needs:not(.skel)').waitFor(); ok((await txt(f.locator('.content'))).includes('10 wrong passwords for Ravi at 10:42.'), `${tag} r7 p-02 Today tells the Owner`); await shot('r7-p-02-today');
  await f.getByRole('button', { name: /10 wrong passwords/ }).click(); ok((await txt(f.locator('.content'))).includes('10 wrong passwords for Ravi.'), `${tag} r7 p-02 History has it`);
  // ============ final review: one check for each fix ============
  const signIn = async (tick) => { await st('out'); await fill(); await main().click(); if (tick) await f.locator('[data-r7tick]').check(); await fill(); await main().click(); };
  const backupIn = async () => { await st('out'); await fill(); await main().click(); await btn('Use a backup code').click(); await fill(); await main().click(); };
  await reset(); await st('over'); await fld('pw').fill('sample-password'); await go();
  ok((await txt(cover())).includes('Enter the 6-digit code.') && await fld('pw').inputValue() === 'sample-password' && await focused() === 'field:code', `${tag} r7 rv cover: a missing code does not clear the password`);
  await fld('code').fill('000000'); await go(); ok((await box()).startsWith('That code is not right.') && await fld('code').inputValue() === '', `${tag} r7 rv a wrong code is cleared`);
  ok(!(await f.locator('[data-r7tick]').isChecked()) && (await txt(cover())).includes('Remember this browser until 1:02.'), `${tag} r7 rv cover: Remember tick, off, with its new time`);
  await fill(); await f.locator('[data-r7tick]').check(); await go(); ok(await cover().count() === 0 && (await s7('remember')).until === await s7('end') && await s7('end') === 25 * 60 + 2, `${tag} r7 rv cover: ticked, remembered for the new 8 hours`);
  await st('idle'); await st('idle'); ok(await fld('code').count() === 0, `${tag} r7 rv after that, idle asks the password only`); ok(await f.locator('[data-r7tick]').count() === 0 && await btn('Use a backup code').count() === 0, `${tag} r7 rv no tick and no backup code when no code is asked`);
  await reset(); await openName(); await typeThen('[data-fid="pg-name"]', 'Backup kept', ['over']); await btn('Use a backup code').click();
  ok(await focused() === 'field:backup' && await fld('code').count() === 0 && await f.locator('[data-r7tick]').count() === 0, `${tag} r7 rv cover: a backup code can be used, no tick`); await coverCheck('rv-backup'); await shot('r7-w-02-backup');
  await f.locator('.r7cover summary').click(); ok((await txt(cover())).includes('Lost my phone'), `${tag} r7 rv cover: Need help? opens in place`); await coverCheck('rv-help'); await shot('r7-w-02-help');
  await enterCover(); await toast('Signed in with a backup code. 9 left.'); await toast('1 change saved.'); ok((await s7('used')).length === 1 && await s7('remember') === null && (await prod()).name === 'Backup kept', `${tag} r7 rv cover: backup code used once, work saved`);
  await st('over'); await btn('Use a backup code').click(); await fld('pw').fill('sample-password'); await fld('backup').fill('aaaaa-11111'); await go(); ok((await box()) === 'That backup code was used already. Use another one.' && await cover().count() === 1, `${tag} r7 rv cover: a used backup code is refused`);
  await reset(); await openName(); await f.locator('.content').evaluate((e) => { e.scrollTop = 240; }); await pg.waitForTimeout(200); /* the section strip folds away and moves the page a little */ const top = await f.locator('.content').evaluate((e) => e.scrollTop); await st('idle'); await st('idle'); await enterCover(); ok(top > 50 && Math.abs(await f.locator('.content').evaluate((e) => e.scrollTop) - top) < 2, `${tag} r7 rv back at the same place on the page (${top})`);
  await reset(); await st('ten'); await st('idle'); ok((await txt(cover())).includes('Your 8 hours are over.'), `${tag} r7 rv staying cannot pass the 8 hours`);
  await reset(); await openName(); const pr = f.locator('[data-fid^="pg-price-"]').first(); await pr.fill('4321'); await st('idle'); await btn('Sign out now').click(); ok((await txt(sheet())).includes('1 change is not saved. Signing out removes it.'), `${tag} r7 rv Sign out now names unsaved work`); await sheetCheck('rv-outnow');
  await btn('Stay').click(); ok(await sheet().count() === 0 && await pr.inputValue() === '4321', `${tag} r7 rv Stay goes back to the typing`);
  await st('idle'); await btn('Sign out now').click(); await sheet().getByRole('button', { name: 'Sign out', exact: true }).click(); ok(await h1() === 'Sign in', `${tag} r7 rv then Sign out signs out`);
  await reset(); await st('idle'); await btn('Sign out now').click(); ok(await h1() === 'Sign in', `${tag} r7 rv nothing unsaved: Sign out now is at once`);
  await reset(); await backupIn(); ok((await panel()).includes('Sign out everywhere else first.'), `${tag} r7 rv after a backup code: end the other sign-ins first`);
  await btn('Sign out everywhere else').click(); ok(await s7('others') === 0 && (await panel()).includes('Signed out everywhere else.') && await btn('Sign out everywhere else').count() === 0 && await focused() === 'title', `${tag} r7 rv they are ended`); await see('c-02-others');
  await btn('Set up a new phone').click(); await see('e-00-backup'); await btn('Do this later').click(); ok(await chrome() > 0, `${tag} r7 rv set-up after a backup code can be left`);
  await reset(); await st('kiran'); await fill(); await main().click(); await fill(); await main().click(); ok(await h1() === 'Set up your code app' && await btn('Do this later').count() === 0, `${tag} r7 rv a new person cannot skip set-up`);
  await reset(); await you(); await act('r7-codes'); await btn('Go back').click(); ok((await s7('used')).length === 0 && await sheet().count() === 0, `${tag} r7 rv New backup codes: Go back`);
  await reset(); await backupIn(); await btn('Later').click(); await you(); await act('r7-codes'); await btn('Go back').click(); ok((await s7('used')).length === 1, `${tag} r7 rv Go back keeps the old backup codes`);
  await reset(); await you(); await act('r7-pw'); await sheet().getByRole('button', { name: 'Fill sample' }).click(); await net('offline'); await act('r7-sheetgo'); ok((await txt(sheet())).includes('No connection. Nothing was sent.') && await s7('others') === 2, `${tag} r7 rv offline: a You form sends nothing`); await net('online');
  await reset(); await st('role'); await enterCover(); ok(await btn('Copy my text').count() === 0 && await btn('Close').count() >= 1, `${tag} r7 rv role changed with nothing typed: Close, no Copy`);
  await reset(); await st('over'); await st('locked'); ok(await cover().count() === 1 && (await box()).includes('Too many wrong tries.') && await f.locator('[data-act="r7-cgo"]').getAttribute('aria-disabled') === 'true', `${tag} r7 rv the cover can be locked`); await st('age'); ok(await f.locator('.r7err').count() === 0 && await cover().count() === 1, `${tag} r7 rv the lock ends after 15 minutes`);
  await st('out'); await fill(); await main().click(); await st('age'); ok(await chrome() === 0 && (await panel()).includes('That took a while. Sign in again.'), `${tag} r7 rv time passing on the code step never opens the admin`);
  await reset(); await st('over'); await st('used'); ok(await cover().count() === 0 && await h1() === 'Enter your 6-digit code', `${tag} r7 rv menu: a code step state leaves the cover`);
  await reset(); await signIn(true); await st('ten'); await st('age'); ok((await txt(cover())).includes('Your 8 hours are over.') && await fld('code').count() === 1, `${tag} r7 rv 16 minutes on: over at the end time, code asked`);
  await reset(); await signIn(false); for (let i = 0; i < 10; i++) { if (i === 0) { await st('out'); await fill(); await main().click(); await btn('Use a backup code').click(); } await fld('backup').fill('aaaa'); await main().click(); } ok((await box()).includes('Too many wrong tries.'), `${tag} r7 rv 10 wrong backup codes lock too`);
  // ============ storage after part B ============
  const keptB = await ev(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, window.__mock.S.r7, window.__mock.S.r3, window.__mock.S.r5]));
  ok(!/sample-password|sample-new|123456|aaaaa|SAMP LE00/.test(keptB), `${tag} r7 after part B no password, code, key or backup code is kept`);
  await reset();
}
