/* ============================== Round 7: sign-in comfort, part A (the steps before the admin) ==============================
   Spec: ../../round-7/spec.md, sections 3.0 to 3.4, 3.9 and 4. Same function scope as app.js and r3 to r6: every top-level name here ends in 7.
   This page imitates a sign-in page, so: every field takes made-up sample values only and clears anything else, nothing typed is
   sent or stored (R7S holds no password, code, key or backup code), and no field asks a password manager for a real one.
   Time is a fake clock (R7S.now, minutes from midnight). Part B (inside the admin) uses R7.signOut(), R7.enter() and R7S. */
var R7 = {};
var SAMPLE7 = {
  pw: ['sample-password'], newpw: ['sample-new-words', 'sample-password', 'password1234'], code: ['123456', '000000'],
  codeor: ['123456', '000000', 'aaaaa-11111'],
  backup: ['aaaaa-11111', 'bbbbb-22222', 'ccccc-33333', 'ddddd-44444', 'eeeee-55555', 'fffff-66666', 'ggggg-77777', 'hhhhh-88888', 'jjjjj-99999', 'kkkkk-00000'],
  email: ['asha', 'ravi', 'meena', 'kiran', 'divya', 'suresh', 'nobody'].map(function (n) { return n + '@example.com'; })
};
var WHO7 = { asha: { name: 'Asha', role: 'owner' }, ravi: { name: 'Ravi', role: 'manager' }, meena: { name: 'Meena', role: 'editor' }, kiran: { name: 'Kiran', role: 'editor' } };
function fresh7() {
  return { step: null, who: null, now: 9 * 60 + 2, end: 17 * 60 + 2, remember: null, tick: false, email: '', err: null, note: '', busy: '', google: false, edCode: true,
    wrong: 0, wrongCode: 0, lock: {}, used: [], usedNext: false, cover: null, codeAt: 9 * 60 + 2, d2: true, ten: false, other: null, others: 2, mine: null, fromCover: false, sure: false, ravi10: false, fromYou: false, tempOld: false, serverDown: false, kiran: { temp: true, app: false, half: false }, saved: false, filler: null };
}
var R7S = S.r7 = fresh7();
var time7 = function (m) { m = ((m % 1440) + 1440) % 1440; return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
var remembered7 = function () { var r = R7S.remember; return r && R7S.now < r.until ? r : null; };
var needCode7 = function (who) { return who !== 'meena' || R7S.edCode; };
var hasApp7 = function () { return R7S.who !== 'kiran' || R7S.kiran.app; }; /* a new person must finish set-up; anyone else may stop */
var frames7 = ['phone', 'computer'];

/* ---------- moving between steps ---------- */
function show7(f, sel, keep) { /* redraw both; focus goes to the title, or what is asked for, in the frame that was used */
  R7S.clear = !keep; renderAll(); R7S.clear = false;
  if (!f) return;
  var e = f.el.querySelector(sel || (R7S.step || R7S.cover ? '.r7h' : 'main'));
  if (e) e.focus({ preventScroll: !sel });
}
function step7(f, s, note) { R7S.step = s; R7S.err = null; R7S.note = note || ''; R7S.busy = ''; R7S.tick = false; if (!f || f.el) clearToasts(); show7(f); var c = f && f.el.querySelector('.content'); if (c) c.scrollTop = 0; }
function fail7(f, text, field, more) { R7S.err = { text: text, field: field || '', more: more || '' }; R7S.note = ''; show7(f, '.r7err'); }
function empty7(f, field, text) { R7S.err = { text: text, field: field, inline: true }; show7(f, '[data-r7f="' + field + '"]', true); } /* a missing field never clears the others */
function close7() { frames7.forEach(function (k) { F[k].sheet = null; F[k].stack = []; }); clearToasts(); }
/* signed out: practice ends too (spec section 8); the page first asked for stays in f.screen and is opened again after sign-in */
function signOut7(f, opts) {
  opts = opts || {};
  if (S.practice) setPractice(false);
  if (!R7S.step) R7S.mine = me7();
  R7S.cover = null; R7S.ten = false; R7S.other = null; R7S.fromYou = false; R3S.signedOut = false; R3S.signShown = false;
  try { history.pushState({ r7: 1 }, ''); } catch (e) {} /* Back stays on the sign-in page */
  close7();
  if (R7S.who === 'kiran' || R7S.filler === 'kiran') { if (/^setup/.test(R7S.step || '') && R7S.step !== 'setuppw') R7S.kiran.half = true; }
  R7S.who = null; R7S.lock = {}; R7S.wrong = 0; R7S.wrongCode = 0; R7S.usedNext = false; R7S.serverDown = false; R7S.tempOld = false; R7S.filler = opts.filler || null;
  var r = remembered7(); R7S.email = r && !opts.empty ? r.who + '@example.com' : '';
  step7(f || null, 'signin');
}
function may7(n) { var r = S.role; return r === 'editor' ? ['approvals', 'prices', 'settings', 'staff', 'history', 'lists'].indexOf(n) < 0 : r === 'manager' ? n !== 'settings' && n !== 'staff' : true; }
function enter7(f) {
  var who = R7S.who || 'asha', w = WHO7[who];
  STAFF.editor = who === 'kiran' ? { name: 'Kiran', role: 'Catalog Editor', ini: 'K' } : { name: 'Meena', role: 'Catalog Editor', ini: 'M' };
  if (R7S.mine && R7S.mine !== who) wipe7();
  R7S.mine = null; R7S.other = null; R7S.fromYou = false; S.role = w.role; R7S.step = null; R7S.err = null; R7S.note = ''; R7S.busy = ''; syncStrip(); close7();
  frames7.forEach(function (k) { var x = F[k]; if (!may7(x.screen.n)) x.screen = { n: 'today' }; if (x.screen.n === 'today') visitToday(x); });
  show7(f);
}
function codeOk7(f, remember) { /* the last typed code is now: a new 8 hours */
  R7S.codeAt = R7S.now; R7S.ten = false; R7S.end = R7S.now + 480; R7S.remember = remember ? { who: R7S.who, until: R7S.end } : null;
}
function afterPw7(f) {
  var who = R7S.who, r = remembered7();
  if (who === 'kiran' && R7S.kiran.temp) { step7(f, 'newpw'); return; }
  if (who === 'kiran' && !R7S.kiran.app) { step7(f, 'setuppw'); return; }
  if (r && r.who === who) { R7S.end = r.until; enter7(f); return; } /* remembered: password only, the end time does not move */
  if (!needCode7(who)) { R7S.end = R7S.now + 480; enter7(f); return; }
  step7(f, 'code');
}

/* ---------- what each button does ---------- */
var field7 = function (f, n) { var e = f.el.querySelector('[data-r7f="' + n + '"]'); return e ? e.value : ''; };
/* sending: "Checking…", then "Still checking…" on a slow network (times are squeezed; the real page says it after 8 s) */
function send7(f, run) {
  if (R3S.net === 'offline') return;
  var go7 = function () { R7S.busy = ''; if (R7S.serverDown) { R7S.serverDown = false; fail7(f, 'Sign-in is not working right now. Try again shortly.'); return; } run(); };
  if (R3S.net !== 'slow') { go7(); return; }
  var at = R7S.step; R7S.busy = 'Checking…'; renderAll();
  setTimeout(function () { if (R7S.step !== at || !R7S.busy) return; R7S.busy = 'Still checking…'; renderAll(); setTimeout(function () { if (R7S.step === at && R7S.busy) go7(); }, 900); }, 900);
}
function locked7(f, what) { R7S.lock[what] = R7S.now + 15; R7S.err = null; show7(f, '.r7err'); }
function wrongPw7(f) {
  R7S.wrong++;
  if (R7S.wrong >= 10) { locked7(f, 'signin'); return; }
  fail7(f, 'That email or password is not right.', 'pw', R7S.wrong >= 3 ? 'Still not working? Ask the Owner to check your account.' : '');
}
var DO7 = {
  signin: function (f) {
    var email = remembered7() ? remembered7().who + '@example.com' : field7(f, 'email'), pw = field7(f, 'pw');
    if (!email) return empty7(f, 'email', 'Enter your email.');
    if (!pw) return empty7(f, 'pw', 'Enter your password.');
    send7(f, function () {
      var who = SAMPLE7.email.indexOf(email) > -1 ? email.split('@')[0] : '';
      var off = who === 'ravi' && R5S.raviOff;
      var good = who === 'kiran' && !R7S.kiran.temp ? 'sample-new-words' : 'sample-password';
      if (!WHO7[who] || off || (pw !== good && !(who === 'kiran' && pw === 'sample-password'))) return wrongPw7(f); /* wrong, unknown and switched off: the same words */
      R7S.who = who; R7S.wrong = 0; afterPw7(f);
    });
  },
  google: function (f) { send7(f, function () { var r = remembered7(), e = field7(f, 'email').split('@')[0]; R7S.who = r ? r.who : WHO7[e] ? e : R7S.filler === 'kiran' ? 'kiran' : 'asha'; if (R7S.who === 'kiran') R7S.kiran.temp = false; afterPw7(f); }); },
  code: function (f) {
    var c = field7(f, 'code').replace(/\s/g, ''), tick = R7S.tick;
    if (!c) return empty7(f, 'code', 'Enter the 6-digit code.');
    send7(f, function () {
      if (R7S.usedNext) { R7S.usedNext = false; return fail7(f, 'That code was used already. Wait for the next one.', 'code'); }
      if (c !== '123456') { R7S.wrongCode++; if (R7S.wrongCode >= 10) return locked7(f, 'code'); R7S.tick = tick; return fail7(f, 'That code is not right. Wait for the next one and try again.', 'code'); }
      R7S.wrongCode = 0; codeOk7(f, tick); enter7(f);
    });
  },
  backup: function (f) {
    var c = field7(f, 'backup').replace(/\s/g, '');
    if (!c) return empty7(f, 'backup', 'Enter a backup code.');
    send7(f, function () {
      var i = SAMPLE7.backup.indexOf(c);
      if (i < 0) { R7S.wrongCode++; if (R7S.wrongCode >= 10) return locked7(f, 'code'); return fail7(f, 'That backup code is not right.', 'backup'); }
      if (R7S.used.indexOf(i) > -1) return fail7(f, 'That backup code was used already. Use another one.', 'backup');
      R7S.wrongCode = 0; R7S.used.push(i); codeOk7(f, false); step7(f, 'backupdone');
    });
  },
  newpw: function (f) {
    var old = field7(f, 'pw'), nw = field7(f, 'newpw');
    if (!old) return empty7(f, 'pw', 'Enter the temporary password.');
    if (!nw) return empty7(f, 'newpw', 'Enter a new password.');
    send7(f, function () {
      if (old !== 'sample-password') return fail7(f, 'That temporary password is not right.', 'pw');
      if (R7S.tempOld) return fail7(f, 'This temporary password has run out. Ask the Owner for a new one.', 'pw');
      if (nw.length < 12) return fail7(f, 'Use at least 12 characters.', 'newpw');
      if (nw === old) return fail7(f, 'Use a different password from the temporary one.', 'newpw');
      if (nw !== 'sample-new-words') return fail7(f, 'Too easy to guess. Try something longer.', 'newpw');
      R7S.kiran.temp = false; step7(f, 'setuppw');
    });
  },
  setuppw: function (f) {
    var pw = field7(f, 'pw');
    if (!pw) return empty7(f, 'pw', 'Enter your password.');
    send7(f, function () { if (pw !== 'sample-password' && pw !== 'sample-new-words') return fail7(f, 'That password is not right.', 'pw'); step7(f, 'setup1'); });
  },
  setup1: function (f) { R7S.saved = false; step7(f, 'setup2'); },
  setup2: function (f) { if (!R7S.saved) return fail7(f, 'Tick the box when you have saved your codes.', 'saved'); step7(f, 'setup3'); },
  setup3: function (f) {
    var c = field7(f, 'code').replace(/\s/g, '');
    if (!c) return empty7(f, 'code', 'Enter the 6-digit code.');
    send7(f, function () {
      if (c !== '123456') return fail7(f, 'That code is not right. Wait for the next one and try again.', 'code');
      if (R7S.who === 'kiran') R7S.kiran.app = true;
      R7S.kiran.half = false; R7S.used = []; R7S.remember = null; R7S.codeAt = R7S.now; if (!R7S.fromYou) R7S.end = R7S.now + 480; step7(f, 'done');
    });
  },
  done: function (f) { if (!R7S.fromYou) codeOk7(f, R7S.tick); enter7(f); }
};
var FILL7 = {
  signin: function () { var who = R7S.filler || { owner: 'asha', manager: 'ravi', editor: 'meena' }[S.role]; return { email: who + '@example.com', pw: who === 'kiran' && !R7S.kiran.temp ? 'sample-new-words' : 'sample-password' }; },
  code: function () { return { code: '123456' }; },
  backup: function () { var i = 0; while (R7S.used.indexOf(i) > -1) i++; return { backup: SAMPLE7.backup[i] || '' }; },
  newpw: function () { return { pw: 'sample-password', newpw: 'sample-new-words' }; },
  setuppw: function () { return { pw: R7S.who === 'kiran' ? 'sample-new-words' : 'sample-password' }; },
  setup3: function () { return { code: '123456' }; }
};
var BACK7 = { backup: 'code', setup1: 'setuppw', setup2: 'setup1', setup3: 'setup2' };
function act7(f, act, arg) {
  if (act === 'r7-go') { var fn = DO7[R7S.step]; if (fn && !R7S.busy) fn(f); }
  else if (act === 'r7-google') { if (!R7S.busy && !R7S.lock.signin) DO7.google(f); }
  else if (act === 'r7-fill') { var v = (FILL7[R7S.step || (R7S.cover ? 'cover' : f.sheet && f.sheet.t)] || function () { return {}; })(f); Object.keys(v).forEach(function (n) { var e = f.el.querySelector('[data-r7f="' + n + '"]'); if (e) e.value = v[n]; if (n === 'email') R7S.email = v[n]; if (R7S.err && R7S.err.inline && R7S.err.field === n) typed7(n); }); var h = f.el.querySelector('.r7only'); if (h) h.textContent = ''; }
  else if (act === 'r7-show') { var i = f.el.querySelector('[data-r7f="' + arg + '"]'), b = f.el.querySelector('[data-act="r7-show"][data-arg="' + arg + '"]'); var on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.textContent = on ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', String(on)); }
  else if (act === 'r7-step') step7(f, arg);
  else if (act === 'r7-back') step7(f, BACK7[R7S.step] || 'signin');
  else if (act === 'r7-out') { R7S.who = null; R7S.email = ''; step7(f, 'signin'); }
  else if (act === 'r7-notme') { wipe7(); R7S.mine = null; R7S.remember = null; R7S.email = ''; R7S.wrong = 0; step7(f, 'signin'); }
  else if (act === 'r7-newphone') step7(f, 'setuppw');
  else if (act === 'r7-later') enter7(f);
  else if (act === 'r7-help') openSheet(f, 'r7help', { act: 'r7-help' });
  else if (act === 'r7-note') toast(f, arg);
  else return act7b(f, act, arg);
  return true;
}
var _act7 = R3.act;
R3.act = function (f, act, arg, b, ev) {
  if (act.indexOf('r7-') === 0) return act7(f, act, arg);
  return _act7(f, act, arg, b, ev);
};

/* ---------- the screens ---------- */
function input7(n, label, o) {
  var e = R7S.err, bad = e && e.field === n, pw = o.pw, id = 'r7-' + n + '-' + o.k;
  return '<div class="r7f"><label for="' + id + '">' + label + '</label><span class="r7in"><input id="' + id + '" class="field' + (o.mono ? ' mono' : '') + '" data-r7f="' + n + '" data-fid="r7-' + n + '" type="' + (pw ? 'password' : 'text') + '"' + (o.mode ? ' inputmode="' + o.mode + '"' : '') + ' autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore' + (o.value ? ' value="' + esc(o.value) + '"' : '') + (bad ? ' aria-invalid="true" aria-describedby="' + id + '-e"' : '') + '>' +
    (pw ? '<button type="button" class="btn r7show" data-act="r7-show" data-arg="' + n + '" aria-pressed="false" aria-label="Show ' + label.toLowerCase() + '">Show</button>' : '') + '</span>' + (bad && e.inline ? '<span class="err" id="' + id + '-e">' + e.text + '</span>' : bad ? '<span class="sr" id="' + id + '-e">' + e.text + '</span>' : '') + '</div>';
}
var main7 = function (label, off) { return '<button type="submit" class="btn primary full" data-act="r7-go"' + (off || R7S.busy || R3S.net === 'offline' ? ' aria-disabled="true"' : '') + '>' + (R7S.busy || label) + '</button>'; };
var link7 = function (label, act, arg) { return '<button type="button" class="link r7link" data-act="' + act + '"' + (arg ? ' data-arg="' + arg + '"' : '') + '>' + label + '</button>'; };
var fill7 = '<button type="button" class="btn r7fill" data-act="r7-fill">Fill sample</button><p class="reason r7only" role="status"></p>';
var tick7 = function () { return '<label class="chk r7chk"><input type="checkbox" data-r7tick' + (R7S.tick ? ' checked' : '') + '><span><strong>Remember this browser until ' + time7(R7S.now + 480) + '.</strong> Not on a shared phone or computer.</span></label>'; };
function qr7() { /* a drawing only: fixed noise, no QR corner marks, encodes nothing */
  var r = '', x, y, s = 7;
  for (y = 0; y < 21; y++) for (x = 0; x < 21; x++) { s = (s * 37 + 11) % 101; if (s > 50) r += 'M' + (x + 1) + ' ' + (y + 1) + 'h1v1h-1z'; }
  return '<div class="r7qr"><svg viewBox="0 0 23 23" role="img" aria-label="Sample picture, not a real code"><rect width="23" height="23" fill="white"/><path d="' + r + '" fill="black"/></svg><span>SAMPLE</span></div>';
}
var save7 = function () { return '<div class="r7row">' + [['Copy', 'copied'], ['Download', 'downloaded'], ['Print', 'printed']].map(function (a) { return '<button type="button" class="btn" data-act="r7-note" data-arg="Mock: nothing was ' + a[1] + '.">' + a[0] + '</button>'; }).join('') + '</div>'; };
var KEY7 = 'SAMP LE00 KEY0 0000';
var LEFT7 = function () { return 10 - R7S.used.length; };
function screen7(f) {
  var k = f.k, step = R7S.step, lock = R7S.lock[step === 'backup' ? 'code' : step], rem = remembered7(), title = '', intro = '', body = '', after = '', num = 0;
  if (step === 'signin') {
    title = rem ? 'Welcome back, ' + WHO7[rem.who].name : 'Sign in';
    body = (rem ? '' : input7('email', 'Email', { k: k, mode: 'email', value: R7S.email })) + input7('pw', 'Password', { k: k, pw: true }) + main7('Sign in', lock) + fill7;
    if (R7S.google) after += '<div class="r7or"><span>or</span><button type="button" class="btn full" data-act="r7-google"' + (lock || R3S.net === 'offline' ? ' aria-disabled="true"' : '') + '>Sign in with Google</button></div>';
    if (rem) after += link7('Not ' + WHO7[rem.who].name + '?', 'r7-notme');
  } else if (step === 'code') {
    title = 'Enter your 6-digit code'; intro = 'Open your code app and find ARGIVA Silvers.';
    body = input7('code', '6-digit code', { k: k, mode: 'numeric', mono: true }) + tick7() + main7('Continue', lock) + fill7;
    after = '<div class="r7links">' + link7('Use a backup code', 'r7-step', 'backup') + link7('Sign out', 'r7-out') + '</div>';
  } else if (step === 'backup') {
    title = 'Enter a backup code'; intro = 'One of the ten codes you saved. Each works once.';
    body = input7('backup', 'Backup code', { k: k, mono: true }) + main7('Continue', lock) + fill7;
    after = '<div class="r7links">' + link7('Use your code app', 'r7-back') + link7('Sign out', 'r7-out') + '</div>';
  } else if (step === 'backupdone') {
    title = 'Signed in with a backup code. ' + LEFT7() + ' left.'; intro = 'Lost your phone? Set up your code app on the new one.';
    if (R7S.others) intro = 'Lost your phone? Sign out everywhere else first. Then set up your code app on the new one.';
    body = (R7S.others ? '<button type="button" class="btn full" data-act="r7-othersnow">Sign out everywhere else</button>' : '') + '<button type="button" class="btn primary full" data-act="r7-newphone">Set up a new phone</button><button type="button" class="btn full" data-act="r7-later">Later</button>';
  } else if (step === 'newpw') {
    title = 'Choose your own password';
    body = input7('pw', 'Temporary password', { k: k, pw: true }) + input7('newpw', 'New password', { k: k, pw: true }) + '<p class="sub">At least 12 characters. Three or four words work well.</p>' + main7('Save password') + fill7;
    after = '<div class="r7links">' + link7('Sign out', 'r7-out') + '</div>';
  } else if (step === 'setuppw') {
    title = 'Set up your code app'; intro = 'Enter your password to start.';
    body = input7('pw', 'Password', { k: k, pw: true }) + main7('Continue') + fill7;
    after = R7S.fromYou ? '' : '<div class="r7links">' + link7('Sign out', 'r7-out') + '</div>';
  } else if (step === 'setup1') {
    num = 1; title = 'Add ARGIVA to your code app'; intro = 'Use any code app, for example Google Authenticator. It is free.';
    var key = '<p>Key: <span class="mono r7key">' + KEY7 + '</span> (sample)</p>';
    body = k === 'phone'
      ? '<button type="button" class="btn full" data-act="r7-note" data-arg="Mock: your code app would open here.">Open my code app</button><button type="button" class="btn full" data-act="r7-note" data-arg="Mock: nothing was copied.">Copy the key</button>' + key +
        '<details class="more" data-r7d="qr"' + (R7S.open === 'qr' ? ' open' : '') + '><summary>' + ic('chev') + 'Using another device?</summary>' + qr7() + '<p class="sub">Scan this with the other phone.</p></details>' + main7('Next')
      : '<p>Scan this picture with your code app.</p>' + qr7() + '<details class="more" data-r7d="key"' + (R7S.open === 'key' ? ' open' : '') + '><summary>' + ic('chev') + 'Can’t scan? Type this key</summary>' + key + '</details>' + main7('Next');
  } else if (step === 'setup2') {
    num = 2; title = 'Save your backup codes'; intro = 'Each one signs you in once if you lose your phone. They show only now.';
    body = '<ol class="r7codes mono">' + SAMPLE7.backup.map(function (c) { return '<li>' + c + '</li>'; }).join('') + '</ol>' + save7() +
      '<label class="chk r7chk"><input type="checkbox" data-r7saved data-r7f="saved"' + (R7S.saved ? ' checked' : '') + (R7S.err && R7S.err.field === 'saved' ? ' aria-invalid="true"' : '') + '><span>I saved them somewhere other than this phone</span></label>' + main7('Next');
  } else if (step === 'setup3') {
    num = 3; title = 'Type the code your app shows';
    body = input7('code', '6-digit code', { k: k, mode: 'numeric', mono: true }) + main7('Finish') + fill7;
  } else if (step === 'done') {
    title = 'All set.'; intro = 'You sign in with your password and a code.';
    body = (R7S.fromYou ? '' : tick7()) + main7('Open the admin');
  }
  var box = '';
  if (lock) box = '<div class="r7err" role="alert" tabindex="-1"><strong>Too many wrong tries. Try again at ' + time7(lock) + '.</strong><p>Need to get in sooner? Ask the Owner.</p></div>';
  else if (R7S.err && !R7S.err.inline) box = '<div class="r7err" role="alert" tabindex="-1"><strong>' + R7S.err.text + '</strong>' + (R7S.err.more ? '<p>' + R7S.err.more + '</p>' : '') + '</div>';
  var half = R7S.kiran.half && (step === 'setuppw' || step === 'setup1') && R7S.who === 'kiran' ? '<p class="r7info">Start again: the old ARGIVA entry in your code app will not work. Delete it.</p>' : '';
  var off = R3S.net === 'offline' ? '<p class="r7info" role="status">No connection. Nothing was sent.</p>' : '';
  return '<div class="app app--auth"' + (f.sheet ? ' inert' : '') + '><main class="content" id="main-' + k + '" tabindex="-1"><div class="r7panel">' +
    '<p class="r7warn">Mock. Do not type a real password.</p><p class="r7brand mono">ARGIVA Silvers</p>' +
    (num ? '<div class="r7stephead">' + link7('Back', 'r7-back') + '<span class="sub">Step ' + num + ' of 3</span></div>' : '') +
    '<h1 class="h1 r7h" id="r7h-' + k + '" tabindex="-1">' + title + '</h1><div class="rule" aria-hidden="true"></div>' + (intro ? '<p class="sub">' + intro + '</p>' : '') +
    (R7S.note ? '<p class="r7info" role="status">' + R7S.note + '</p>' : '') + half + off + box +
    '<form class="form" data-form="r7" novalidate autocomplete="off" aria-labelledby="r7h-' + k + '">' + body + '</form>' + after +
    (/^setup/.test(step) && (R7S.fromYou || hasApp7()) ? '<div class="r7links">' + link7(R7S.fromYou ? 'Cancel, keep the old app' : 'Do this later', 'r7-later') + '</div>' : '') +
    '<div class="r7help">' + link7('Need help?', 'r7-help') + '</div></div></main></div>';
}
var HELP7 = [['Forgot my password', 'Ask the Owner for a temporary password.'], ['Lost my phone', 'Use a backup code. None? Ask the Owner to reset your code app.'], ['New phone, old one still works', 'Sign in, then You, Set up a new phone.'], ['My code is always wrong', 'Set your phone’s time to automatic.'], ['I am the only Owner', 'Use a backup code. None? The recovery command in the runbook.']];
var help7 = function () { return '<dl class="r7dl">' + HELP7.map(function (h) { return '<dt>' + h[0] + '</dt><dd>' + h[1] + '</dd>'; }).join('') + '</dl>'; };
var _sheet7 = R3.sheet;
R3.sheet = function (f) {
  if (f.sheet.t === 'r7help') return { title: 'Need help?', body: '<p class="r7warn">Mock. Do not type a real password.</p>' + help7() };
  return _sheet7(f);
};

/* ---------- drawing: while signed out, only the sign-in screens are in the frame (no menu, no top bar, nothing of the admin) ---------- */
var _render7 = renderFrame;
renderFrame = function (f, key) {
  if (!R7S.step && !R7S.cover) { f._step7 = null; _render7(f, key); if (f.el && R7S.ten) f.el.querySelector('.ribbon').insertAdjacentHTML('afterend', '<div class="r7bar" role="status">Your sign-in ends at ' + time7(R7S.end) + '. Finish what you are doing.</div>'); return; }
  if (!f.el) return;
  if (!R7S.cover && f.sheet && f.sheet.t !== 'r7help') f.sheet = null;
  var at = R7S.cover ? 'cover' : R7S.other === f.k ? 'other' : R7S.step;
  var same = f._step7 === at, keep = {}, prev = key || currentKey(f), c = f.el.querySelector('.content'), top = same && c ? c.scrollTop : 0;
  if (same) [].forEach.call(f.el.querySelectorAll('input[data-r7f]'), function (e) { if (e.type !== 'checkbox' && !(R7S.clear && (/^(pw|newpw)$/.test(e.dataset.r7f) || (R7S.err && !R7S.err.inline && R7S.err.field === e.dataset.r7f && e.dataset.r7f !== 'email')))) keep[e.dataset.r7f] = e.value; });
  var note = f.el.parentNode.querySelector('.r6note'); if (note) note.remove();
  var toasts = f.sheet || R7S.cover ? '' : f.toasts.map(function (t) { return '<div class="toast"><span>' + esc(t.text) + '</span></div>'; }).join('');
  f.el.setAttribute('data-practice', '0'); f.el.style.setProperty('--bar-h', '0px');
  f.el.innerHTML = '<div class="ribbon">SAMPLE DATA, made up</div>' + (at === 'cover' ? coverHTML7(f) : at === 'other' ? otherHTML7(f) : screen7(f)) + '<div class="toasts" role="status" aria-live="polite">' + toasts + '</div>' + (R7S.cover ? '' : sheetHTML(f)); /* the cover keeps f.sheet underneath, undrawn */
  f._step7 = at; f._sk = null;
  Object.keys(keep).forEach(function (n) { var e = f.el.querySelector('input[data-r7f="' + n + '"]'); if (e) e.value = keep[n]; });
  var sc = f.el.querySelector('.content'); if (top) sc.scrollTop = top;
  if (same && prev) restore(f, prev);
};

/* ---------- typing: sample values only ---------- */
function typed7(n) { /* the "Enter your ..." line goes once something is there */
  R7S.err = null;
  frames7.forEach(function (k) { [].forEach.call(F[k].el.querySelectorAll('input[data-r7f="' + n + '"]'), function (i) { i.removeAttribute('aria-invalid'); i.removeAttribute('aria-describedby'); var e = i.closest('.r7f').querySelector('.err, .sr'); if (e) e.remove(); }); });
}
document.addEventListener('input', function (e) {
  var t = e.target; if (!t.dataset || !t.dataset.r7f || t.type === 'checkbox') return;
  var n = t.dataset.r7f, list = SAMPLE7[n], v = /^(code|codeor|backup)$/.test(n) ? t.value.replace(/\s/g, '') : t.value;
  var ok = !v || list.some(function (a) { return a.indexOf(v) === 0; });
  if (!ok) t.value = '';
  var fr = t.closest('.frame'), h = fr.querySelector('.r7only');
  if (h) h.textContent = ok ? '' : 'Only sample values work here. Tap Fill sample.';
  if (n === 'email') R7S.email = t.value;
  if (ok && t.value && R7S.err && R7S.err.inline && R7S.err.field === n) typed7(n);
});
document.addEventListener('change', function (e) {
  var t = e.target; if (!t.dataset) return;
  if (t.hasAttribute('data-r7tick')) R7S.tick = t.checked;
  if (t.hasAttribute('data-r7saved')) R7S.saved = t.checked;
});
document.addEventListener('toggle', function (e) { var d = e.target; if (d.dataset && d.dataset.r7d) R7S.open = d.open ? d.dataset.r7d : ''; }, true);

/* ---------- the "Round 7" menu ---------- */
var out7 = function (o) { signOut7(null, o); };
var onSignin7 = function () { if (R7S.step !== 'signin') out7(); };
var onCode7 = function () { if (R7S.step !== 'code') { if (R7S.cover) out7(); R7S.who = 'asha'; step7(null, 'code'); } };
var kiran7 = function () { R7S.kiran = { temp: true, app: false, half: false }; R7S.remember = null; out7({ filler: 'kiran' }); };
var err7 = function (text, field) { R7S.err = { text: text, field: field || '' }; renderAll(); };
var STATE7 = {
  out: function () { out7(); },
  welcome: function () { R7S.remember = { who: 'asha', until: R7S.now + 480 }; out7(); },
  kiran: kiran7,
  half: function () { kiran7(); R7S.kiran = { temp: false, app: false, half: true }; R7S.who = 'kiran'; step7(null, 'setuppw'); },
  google: function () { R7S.google = !R7S.google; if (R7S.step !== 'signin') out7(); else renderAll(); note7('Google sign-in: ' + (R7S.google ? 'on' : 'off')); },
  gfail: function () { R7S.google = true; onSignin7(); err7('Google sign-in did not work. Use your email and password.'); },
  wrong: function () { if (R7S.cover) { if (!R7S.lock.signin) wrongPw7(null); renderAll(); return; } onSignin7(); if (R7S.lock.signin) return; if (!R7S.email) { R7S.email = 'asha@example.com'; } wrongPw7(null); },
  locked: function () { if (R7S.cover) { locked7(null, 'signin'); renderAll(); return; } if (R7S.step !== 'code' && R7S.step !== 'backup') { onSignin7(); locked7(null, 'signin'); } else locked7(null, 'code'); },
  fast: function () { if (!R7S.step && !R7S.cover) out7(); err7('Too many tries. Wait a minute.'); },
  server: function () { if (!R7S.step && !R7S.cover) out7(); R7S.serverDown = false; err7('Sign-in is not working right now. Try again shortly.'); },
  used: function () { onCode7(); err7('That code was used already. Wait for the next one.', 'code'); },
  codewait: function () { onCode7(); R7S.who = null; step7(null, 'signin', 'That took a while. Sign in again.'); },
  tempold: function () { kiran7(); R7S.who = 'kiran'; R7S.tempOld = true; step7(null, 'newpw'); },
  edcode: function () { R7S.edCode = !R7S.edCode; note7('Editors need a code: ' + (R7S.edCode ? 'on' : 'off')); },
  idle: function () { signedIn7(); if (R7S.cover) return; if (frames7.some(function (k) { return F[k].sheet && F[k].sheet.t === 'r7still'; })) idleEnd7(); else still7(); },
  ten: function () { signedIn7(); if (R7S.cover) return; if (R7S.now < R7S.end - 10) R7S.now = R7S.end - 10; R7S.ten = true; renderAll(); },
  over: function () { signedIn7(); R7S.now = R7S.end; cover7(null, { kind: 'over' }); },
  tab: function () { signedIn7(); hush7(); wipe7(); cover7(null, { kind: 'tab' }); },
  elsewhere: function () { signedIn7(); R7S.remember = null; cover7(null, { kind: 'else' }); },
  role: function () { signedIn7(); R7S.remember = null; cover7(null, { kind: 'else', role: true }); },
  ravi10: function () { signedIn7(); if (R7S.ravi10) return; R7S.ravi10 = true; R5S.hist.unshift({ day: 0, at: '10:42', who: 'Ravi', kind: 'signin', text: '10 wrong passwords for Ravi.', to: null }); if (S.role !== 'owner') { S.role = 'owner'; syncStrip(); } frames7.forEach(function (k) { F[k].screen = { n: 'today' }; F[k].sheet = null; visitToday(F[k]); }); renderAll(); },
  age: function () { age7(16); note7('16 minutes passed. It is ' + time7(R7S.now) + '.'); },
  d2: function () { R7S.d2 = !R7S.d2; note7('Fresh code: ' + (R7S.d2 ? 'on' : 'off')); }
};
/* time passes: a lock ends, the code step gives up, and nothing goes past the end of the 8 hours */
function age7(m) {
  R7S.now += m;
  Object.keys(R7S.lock).forEach(function (k) { if (R7S.now >= R7S.lock[k]) { delete R7S.lock[k]; if (k === 'code') R7S.wrongCode = 0; else R7S.wrong = 0; } });
  if (R7S.step === 'code' || R7S.step === 'backup') { R7S.who = null; step7(null, 'signin', 'That took a while. Sign in again.'); }
  else if (!R7S.step && !R7S.cover && R7S.now >= R7S.end) cover7(null, { kind: 'over' });
  else { if (!R7S.step && !R7S.cover && R7S.now >= R7S.end - 10) R7S.ten = true; renderAll(); }
}
function note7(t) { var n = document.getElementById('state-note'); if (n) n.textContent = t; }
R7.signOut = signOut7; R7.enter = enter7; R7.step = step7; R7.states = STATE7;

var _wire7 = R3.wire;
R3.wire = function () {
  _wire7();
  [].forEach.call(document.querySelectorAll('[data-r7state]'), function (b) { b.addEventListener('click', function () { var fn = STATE7[b.dataset.r7state]; if (fn) { note7(''); fn(); var d = b.closest('details'); if (d) d.open = false; } }); });
};
var _reset7 = R3.reset;
R3.reset = function () { R7S = S.r7 = fresh7(); STAFF.editor = { name: 'Meena', role: 'Catalog Editor', ini: 'M' }; _reset7(); };
/* Practice never signs anyone in or out. What it may change about a person (codes, passwords, code app) is put back on the way out. */
var _pc7 = R3.practiceChanged;
R3.practiceChanged = function (v) {
  if (v && !S.practice) R7S.snap = JSON.stringify({ used: R7S.used, kiran: R7S.kiran });
  else if (!v && S.practice && R7S.snap) { var o = JSON.parse(R7S.snap); R7S.used = o.used; R7S.kiran = o.kiran; R7S.snap = null; }
  _pc7(v);
};

/* ============================== Round 7 part B: inside the admin (spec 3.5 to 3.8, 3.10) ============================== */
function me7() { return R7S.who && WHO7[R7S.who] && WHO7[R7S.who].role === S.role ? R7S.who : me5(); }
var myPw7 = function () { return me7() === 'kiran' ? 'sample-new-words' : 'sample-password'; };
var plural7 = function (n) { return n === 1 ? '1 change' : n + ' changes'; };

/* ---------- typed work: count it, and remove it for good ---------- */
var ORIG7 = {}; /* what a product field held before the typing that is not saved yet */
var _setv7 = setv;
setv = function (p, k, v) {
  var id = p.code + '|' + k, s = p.fs && p.fs[k];
  if (!ORIG7[id] || (s && /^saved/.test(s.s))) ORIG7[id] = { v: getv(p, k) };
  _setv7(p, k, v);
};
function count7() {
  var n = R3S.queue.length + o2Count(), extra = 0;
  S.products.forEach(function (p) { Object.keys(p.pd || {}).forEach(function (k) { if (pdChanged(p, k)) n++; }); });
  frames7.forEach(function (k) {
    var f = F[k], s = f.sheet && f.sheet.back && /^r7(still|fresh)$/.test(f.sheet.t) ? f.sheet.back : f.sheet, m = f.screen.n === 'settings' ? changes5(f).length : 0;
    if (s && ((s.t === 'r5type' && dirtyType5(s)) || (s.t === 'r5list' && dirtyList5(s)) || (s.t === 'r5padd' && s.d.name))) m++;
    extra = Math.max(extra, m);
  });
  return n + extra;
}
function wipe7() {
  R3S.queue.forEach(function (e) { var p = P(e.code), o = ORIG7[e.code + '|' + e.key]; if (p && o) _setv7(p, e.key, o.v); });
  R3S.queue = []; R3S.o2q = []; R3S.held = null; R3S.restored = 0; ORIG7 = {};
  S.products.forEach(function (p) { p.fs = {}; p.pd = null; p.perr = {}; p.o2d = null; p.o2err = {}; });
  R4S.ticks = {}; R5S.stash = null;
  ['asha', 'ravi', 'meena'].forEach(function (k) { try { sessionStorage.removeItem('argiva.mock.r5sheet.' + k); } catch (e) {} });
  frames7.forEach(function (k) { var f = F[k]; f.screen = { n: 'today' }; f.stack = []; f.sheet = null; f.q = ''; f.toasts = []; visitToday(f); });
}

/* ---------- the one cover: nothing of the page is drawn while it is up ---------- */
var last7 = null; /* the frame last used: a cover that comes by itself takes focus there */
document.addEventListener('focusin', function (e) { var fr = e.target.closest && e.target.closest('.frame'); if (fr) last7 = fr.dataset.frame; });
var shown7 = function (f) { var v = visibleFrames(); return f || F[v.indexOf(last7) > -1 ? last7 : v[0]]; };
/* sign-in is over: a name typed a moment ago goes to the kept list, not to the shop */
function hush7() { R3S.signedOut = true; R3S.signShown = true; Object.keys(TYPING).forEach(function (k) { TYPING[k](); }); }
function cover7(f, o) {
  o = o || {};
  if (R7S.step) return;
  if (S.practice) setPractice(false);
  hush7();
  var held = [], tops = {};
  frames7.forEach(function (k) {
    var x = F[k];
    while (x.sheet && /^r7/.test(x.sheet.t)) x.sheet = x.sheet.back || null; /* what was typed under a Round 7 sheet is kept */
    var c7 = x.el && x.el.querySelector('.content'); tops[k] = c7 ? c7.scrollTop : 0;
    x.toasts.forEach(function (t) { if (o.hold && t.undo) held.push([k, t]); }); x.toasts = [];
  });
  R7S.cover = { kind: o.kind || 'ended', who: me7(), after: o.after || null, n: o.n || 0, role: !!o.role, held: held, tops: tops };
  R7S.err = null; R7S.busy = ''; R7S.sure = false; R7S.ten = false; R7S.tick = false;
  show7(shown7(f));
}
function pubCover7(f, n) { cover7(f, { n: n, after: function () { toast(f, pt('Signed in. Your rows were checked again.')); openPub(f); } }); }
function uncover7(f) {
  var c = R7S.cover, n = R3S.queue.length + o2Count(), kept = count7(), texts = R3S.queue.map(function (q) { return String(q.val); });
  R7S.cover = null; R3S.signedOut = false; R3S.signShown = false; R7S.err = null; R7S.who = c.who;
  if (c.role) { R3S.queue.forEach(function (e) { var p = P(e.code), o = ORIG7[e.code + '|' + e.key]; if (p && o) { _setv7(p, e.key, o.v); if (p.fs) delete p.fs[e.key]; } }); R3S.queue = []; R3S.o2q = []; n = 0; }
  frames7.forEach(function (k) { if (F[k].sheet) F[k].sheet.kept5 = true; });
  if (n) { R3S.restored = n; R3S.restoredCode = f.screen.code; }
  renderAll(); var m = f.el.querySelector('main'); if (m) m.focus({ preventScroll: true });
  frames7.forEach(function (k) { var e = F[k].el && F[k].el.querySelector('.content'); if (e && c.tops[k]) e.scrollTop = c.tops[k]; });
  if (c.role) { frames7.forEach(function (k) { F[k].sheet = { t: 'r7cant', texts: texts }; }); renderAll(); var b = f.el.querySelector('.sheet-foot .btn'); if (b) b.focus(); return; }
  if (c.after) c.after();
  else if (c.held.length) c.held.forEach(function (h) { toast(F[h[0]], h[1].text, h[1].undo); });
  else if (!n && kept) toast(f, 'Signed in. Nothing was saved yet.');
  R7S.fromCover = true; flush(); R7S.fromCover = false;
}
var codeAsk7 = function () { var r = remembered7(), c = R7S.cover; return !(r && r.who === c.who) && needCode7(c.who); };
var WHY7 = { ended: 'Your sign-in ended.', idle: 'Signed out after 60 minutes without use.', over: 'Your 8 hours are over.', tab: 'You signed out in another tab.', else: 'You were signed out. Your password or access may have changed. Sign in again, or ask the Owner.' };
function authWrap7(f, inner) { return '<div class="app app--auth"><main class="content" id="main-' + f.k + '" tabindex="-1">' + inner + '</main></div>'; }
var head7 = function (f, title) { return '<p class="r7warn">Mock. Do not type a real password.</p><p class="r7brand mono">ARGIVA Silvers</p><h1 class="h1 r7h" id="r7h-' + f.k + '" tabindex="-1">' + title + '</h1><div class="rule" aria-hidden="true"></div>'; };
function coverHTML7(f) {
  var c = R7S.cover, name = WHO7[c.who].name, n = c.n || count7(), lock = R7S.lock.signin || R7S.lock.code, k = f.k;
  var typed = frames7.some(function (x) { return !!F[x].sheet; });
  var box = lock ? '<div class="r7err" role="alert" tabindex="-1"><strong>Too many wrong tries. Try again at ' + time7(lock) + '.</strong><p>Need to get in sooner? Ask the Owner.</p></div>' : R7S.err && !R7S.err.inline ? '<div class="r7err" role="alert" tabindex="-1"><strong>' + R7S.err.text + '</strong>' + (R7S.err.more ? '<p>' + R7S.err.more + '</p>' : '') + '</div>' : '';
  var body = R7S.sure ?
    '<p class="r7info" role="alert">' + name + '’s ' + plural7(n) + ' will be removed.</p><button type="button" class="btn primary full" data-act="r7-cgone">Remove and continue</button><button type="button" class="btn full" data-act="r7-cstay">Stay</button>' :
    box + (R3S.net === 'offline' ? '<p class="r7info" role="status">No connection. Nothing was sent.</p>' : '') + '<form class="form" data-form="r7" novalidate autocomplete="off" aria-labelledby="r7h-' + k + '"><p><strong>' + name + '</strong></p>' + input7('pw', 'Password', { k: k, pw: true }) + (!codeAsk7() ? '' : c.bk ? input7('backup', 'Backup code', { k: k, mono: true }) : input7('code', '6-digit code', { k: k, mode: 'numeric', mono: true }) + tick7()) +
      '<button type="submit" class="btn primary full" data-act="r7-cgo"' + (lock || R7S.busy || R3S.net === 'offline' ? ' aria-disabled="true"' : '') + '>' + (R7S.busy || 'Sign in and carry on') + '</button>' + fill7 + '</form><div class="r7links">' + link7('Not ' + name + '?', 'r7-cnot') + (codeAsk7() ? link7(c.bk ? 'Use your code app' : 'Use a backup code', 'r7-cbk') : '') + '</div>' +
      '<details class="more" data-r7d="help"' + (R7S.open === 'help' ? ' open' : '') + '><summary>' + ic('chev') + 'Need help?</summary>' + help7() + '</details>';
  return authWrap7(f, '<div class="r7panel r7cover" role="dialog" aria-modal="true" aria-labelledby="r7h-' + k + '">' + head7(f, 'You are signed out') + '<p>' + WHY7[c.kind] + '</p>' +
    (R7S.sure ? '' : n ? '<p class="r7count">Your ' + plural7(n) + (n === 1 ? ' is' : ' are') + ' kept.</p>' : typed ? '<p class="r7count">What you typed is kept.</p>' : '') + body + '</div>');
}
function otherHTML7(f) { return authWrap7(f, '<div class="r7panel">' + head7(f, 'You are signed out') + '<p>You signed out in another tab.</p><button type="button" class="btn primary full" data-act="r7-here">Sign in</button></div>'); }
DO7.cover = function (f) {
  var bk = R7S.cover.bk, fld = bk ? 'backup' : 'code', pw = field7(f, 'pw'), code = field7(f, fld).replace(/\s/g, ''), ask = codeAsk7(), tick = R7S.tick;
  if (!pw) return empty7(f, 'pw', 'Enter your password.');
  if (ask && !code) return empty7(f, fld, bk ? 'Enter a backup code.' : 'Enter the 6-digit code.');
  send7(f, function () {
    var who = R7S.cover.who, r = remembered7();
    if (pw !== (who === 'kiran' ? 'sample-new-words' : 'sample-password')) return wrongPw7(f);
    var i = bk ? SAMPLE7.backup.indexOf(code) : -1;
    if (ask && bk && R7S.used.indexOf(i) > -1) return fail7(f, 'That backup code was used already. Use another one.', 'backup');
    if (ask && (bk ? i < 0 : code !== '123456')) { R7S.wrongCode++; if (R7S.wrongCode >= 10) return locked7(f, 'code'); return fail7(f, bk ? 'That backup code is not right.' : 'That code is not right. Wait for the next one and try again.', fld); }
    R7S.wrong = 0; R7S.wrongCode = 0; R7S.who = who;
    if (ask) { if (bk) R7S.used.push(i); codeOk7(f, !bk && tick); } else R7S.end = r && r.who === who ? r.until : R7S.now + 480;
    uncover7(f);
    if (ask && bk) toast(f, 'Signed in with a backup code. ' + LEFT7() + ' left. Lost your phone? Open You.');
  });
};
/* focus stays inside the cover, and Escape does nothing (the sheet kept underneath must not close) */
window.addEventListener('keydown', function (e) {
  if (!R7S.cover) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return; }
  if (e.key !== 'Tab') return;
  var p = document.activeElement && document.activeElement.closest && document.activeElement.closest('.r7cover'); if (!p) return;
  var all = [].filter.call(p.querySelectorAll('button, input, summary'), function (x) { return x.getClientRects().length; }), i = all.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); all[all.length - 1].focus(); } else if (!e.shiftKey && i === all.length - 1) { e.preventDefault(); all[0].focus(); }
}, true);
window.addEventListener('popstate', function () { if (R7S.step) try { history.pushState({ r7: 1 }, ''); } catch (e) {} });

/* ---------- warnings (times are squeezed: 2:00, then 0:30, then the cover) ---------- */
var idleRun7 = 0;
function signedIn7() { if (R7S.step) { R7S.who = R7S.who || me5(); enter7(null); } }
function still7() {
  if (R7S.now + 58 >= R7S.end) { R7S.now = R7S.end; cover7(null, { kind: 'over' }); return; } /* staying never goes past the 8 hours */
  var run = ++idleRun7, mine = R7S;
  frames7.forEach(function (k) { var x = F[k]; x.sheet = { t: 'r7still', back: x.sheet, left: '2:00' }; });
  R7S.now += 58; renderAll();
  var b = shown7().el.querySelector('.sheet-foot .btn'); if (b) b.focus();
  var on = function () { return run === idleRun7 && mine === R7S && !R7S.cover && frames7.some(function (k) { return F[k].sheet && F[k].sheet.t === 'r7still'; }); };
  setTimeout(function () { if (!on()) return; frames7.forEach(function (k) { if (F[k].sheet && F[k].sheet.t === 'r7still') F[k].sheet.left = '0:30'; }); renderAll(); setTimeout(function () { if (on()) idleEnd7(); }, 6000); }, 8000);
}
function idleEnd7() { R7S.now += 2; cover7(null, { kind: R7S.now >= R7S.end ? 'over' : 'idle' }); }
function stay7(f) { idleRun7++; frames7.forEach(function (k) { if (F[k].sheet && F[k].sheet.t === 'r7still') F[k].sheet = F[k].sheet.back; }); renderAll(); }

/* ---------- fresh code (3.6, D2): the sheet underneath keeps its typing ---------- */
var stale7 = function () { return R7S.d2 && !S.practice && R7S.now - R7S.codeAt > 15; };
function fresh7ask(f, what, run) {
  if (!stale7()) return run();
  f.sheet = { t: 'r7fresh', back: f.sheet, what: what, run: run, err: '' }; renderFrame(f, null);
  var i = f.el.querySelector('.sheet [data-r7f="code"]'); if (i) i.focus();
}
var PEOPLE7 = {
  'r5-paddok': function (s) { return 'add ' + esc(s.d.name.trim() || 'a person'); },
  'r5-proleok': function (s, n) { return 'change ' + n + '’s role'; },
  'r5-poffok': function (s, n) { return 'switch ' + n + ' off'; },
  'r5-ponok': function (s, n) { return 'switch ' + n + ' on'; },
  'r5-presetok': function (s, n) { return 'give ' + n + ' a new temporary password'; },
  'r5-pauthok': function (s, n) { return 'reset ' + n + '’s code app'; }
};
var _act7p = R3.act;
R3.act = function (f, act, arg, b, ev) {
  if (PEOPLE7[act] && f.sheet && !R3S.signedOut && S.role === 'owner' && stale7() && !(b && b.getAttribute('aria-disabled') === 'true')) {
    var s = f.sheet, p = s.id ? person5(s.id) : null;
    fresh7ask(f, PEOPLE7[act](s, p ? esc(p.name) : ''), function () { _act7p(f, act, arg, b, ev); }); return true;
  }
  return _act7p(f, act, arg, b, ev);
};

/* ---------- You (3.5) ---------- */
var item7 = function (label, sub, act) { return '<button type="button" class="menu-item" data-act="' + act + '"><span class="r7you">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</span></button>'; };
var sbtn7 = function (label, act, cls) { return '<button type="button" class="btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '">' + label + '</button>'; };
var others7 = function () { return R7S.others ? 'Also signed in: ' + R7S.others + ' other browser' + (R7S.others === 1 ? '' : 's') + '.' : 'No other browser is signed in.'; };
function form7(f, s, fields, label) {
  return '<div class="r7sheet"><p class="r7warn">Mock. Do not type a real password.</p>' + (s.err ? '<div class="r7err" role="alert" tabindex="-1"><strong>' + s.err + '</strong></div>' : '') +
    '<form class="form" data-form="r7" novalidate autocomplete="off">' + fields + '<button type="submit" class="btn primary full" data-act="r7-sheetgo">' + label + '</button>' + fill7 + '</form></div>';
}
var _sheet7b = R3.sheet;
R3.sheet = function (f) {
  var s = f.sheet, k = f.k;
  if (s.t === 'you') {
    var u = STAFF[S.role], r = remembered7(), mine = r && r.who === me7();
    return { title: 'You', body: '<p><span class="avatar">' + u.ini + '</span> ' + u.name + ', ' + u.role + '</p><p><strong>Signed in until ' + time7(R7S.end) + '</strong>' + (mine ? '<br>This browser is remembered' : '') + '</p>' +
      item7('Change password', '', 'r7-pw') + item7('Set up a new phone', '', 'r7-phone') + item7('New backup codes', LEFT7() + ' left', 'r7-codes') + item7('Sign out everywhere else', others7(), 'r7-others') +
      (mine ? item7('Forget this browser', '', 'r7-forget') : '') + item7('Sign out', '', 'r7-signout') };
  }
  if (s.t === 'r7pw') return { title: 'Change password', body: form7(f, s, input7('pw', 'Current password', { k: k, pw: true }) + input7('newpw', 'New password', { k: k, pw: true }) + '<p class="sub">At least 12 characters. Three or four words work well.</p>', 'Change password') };
  if (s.t === 'r7phone') return { title: 'Set up a new phone', body: '<p>Your old code app works until the last step.</p>' + form7(f, s, input7('pw', 'Password', { k: k, pw: true }) + input7('codeor', '6-digit code or backup code', { k: k, mono: true }), 'Continue') };
  if (s.t === 'r7fresh') return { title: 'Enter a code to continue', body: '<p>You are about to: ' + s.what + '.</p>' + form7(f, s, input7('code', '6-digit code', { k: k, mode: 'numeric', mono: true }), 'Continue'), foot: '<div class="btn-row">' + sbtn7('Cancel', 'closesheet') + '</div>' };
  if (s.t === 'r7codesask') return { title: 'New backup codes', body: '<p>You have ' + LEFT7() + ' left. New codes stop the old ones, also on paper.</p>', foot: '<div class="btn-row">' + sbtn7('Make new codes', 'r7-codesok', 'primary') + sbtn7('Go back', 'closesheet') + '</div>' };
  if (s.t === 'r7codes') return { title: 'New backup codes', body: '<p>Your old backup codes no longer work.</p><p class="sub">Each new one signs you in once. They show only now. (Sample codes.)</p><ol class="r7codes mono">' + SAMPLE7.backup.map(function (c) { return '<li>' + c + '</li>'; }).join('') + '</ol>' + save7(), foot: '<div class="btn-row">' + sbtn7('Done', 'closesheet', 'primary') + '</div>' };
  if (s.t === 'r7others') return { title: 'Sign out everywhere else', body: '<p>' + others7() + '</p><p class="sub">They are signed out and forgotten.</p>', foot: '<div class="btn-row">' + (R7S.others ? sbtn7('Sign them out', 'r7-othersok', 'primary') : '') + sbtn7('Go back', 'closesheet') + '</div>' };
  if (s.t === 'r7out') return { title: 'Sign out', body: s.n ? '<p class="r7info">' + plural7(s.n) + (s.n === 1 ? ' is' : ' are') + ' not saved. Signing out removes ' + (s.n === 1 ? 'it' : 'them') + '.</p>' : '<p>This browser is remembered.</p>',
    foot: '<div class="btn-row">' + (s.n ? sbtn7('Stay', 'closesheet', 'primary') : '') + sbtn7('Sign out', 'r7-outok') + (s.rem ? sbtn7('Sign out and forget this browser', 'r7-outforget') : '') + '</div>' };
  if (s.t === 'r7still') return { title: 'Still there?', body: '<p class="r7count" role="' + (s.left === '2:00' || s.left === '0:30' ? 'alert' : 'timer') + '">Signing out in ' + s.left + '.</p>', foot: '<div class="btn-row">' + sbtn7('Stay signed in', 'r7-stay', 'primary') + sbtn7('Sign out now', 'r7-outnow') + '</div>' };
  if (s.t === 'r7cant') return { title: 'You can’t change this any more', body: '<p>Your access changed while you were away. Nothing was saved.</p>' + (s.texts.length ? '<p class="mono">' + s.texts.map(esc).join('<br>') + '</p>' : ''), foot: '<div class="btn-row">' + (s.texts.length ? sbtn7('Copy my text', 'r7-copy', 'primary') : sbtn7('Close', 'closesheet', 'primary')) + '</div>' };
  return _sheet7b(f);
};
var _bc7 = R3.beforeClose;
R3.beforeClose = function (f) {
  var s = f.sheet;
  if (s && s.t === 'r7still') { stay7(f); return true; }
  if (s && (s.t === 'r7fresh' || (s.t === 'r7out' && s.back))) { f.sheet = s.back; renderFrame(f, null); return true; } /* Cancel: nothing changes */
  return _bc7 ? _bc7(f) : false;
};
function sheet7open(f, s) { f.sheet = s; renderFrame(f, null); var b = f.el.querySelector('.sheet input, .sheet-foot .btn'); if (b) b.focus(); }
/* Sign out now, on the idle warning: unsaved work is named first; Stay goes back to it */
function outNow7(f) {
  var n = count7(), r = remembered7(), back = f.sheet.back;
  stay7(f); if (!n) { leave7(f); return; }
  sheet7open(f, { t: 'r7out', n: n, rem: !!r && r.who === me7(), back: back });
}
function leave7(f, forget) {
  if (forget) R7S.remember = null;
  idleRun7++; hush7(); wipe7(); R7S.mine = null;
  signOut7(f);
  R7S.mine = null; R7S.other = visibleFrames().length > 1 ? (f.k === 'phone' ? 'computer' : 'phone') : null; show7(f);
}
function sheetErr7(f, text) { f.sheet.err = text; renderFrame(f, null); var e = f.el.querySelector('.sheet .r7err'); if (e) e.focus(); }
var off7 = function (f) { if (R3S.net !== 'offline') return false; toast(f, 'No connection. Nothing was sent.'); return true; };
function sheetGo7(f) {
  if (R3S.net === 'offline') return sheetErr7(f, 'No connection. Nothing was sent.');
  var s = f.sheet, pw = field7(f, 'pw'), code = field7(f, 'code').replace(/\s/g, '');
  if (s.t === 'r7fresh') {
    if (code !== '123456') return sheetErr7(f, code ? 'That code is not right. Wait for the next one and try again.' : 'Enter the 6-digit code.');
    R7S.codeAt = R7S.now; f.sheet = s.back; renderFrame(f, null); s.run(); return; /* the 8 hours do not move */
  }
  if (!pw) return sheetErr7(f, 'Enter your password.');
  if (pw !== myPw7()) return sheetErr7(f, 'That password is not right.');
  if (s.t === 'r7pw') {
    var nw = field7(f, 'newpw');
    if (nw.length < 12) return sheetErr7(f, 'Use at least 12 characters.');
    if (nw === pw) return sheetErr7(f, 'Use a different password from the current one.');
    if (nw !== 'sample-new-words') return sheetErr7(f, 'Too easy to guess. Try something longer.');
    f.sheet = null; R7S.others = 0; R7S.remember = null; renderFrame(f, null); toast(f, 'Done. You are signed out everywhere else.'); return;
  }
  var c = field7(f, 'codeor').replace(/\s/g, ''), i = SAMPLE7.backup.indexOf(c);
  if (c !== '123456' && (i < 0 || R7S.used.indexOf(i) > -1)) return sheetErr7(f, c ? 'That code is not right.' : 'Enter a 6-digit code or a backup code.');
  R7S.who = me7(); R7S.fromYou = true; f.sheet = null; step7(f, 'setup1');
}
function act7b(f, act) {
  if (act === 'r7-cgo') { if (!R7S.busy && !R7S.lock.signin && !R7S.lock.code) DO7.cover(f); }
  else if (act === 'r7-cbk') { R7S.cover.bk = !R7S.cover.bk; R7S.err = null; R7S.tick = false; show7(f, '[data-r7f="' + (R7S.cover.bk ? 'backup' : 'code') + '"]', true); }
  else if (act === 'r7-othersnow') { R7S.others = 0; R7S.note = 'Signed out everywhere else.'; show7(f); }
  else if (act === 'r7-outnow') outNow7(f);
  else if (act === 'r7-cnot') { if (R7S.cover.n || count7()) { R7S.sure = true; show7(f); } else act7b(f, 'r7-cgone'); }
  else if (act === 'r7-cstay') { R7S.sure = false; show7(f); }
  else if (act === 'r7-cgone') { wipe7(); R7S.cover = null; R7S.remember = null; R7S.mine = null; R7S.wrong = 0; signOut7(f, { empty: true }); R7S.mine = null; }
  else if (act === 'r7-here') { R7S.other = null; show7(f); }
  else if (act === 'r7-signout') { var n = count7(), r = remembered7(), rem = !!r && r.who === me7(); if (!n && !rem) leave7(f); else sheet7open(f, { t: 'r7out', n: n, rem: rem }); }
  else if (act === 'r7-outok') leave7(f);
  else if (act === 'r7-outforget') leave7(f, true);
  else if (act === 'r7-stay') stay7(f);
  else if (act === 'r7-forget') { R7S.remember = null; f.sheet = null; renderFrame(f, null); toast(f, 'This browser is forgotten.'); }
  else if (act === 'r7-pw') fresh7ask(f, 'change your password', function () { sheet7open(f, { t: 'r7pw', err: '' }); });
  else if (act === 'r7-phone') sheet7open(f, { t: 'r7phone', err: '' });
  else if (act === 'r7-codes') sheet7open(f, { t: 'r7codesask' });
  else if (act === 'r7-codesok') { if (!off7(f)) fresh7ask(f, 'make new backup codes', function () { R7S.used = []; sheet7open(f, { t: 'r7codes' }); }); }
  else if (act === 'r7-others') sheet7open(f, { t: 'r7others' });
  else if (act === 'r7-othersok') { if (off7(f)) return true; R7S.others = 0; f.sheet = null; renderFrame(f, null); toast(f, 'Signed out everywhere else.'); }
  else if (act === 'r7-sheetgo') sheetGo7(f);
  else if (act === 'r7-copy') { frames7.forEach(function (k) { F[k].sheet = null; }); renderAll(); toast(f, 'Mock: nothing was copied.'); }
  else return false;
  return true;
}
FILL7.cover = function () { var v = { pw: R7S.cover.who === 'kiran' ? 'sample-new-words' : 'sample-password' }; if (codeAsk7()) { if (R7S.cover.bk) v.backup = FILL7.backup().backup; else v.code = '123456'; } return v; };
FILL7.r7pw = function () { return { pw: myPw7(), newpw: 'sample-new-words' }; };
FILL7.r7phone = function () { return { pw: myPw7(), codeor: '123456' }; };
FILL7.r7fresh = function () { return { code: '123456' }; };

/* ---------- People lines (3.10) and the Owner's Today ---------- */
R7.person = function (p) {
  if (p.state === 'off') return '';
  return (p.state === 'temp' ? '<span class="r5sub">Temporary password runs out 26 Dec</span>' : '') + '<span class="r5sub">' + (p.app !== false && p.last ? 'Code app set up 23 Dec, 10:42' : 'No code app') + '</span>';
};
R7.today = function () { return R7S.ravi10 && S.role === 'owner' ? '<button type="button" class="r5row" data-act="go" data-arg="history|"><span class="r5grow"><strong>10 wrong passwords for Ravi at 10:42.</strong><span class="r5sub">See History</span></span>' + ic('chev') + '</button>' : ''; };
var _reset7b = R3.reset;
R3.reset = function () { ORIG7 = {}; idleRun7++; _reset7b(); };
