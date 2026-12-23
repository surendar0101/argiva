/* ===== Round 5: the other screens. Inlined inside the app.js scope by build.mjs, after r4.js.
   Spec: ../../round-5/spec.md (owner decisions D1 to D5 as recommended). All data is made up. Nothing here touches apps/ or packages/.
   Part A: Today, Approvals, Categories (shop categories and silver types), Settings. Part B adds: Size lists and tags, People, History, Help.
   TO ADD A SCREEN (part B): put a renderer in R5.screens[id] (returns a string or {body, bar}), a title in R5.titles[id], remove id from STUB
   in app.js, handle its 'r5-...' actions in act5 (or wrap R3.act again), its sheet in sheet5, and its state in R5S (add it to snap5 and fresh5).
   Every top-level name here ends in 5: all the files share one function scope. ===== */

/* ---------- state ---------- */
var SILV40_5 = SILV4.concat(['92.5% rose gold']);
SILV4.push('92.5% rose gold'); R4S.rates = mkRates(); /* last, so the Rate change fields keep their places */
var chg5 = function (n, a, k) { return { n: n, a: a, k: k }; };
function types5() {
  var t = function (name, purity, checked, finish, charges, on) { return { name: name, purity: purity, checked: checked, finish: finish, charges: charges, on: on !== false, ver: 1 }; };
  return [
    t('92.5% plain', '92.5%', true, 'Plain', [chg5('Making', '12', 'gram'), chg5('Design', '60', 'fixed'), chg5('Wastage', '4', 'pct')]),
    t('92.5% oxidised', '92.5%', true, 'Oxidised', [chg5('Making', '14', 'gram'), chg5('Oxidising', '40', 'fixed')]),
    t('92.5% rose gold', '92.5%', false, 'Rose-gold finish', [chg5('Making', '15', 'gram'), chg5('Plating', '90', 'fixed')]),
    t('80% plain', '80%', true, 'Plain', [chg5('Making', '9', 'gram'), chg5('Design', '30', 'fixed')]),
    t('80% oxidised', '80%', true, 'Oxidised', [chg5('Making', '10', 'gram')]),
    t('60% plain', '60%', false, 'Plain', [chg5('Making', '8', 'gram')]),
    Object.assign(t('60% oxidised', '60%', true, 'Oxidised', [chg5('Making', '8', 'gram')], false), { rate0: 49 })
  ];
}
function fresh5() {
  return { types: types5(), low: 2, wa: false, waNo: '', gstNo: '', look: 'chandni', cause: '', gs: { types: true, lists: true, add: true, price: false, publish: false }, gsHide: false,
    lists: lists5data(), people: people5data(), hist: hist5data(), scrFail: false, listClash: false, roleClash: false, gsReplay: false, setVer: { prices: 1, gst: 1, stock: 1, wa: 1 },
    back: { code: 'GFT-0004', price: 2050, old: 1980, at: '09:58', reason: 'Check the price', gone: false }, raviOff: false, apFail: false, tileFail: false, done: {}, tok: 0 };
}
var R5S = S.r5 = fresh5();
/* a save under way finishes in the shop it was started in: entering or leaving Practice waits for it */
var saving5 = 0;
/* finishes as the person who tapped. If the role was switched meanwhile, its message is not shown to the next person */
var run5 = function (fn, ms) { var by = S.role; saving5++; setTimeout(function () { var now = S.role; saving5--; S.role = by; try { fn(); } finally { S.role = now; } if (now !== by) { clearToasts(); renderAll(); } }, ms); };
/* waits here, then goes on. What is typed and about to autosave is saved first, never left to land in the other shop. */
function settle5() { Object.keys(TYPING).forEach(function (k) { var fn = TYPING[k]; delete TYPING[k]; fn(); }); return !busy5(); }
R5.whenSaved = function (fn) { if (settle5()) fn(); else setTimeout(function () { R5.whenSaved(fn); }, 100); };
var wait5 = false; /* one Practice tap is waiting: more taps add nothing (each one would switch it back) */
var busy5 = function () { return saving5 > 0 || [F.phone, F.computer].some(function (f) { return f.sheet && f.sheet.busy; }); };
var write5 = function () { if (!S.practice) R4S.writes++; }; /* one counter of real writes, shared with Round 4; Practice never adds to it */
var off5 = function () { return R3S.net === 'offline'; };
var type5 = function (n) { return R5S.types.filter(function (x) { return x.name === n; })[0]; };
var rate5 = function (t) { var r = R4S.rates[t.name]; return r ? r.now : t.rate0; };
var silverOf5 = function (p) { return p.silver || (META[p.code] || {}).silver || ''; };
var catOf5 = function (p) { return p.cat || (META[p.code] || {}).cat || ''; };
var count5 = function (fn) { return S.products.filter(function (p) { return p.status !== 'archived' && (!S.brandNew || p.added) && fn(p); }).length; };
/* Quick add and the product page pick from SILVER: it holds the switched-on types only (kept in place, the array is shared). */
function syncSilver5() { SILVER.length = 0; R5S.types.forEach(function (t) { if (t.on) SILVER.push(t.name); }); }
syncSilver5();
var btn5 = function (label, act, arg, cls, extra) { return '<button type="button" class="' + (cls || 'btn') + '" data-act="' + act + '"' + (arg == null ? '' : ' data-arg="' + esc(arg) + '"') + (extra || '') + '>' + label + '</button>'; };
var dis5 = function (on, why) { return on ? ' aria-disabled="true"' + (why ? ' aria-describedby="' + why + '"' : '') : ''; };
var refused5 = function (title) {
  var who = { owner: 'Asha, Owner', manager: 'Ravi, Manager', editor: 'Meena, Catalog Editor' }[S.role];
  return pageH(title) + '<div class="r5refused"><p class="r5big">This is for the Owner. Ask Asha.</p><p class="sub">You are signed in as ' + who + '. Nothing was changed.</p><div class="btn-row">' + btn5('Back to Today', 'r5-home', null, 'btn primary') + '</div></div>';
};

/* ============================== Today ============================== */
function gsSteps5() {
  var r = S.role, fresh = S.brandNew, added = fresh ? sinceNew() > 0 : R5S.gs.add;
  var mine = fresh ? S.products.filter(function (p) { return p.added; }) : [];
  var has = function (k) { return fresh ? !!S.checked['gs-' + k] : R5S.gs[k]; };
  var priced = fresh ? mine.some(function (p) { return p.price != null; }) : R5S.gs.price;
  var pubd = fresh ? mine.some(function (p) { return p.status === 'live'; }) : R5S.gs.publish;
  return [
    { id: 'types', l: r === 'manager' ? 'Ask for a silver type' : 'Add a silver type', to: 'cats', on: has('types') },
    { id: 'lists', l: 'Check the size lists', to: 'lists', on: has('lists') },
    { id: 'add', l: 'Add your first product', to: 'add', on: added },
    { id: 'price', l: r === 'manager' ? 'Send its price to Asha' : r === 'editor' ? 'Asha or Ravi sets the price' : 'Set its price', to: r === 'editor' ? '' : 'products', on: priced },
    { id: 'publish', l: r === 'editor' ? 'Asha or Ravi publishes it' : 'Publish it', to: r === 'editor' ? '' : 'products', on: pubd }
  ];
}
var sentBack5 = function () { var b = R5S.back.gone || S.approvals.some(function (a) { return a.code === R5S.back.code && a.st === 'sent'; }) ? [] : [R5S.back]; /* the sample card gives way to a real answer on the same product */ return b.concat(S.approvals.filter(function (a) { return a.st === 'sent' && !a.removed && !a.sample; })); };
var waiting5 = function () { return pending().filter(function (a) { return R5S.back.gone || a.code !== R5S.back.code; }); };
var waitingN5 = function () { return waiting5().length + R4S.batches.filter(function (b) { return b.st === 'pending'; }).length; };
function needs5() {
  var r = S.role, c = S.counts, rows = [];
  if (S.brandNew || S.clear) return rows;
  var row = function (id, n, l, to, f, tone, o) { if (n > 0) rows.push(Object.assign({ id: id, n: n, l: l, to: to, f: f || '', tone: tone }, o || {})); };
  var one = function (n, a, b) { return n === 1 ? a : b; };
  if (r === 'owner') row('ap', apN(), one(apN(), 'approval waiting', 'approvals waiting'), 'approvals', '', 'waiting');
  else row('back', r === 'manager' ? sentBack5().length : 1, 'sent back', r === 'manager' ? 'approvals' : 'products', r === 'manager' ? '' : 'all', 'problem', { warn: true });
  if (r !== 'editor') row('prices', c.prices, one(c.prices, 'price out of date', 'prices out of date'), 'prices', '', 'needs', { cause: R5S.cause });
  if (r === 'manager') row('wait', waitingN5(), 'waiting for Asha', 'approvals', 'waiting', 'waiting');
  if (r !== 'editor') { row('ready', c.ready, 'drafts ready to publish', 'products', 'draft', 'ink'); row('missing', c.missing, 'drafts missing something', 'products', 'draft', 'needs'); }
  else row('missing', c.missing, 'drafts to finish', 'products', 'draft', 'needs');
  row('low', c.low, r === 'editor' ? 'low stock to count' : 'low stock', 'products', 'low', 'ink');
  var st = gsSteps5(), d = st.filter(function (x) { return x.on; }).length;
  if ((d < st.length || R5S.gsReplay) && !R5S.gsHide) rows.push({ id: 'gs', n: d + '/' + st.length, l: 'Getting started: ' + d + ' of ' + st.length, to: 'help', f: '', tone: 'ink' });
  return rows;
}
function needRow5(x, i, f) {
  var shown = R3S.showLoading ? 0 : f.r5n == null ? 99 : f.r5n;
  if (i >= shown) return '<div class="r5wait" aria-label="Loading"><span class="skel-stamp"></span><span class="lbl"><span class="bar"></span></span></div>';
  if (x.id === 'ap' && R5S.tileFail) return '<button type="button" class="need" data-act="r5-retrytile"><span class="num cartouche" data-tone="problem">!</span><span class="lbl">Approvals: could not load. Try again</span></button>';
  return '<button type="button" class="need' + (x.warn ? ' warn' : '') + '" data-act="go" data-arg="' + x.to + '|' + x.f + '"><span class="num cartouche' + (x.id === 'gs' ? ' r5frac' : '') + '" data-tone="' + x.tone + '">' + x.n + '</span><span class="lbl">' + esc(x.l) + (x.cause ? '<span class="r5cause">' + esc(x.cause) + '</span>' : '') + '</span>' + ic('chev') + '</button>';
}
function gsList5() {
  var r = S.role;
  if (r === 'editor' && S.brandNew) return '<p class="empty">No silver types yet. Asha adds them first.</p><button type="button" class="link" data-act="practice-on">Try it in Practice first.</button>';
  if (R5S.gsHide) return '<p class="empty">Nothing waiting.</p><p class="sub">Getting started is hidden. Show it again from Help.</p>' + btn5('Show Getting started', 'r5-gsshow');
  var rows = gsSteps5().map(function (x) {
    var inner = '<span class="tick' + (x.on ? ' on' : '') + '">' + (x.on ? ic('check') : '') + '</span><span class="r5grow">' + esc(x.l) + '</span>' + (x.on ? '<span class="sr">done</span>' : '') + (x.to ? ic('chev') : '');
    return '<li>' + (x.to ? '<button type="button" class="check" data-act="check" data-arg="gs-' + x.id + '|' + x.to + '">' + inner + '</button>' : '<div class="check">' + inner + '</div>') + '</li>';
  }).join('');
  var rl = r === 'owner' ? '<p class="sub r5rl">Rounding: ' + (R4S.up && !S.brandNew ? 'up to the next ₹' : 'nearest ₹') + (S.brandNew ? 1 : ROUND) + ' · GST ' + (R4S.gst && !S.brandNew ? 'on' : 'off') + '. <button type="button" class="link" data-act="go" data-arg="settings|">Change</button></p>' : '';
  return '<div class="label">Getting started</div><ul class="checklist">' + rows + '</ul>' + rl + '<p class="r5rl">Not sure? <button type="button" class="link" data-act="practice-on">Try it in Practice first.</button></p>' + btn5('Hide this', 'r5-gshide', null, 'link');
}
var dayLine5 = function () {
  if (S.role === 'editor') return 'Tue 23 Dec';
  var t = !S.brandNew && S.counts.live > 0 ? 'Shop open' : 'Shop has no products yet';
  return 'Tue 23 Dec · ' + (S.role === 'owner' ? '<button type="button" class="link shopstate" data-act="go" data-arg="settings|">' + t + '</button>' : t);
};
function today5(f) {
  var comp = f.k === 'computer', r = S.role, rows = needs5(), shown = R3S.showLoading ? 0 : f.r5n == null ? 99 : f.r5n;
  var loading = shown < rows.length;
  var note = off5() ? '<p class="r5off">Offline. Counts from 10:42.</p>' : '';
  var orders = r === 'editor' ? '' : '<div class="r5row r5slot" data-future="orders"><span class="r5grow"><strong>Orders to pack</strong><span class="r5sub">Later, with orders</span></span></div>';
  var head = pageH('Today', '<p class="sub">' + dayLine5() + '</p>' + (comp ? '<p class="sub r5glance">' + esc(glance()) + '</p>' : '')) + note;
  var left;
  if (S.brandNew) left = gsList5();
  else if (!rows.length) left = '<p class="empty">Nothing waiting.</p>';
  else left = '<div class="label">Needs you</div><div class="list r5needs' + (loading ? ' skel" aria-busy="true' : '') + '">' + rows.map(function (x, i) { return needRow5(x, i, f); }).join('') + '</div>';
  var side = '';
  if (comp && r === 'owner' && !S.brandNew && !S.clear && apN() && !loading && !R5S.tileFail) {
    var cards = apItems5().filter(function (x) { return !x.batch && x.a.st === 'pending'; }).slice(0, 3);
    side += '<div class="label">Approvals waiting</div>' + R4.batchToday() + '<div class="list">' + cards.map(function (x) { return apCard5(x.a, true); }).join('') + '</div>';
  }
  var pick = '';
  if (!S.brandNew) {
    pick = '<div class="label">Pick up where you left off</div><div class="list">' + S.recent.slice(0, 3).map(function (c) {
      var p = P(c); return p ? '<button type="button" class="pick" data-act="product" data-arg="' + c + '">' + thumb(p) + '<span class="nm">' + esc(p.name) + '</span>' + stamp(ds(p)) + '</button>' : '';
    }).join('') + '</div>';
  }
  var foot = (comp ? '' : '<p class="sub r5glance">' + esc(glance()) + '</p>') + '<div class="btn-row">' + btn5(ic('plus') + 'Add product', 'add', null, 'btn primary') + (S.brandNew || !S.products.length ? '' : btn5('Copy last product', 'copylast')) + '</div>';
  if (S.brandNew && r === 'editor') foot = '';
  left += orders;
  return head + (comp ? '<div class="cols"><div>' + left + '</div><div>' + side + pick + foot + '</div></div>' : left + pick + foot);
}
/* Each row loads on its own, on the first visit only. */
visitToday = function (f) {
  f.loading = false;
  if (f.seen) { f.r5n = 99; return; }
  f.seen = true; f.r5n = 0; var t = ++tid; f._t = t;
  var next = function () { setTimeout(function () { if (f._t !== t) return; f.r5n++; if (f.screen.n === 'today') renderFrame(f); if (f.r5n < 8) next(); else f.r5n = 99; }, f.r5n ? 90 : 450); };
  next();
};

/* ============================== Approvals ============================== */
var NOTE_MAX5 = 500; /* MAX_NOTE_LENGTH in the real code (lib/pricing-limits.ts) */
var SEEDTYPE5 = { name: 'Oxidised 92.5%', rate: 86, purity: '92.5%', checked: true, finish: 'Oxidised', charges: [chg5('Making', '14', 'gram'), chg5('Oxidising', '40', 'fixed'), chg5('Design', '60', 'fixed')], isNew: true };
var apData5 = function (a) { return a.data || SEEDTYPE5; };
var isType5 = function (a) { return !a.code; };
var typeName5 = function (a) { return a.cat != null ? a.cat : apData5(a).name; };
var minutes5 = function (s) { var m = /(\d+):(\d+)/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : 0; };
function apItems5() {
  var a = S.approvals.filter(function (x) { return !x.gone && !x.removed; }).map(function (x) { return { a: x, at: minutes5(x.at), kind: isType5(x) ? 'types' : 'prices' }; });
  var b = R4S.batches.map(function (x) { return { batch: x, at: minutes5(x.at), kind: x.kind === 'prices' ? 'prices' : 'offers' }; });
  return a.concat(b).sort(function (x, y) { return x.at - y.at; }); /* waiting longest first */
}
function bad5(a) {
  if (!isType5(a) || a.st !== 'pending') return '';
  var d = apData5(a), taken = 'This can no longer be approved: the name is used by another silver type.';
  if (d.isNew) return type5(typeName5(a)) ? taken : '';
  if (!type5(typeName5(a))) return 'This can no longer be approved: the silver type has a new name.';
  if (d.name.trim() !== typeName5(a) && type5(d.name.trim())) return taken;
  return '';
}
function stale5(a) {
  if (a.st !== 'pending') return '';
  if (isType5(a)) { var d = apData5(a), t = type5(typeName5(a)); return !d.isNew && t && d.ver !== t.ver ? 'This silver type changed after ' + a.who + ' sent this.' : ''; } /* approving would put the old charges back */
  var p = P(a.code), rw = p && (a.size || a.piece) ? R3.rowOf(p, a) : null; if (p && a.size && !(rw && rw.on)) return 'This size is not in use now.';
  if (p && a.piece && !(rw && rw.st !== 'sold')) return 'This piece is sold now.';
  return p && (rw ? rw.price : p.price) !== (a.old == null ? null : a.old) ? 'The price changed at ' + (a.changedAt || '10:40') + ' (Asha) after Ravi sent this.' : '';
}
var chargeTxt5 = function (c) { return c.k === 'gram' ? '₹' + c.a + ' a gram' : c.k === 'fixed' ? '₹' + c.a + ' fixed' : c.a + '% of silver'; };
var thing5 = function (a) { if (a.piece) return 'piece ' + a.piece; var p = P(a.code); if (!p) return a.code || ''; if (a.size) return a.code + (p.sizes.length > 1 ? ', size ' + a.size : ''); var r = p.sizes && p.sizes.length > 1 ? p.sizes.filter(function (x) { return x.on; })[0] : null; return a.code + (r ? ', size ' + r.n : ''); };
function reqText5(a, mini) {
  if (isType5(a)) {
    var d = apData5(a);
    if (d.diff) return '<span class="nm">Change to silver type "' + esc(typeName5(a)) + '"</span>' + d.diff.map(function (x) { return '<span class="chg">' + esc(x) + '</span>'; }).join('');
    return '<span class="nm">New silver type "' + esc(typeName5(a)) + '"</span><span class="chg price">₹' + d.rate + ' a gram, ' + d.purity + ', ' + esc(d.finish.toLowerCase()) + ', ' + plural(d.charges.length, 'charge', 'charges') + '</span>';
  }
  var p = P(a.code), diff = a.old != null ? a.price - a.old : 0;
  return '<span class="nm">' + esc(p ? p.name : a.code) + '</span><span class="meta"><span class="mono">' + esc(thing5(a)) + '</span></span>' +
    '<span class="chg price">' + (a.old == null ? 'New price ' + money(a.price) : '<s>' + money(a.old) + '</s> → ' + money(a.price) + (mini ? '' : ' <span class="delta">(' + (diff >= 0 ? '+' : '−') + money(Math.abs(diff)) + ', ' + Math.round(Math.abs(diff) / a.old * 100) + '%)</span>')) + '</span>';
}
var whoLine5 = function (a, mini) { return '<span class="who">' + (mini ? '' : '<span class="avatar">R</span> ') + a.who + ' · ' + a.at + '</span>'; };
function apCard5(a, mini) {
  var p = a.code && P(a.code), bad = bad5(a), stale = stale5(a), off = off5();
  var head = '<div class="req-top">' + (p ? thumb(p) : '') + '<span class="mid">' + reqText5(a, mini) + '</span></div>';
  var notes = (R5S.raviOff && a.st === 'pending' ? '<p class="r5flag">Ravi is switched off.</p>' : '') + (bad ? '<p class="r5flag">' + bad + '</p>' : '') + (stale ? '<p class="r5flag">' + stale + '</p>' : '');
  var tail;
  if (a.st === 'pending') {
    var why = a.code && !mini ? btn5('why?', 'r5-why', a.id, 'link') : '';
    var send = btn5('Send back', 'r5-back', a.id, 'btn', dis5(off || a.busy));
    tail = '<div class="btn-row">' + (bad ? send : stale ? send + (a.code ? btn5('Open product', 'product', a.code) : '') : btn5(a.busy ? 'Approving…' : 'Approve', 'r5-approve', a.id, 'btn primary', dis5(off || a.busy)) + send) + why + '</div>' + (off ? '<span class="reason">Needs a connection</span>' : '');
  } else tail = '<span class="decided r5done" data-d="' + (a.st === 'approved' ? 'ok' : 'back') + '">' + ic(a.st === 'approved' ? 'check' : 'ret') + (a.st === 'approved' ? 'APPROVED · ' : 'SENT BACK · ') + S.now + '</span>';
  return '<div class="req' + (mini ? ' mini' : '') + (a.st === 'approved' ? ' r5struck' : '') + '" data-ap="' + a.id + '">' + head + whoLine5(a, mini) + notes + tail + '</div>';
}
var apSkel5 = function () { var c = '<div class="srow"><span class="bar r5b1"></span><span class="r5grow"><span class="bar r5b2"></span></span><span class="skel-stamp"></span></div>'; return '<div class="skel" aria-busy="true" aria-label="Loading">' + c + c + c + '</div>'; };
var chips5 = function (list, cur, act) { return '<div class="seg4 r5chips" role="group" aria-label="Show">' + list.map(function (c) { return '<button type="button" class="chip" data-act="' + act + '" data-arg="' + c[0] + '" aria-pressed="' + (cur === c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>'; };
var shownSingles5 = function (f) { var ch = f.screen.ch || 'all'; return apItems5().filter(function (x) { return !x.batch && x.a.st === 'pending' && !x.a.busy && (ch === 'all' || x.kind === ch) && !bad5(x.a) && !stale5(x.a); }).map(function (x) { return x.a; }); };
function approvals5(f) {
  var owner = S.role === 'owner', title = owner ? 'Approvals' : 'Sent for approval', h = head5(f, title);
  if (S.role === 'editor') return refused5('Approvals');
  if (f.loading || R3S.showLoading) return h + apSkel5();
  if (R5S.apFail) return h + '<div class="r4err" role="alert"><p>Could not load approvals. Try again.</p>' + btn5('Try again', 'r5-apretry') + '</div>';
  return owner ? apOwner5(f, h) : apMgr5(f, h);
}
function apOwner5(f, h) {
  var items = S.brandNew || S.clear ? [] : apItems5();
  var wait = items.filter(function (x) { return (x.batch || x.a).st === 'pending'; });
  var n = function (k) { return wait.filter(function (x) { return x.kind === k; }).length; };
  if (!items.length) return h + '<p class="empty">Nothing to approve.</p>';
  var ch = f.screen.ch || 'all';
  var chips = chips5([['all', 'All ' + wait.length], ['prices', 'Prices ' + n('prices')], ['types', 'Silver types ' + n('types')], ['offers', 'Offers ' + n('offers')]], ch, 'r5-chip');
  var shown = items.filter(function (x) { return ch === 'all' || x.kind === ch; });
  var singles = shown.filter(function (x) { return !x.batch; }), batches = shown.filter(function (x) { return x.batch; }).map(function (x) { return x.batch.id; });
  var body = '<div class="list r5ap">' + singles.map(function (x) { return apCard5(x.a); }).join('') + '</div>' + (batches.length ? R4.batchHTML('owner', function (b) { return batches.indexOf(b.id) > -1; }) : '') + (shown.length ? '' : '<p class="empty">Nothing here.</p>');
  var k = shownSingles5(f).length;
  var bar = '<div class="actionbar">' + (k ? btn5('Approve all shown (' + k + ')', 'r5-all', null, 'btn primary', dis5(off5())) + (off5() ? '<span class="reason">Needs a connection</span>' : '') : '<span class="reason">' + (wait.length ? 'Decide each one above.' : 'Nothing to approve.') + '</span>') + '</div>';
  return { body: h + chips + body, bar: bar };
}
function apMgr5(f, h) {
  if (S.brandNew || S.clear) return h + '<p class="empty">Nothing sent.</p>';
  var back = sentBack5(), wait = waiting5(), ok = S.approvals.filter(function (a) { return a.st === 'approved' && !a.removed; });
  var bBack = R4S.batches.filter(function (b) { return b.st === 'sent' && !b.removed; }), bWait = R4S.batches.filter(function (b) { return b.st === 'pending'; }), bOk = R4S.batches.filter(function (b) { return b.st === 'approved'; });
  var nb = back.length + bBack.length, nw = wait.length + bWait.length, na = ok.length + bOk.length;
  if (!nb && !nw && !na) return h + '<p class="empty">Nothing sent.</p>';
  var ch = f.screen.mch || (f.screen.f === 'waiting' || !nb ? 'wait' : 'back');
  var chips = chips5([['back', 'Sent back ' + nb], ['wait', 'Waiting ' + nw], ['ok', 'Approved 7 days']], ch, 'r5-mchip');
  var card = function (a, tail, extra) { var p = a.code && P(a.code); return '<div class="req" data-ap="' + (a.id || 'sample') + '"><div class="req-top">' + (p ? thumb(p) : '') + '<span class="mid">' + reqText5(a) + '</span></div>' + (extra || '') + tail + '</div>'; };
  var list = '', only = null;
  if (ch === 'back') {
    only = function (b) { return b.st === 'sent'; };
    list = back.map(function (a) { var sample = a === R5S.back; return card(a, '<div class="btn-row">' + btn5('Open', 'r5-open', sample ? 'sample' : a.id, 'btn primary') + btn5('Remove', 'r5-remove', sample ? 'sample' : a.id, 'btn', dis5(off5())) + '</div>', '<p class="r5flag">Sent back: ' + esc((sample ? a.reason : a.note) || 'no reason given') + '</p>'); }).join('');
  } else if (ch === 'wait') {
    only = function (b) { return b.st === 'pending'; };
    list = wait.map(function (a) { return card(a, '<span class="decided" data-d="wait">' + ic('wait') + 'Waiting for Asha since ' + a.at + '</span><div class="btn-row">' + btn5('Take back', 'r5-take', a.id, 'btn', dis5(off5())) + '</div>'); }).join('');
  } else {
    only = function (b) { return b.st === 'approved'; };
    list = ok.map(function (a) { return card(a, '<span class="decided" data-d="ok">' + ic('check') + 'Approved</span>'); }).join('');
  }
  var batches = R4.batchHTML('manager', only);
  if (ch === 'wait' && bWait.length) batches += '<div class="btn-row r5take">' + bWait.map(function (b) { return btn5('Take back the ' + plural((b.rows || b.codes).length, b.rows ? 'price' : 'product', b.rows ? 'prices' : 'products'), 'r5-takeb', b.id); }).join('') + '</div>';
  return h + chips + '<div class="list r5ap">' + list + '</div>' + batches + (list || batches ? '' : '<p class="empty">Nothing here.</p>');
}
function oneSheet5(s, foot) {
  var a = apById5(s.id), off = R5S.raviOff ? '<p class="r5flag">Ravi is switched off.</p>' : '';
  if (!isType5(a)) return { title: 'Approve ' + money(a.price) + ' for ' + esc(thing5(a)) + '?', body: '<p>Customers see it at once.</p>' + off, foot: foot };
  var isNew = apData5(a).isNew;
  return { title: (isNew ? 'Add silver type "' : 'Change silver type "') + esc(typeName5(a)) + '"?', body: '<p>' + (isNew ? 'It can be picked for new products at once.' : 'The change takes effect at once.') + ' No saved price changes.</p>' + off, foot: foot };
}
var apById5 = function (id) { return S.approvals.filter(function (x) { return String(x.id) === String(id); })[0]; };
function addType5(name, d) {
  R5S.types.push({ name: name, purity: d.purity, checked: !!d.checked, finish: d.finish, charges: d.charges, on: d.on !== false, ver: 1, rate0: +d.rate });
  R4S.rates[name] = { now: +d.rate, prev: +d.rate, since: dl(23), ver: 1, at: '', by: '' };
  if (SILV4.indexOf(name) < 0) SILV4.push(name);
  syncSilver5();
}
function applyReq5(a) {
  if (isType5(a)) {
    var d = apData5(a), t = type5(typeName5(a));
    if (d.isNew) addType5(typeName5(a), d); else if (t) { Object.assign(t, { purity: d.purity, checked: d.checked, finish: d.finish, charges: d.charges, on: d.on }); t.ver++; t.pend = null; if (d.name.trim() !== t.name) renameType5(t, d.name.trim()); syncSilver5(); }
  } else { var p = P(a.code); if (p) { p.price = a.price; R3.approved(p, a); p.pend = null; R3.cleared(p, a); } }
  a.st = 'approved'; a.busy = false; write5(); log5(isType5(a) ? 'types' : 'prices', 'approved: ' + said5(a));
}
var asked5 = function (a) { return a.code ? 'the price of ' + (a.piece ? thing5(a) : a.code) : 'the silver type ' + typeName5(a); };
var said5 = function (a) { return isType5(a) ? (apData5(a).isNew ? 'New silver type "' + typeName5(a) + '" is added.' : 'Silver type "' + typeName5(a) + '" is changed.') : (a.size || a.piece ? thing5(a) : a.code) + ' is ' + money(a.price) + ' now.'; };
var leave5 = function (list) { setTimeout(function () { list.forEach(function (a) { a.gone = a.st !== 'pending'; }); renderAll(); }, 2000); };
function approveSome5(f, list) {
  list = list.filter(function (a) { return a && a.st === 'pending' && !a.busy; });
  if (!list.length || off5() || S.role !== 'owner') return;
  list.forEach(function (a) { a.busy = true; }); f.sheet = null; renderAll(); /* "Approving…": a second tap does nothing */
  run5(function () {
    var done = []; list.forEach(function (a) { if (!bad5(a) && !stale5(a)) { applyReq5(a); done.push(a); } else a.busy = false; }); /* checked again one by one: only what was applied is called approved */
    var left = list.length - done.length;
    toast(f, pt((!done.length ? 'Nothing approved.' : list.length > 1 ? 'Approved ' + plural(done.length, 'change', 'changes') + '.' : 'Approved. ' + said5(done[0])) + (left ? ' ' + left + ' changed meanwhile and ' + (left === 1 ? 'stays' : 'stay') + ' waiting.' : '')));
    renderAll(); leave5(list);
  }, 300);
}

/* ============================== Categories ============================== */
var KIND5 = [['gram', '₹ a gram'], ['fixed', '₹ fixed'], ['pct', '% of silver']];
var waitingType5 = function (name) { return pending().filter(function (a) { return isType5(a) && typeName5(a) === name; })[0]; };
var line5 = function (rate, t) { return '₹' + rate + ' a gram · ' + t.purity + ' · ' + t.finish + ' · ' + plural(t.charges.length, 'charge', 'charges'); };
var prods5 = function (n) { return plural(n, 'product', 'products'); };
function cats5(f) {
  var part = f.screen.part5 || (f.screen.f === 'types' ? 'types' : 'shop'), r = S.role;
  var add = part === 'types' && r !== 'editor' ? '<p class="r5head">' + btn5(ic('plus') + (r === 'owner' ? 'Add silver type' : 'Ask for a silver type'), 'r5-type', '', 'btn primary') + '</p>' : '';
  var h = head5(f, 'Categories') + chips5([['shop', 'Shop categories'], ['types', 'Silver types']], part, 'r5-part') + add;
  if (f.loading || R3S.showLoading) return h + apSkel5();
  if (part === 'shop') {
    return h + '<div class="list r5rows">' + CATS.map(function (c) { return '<div class="r5row"><span class="r5grow"><strong>' + c + '</strong><span class="r5sub">Live in the shop</span></span><span class="r5end">' + prods5(count5(function (p) { return catOf5(p) === c; })) + '</span></div>'; }).join('') + '</div>' +
      '<div data-future="shopcat" class="r5slot">' + btn5(ic('plus') + 'Add category', 'toast', 'Sample only') + '</div><p class="sub r5foot">Shop categories come from the shop\'s set-up. To add one, ask the developer.</p>';
  }
  var row = function (name, sub, right, cls, extra) { return '<button type="button" class="r5row' + (cls || '') + '" data-act="r5-type" data-arg="' + esc(name) + '"><span class="r5grow"><strong>' + esc(name) + '</strong><span class="r5sub">' + sub + '</span>' + (extra || '') + '</span><span class="r5end">' + right + '</span>' + ic('chev') + '</button>'; };
  var rows = (S.brandNew ? [] : R5S.types).map(function (t) {
    var w = r !== 'editor' && waitingType5(t.name); /* an Editor is not told that a rate or charge waits */
    var extra = (t.checked ? '' : '<span class="r5needsword">Purity not checked</span>') + (w ? '<span class="pend">Change waiting for Asha</span>' : '');
    return row(t.name, line5(rate5(t), t), (t.on ? '' : 'Switched off<br>') + prods5(count5(function (p) { return silverOf5(p) === t.name; })), t.on ? '' : ' r5offrow', extra);
  });
  if (!S.brandNew && r !== 'editor') pending().forEach(function (a) { if (!isType5(a) || !apData5(a).isNew || type5(typeName5(a))) return; var d = apData5(a); rows.push('<div class="r5row r5newreq"><span class="r5grow"><strong>' + esc(typeName5(a)) + '</strong><span class="r5sub">' + line5(d.rate, d) + '</span><span class="pend">New type waiting for Asha</span></span></div>'); });
  return h + (rows.length ? '<div class="list r5rows">' + rows.join('') + '</div>' : '<p class="empty">No silver types yet.' + (r === 'owner' ? '' : ' Asha adds them first.') + '</p>') + (r === 'editor' ? '<p class="sub r5foot">You can look. Asha changes silver types.</p>' : '');
}
var draftOf5 = function (t) { return t ? { name: t.name, rate: String(rate5(t)), purity: t.purity, checked: t.checked, finish: t.finish, charges: t.charges.map(function (c) { return { n: c.n, a: c.a, k: c.k }; }), on: t.on } : { name: '', rate: '', purity: '92.5%', checked: false, finish: 'Plain', charges: [], on: true }; };
function openType5(f, name) {
  var t = name ? type5(name) : null, d = draftOf5(t);
  f.opener = currentKey(f);
  f.sheet = { t: 'r5type', name: t ? t.name : null, ver: t ? t.ver : 0, d: d, orig: JSON.stringify(d), ask: '', copy: '', err: {}, busy: false, tok: 'r5t' + (++R5S.tok) };
  renderFrame(f, null); var el = f.el.querySelector('.sheet input.field, .sheet .icon-btn'); if (el) el.focus();
}
var dirtyType5 = function (s) { return JSON.stringify(s.d) !== s.orig; };
function typeErr5(s) {
  var d = s.d, e = {}, n = d.name.trim(), other = R5S.types.filter(function (t) { return t.name.toLowerCase() === n.toLowerCase() && t.name !== s.name; })[0];
  if (!n) e.name = 'Add a name.'; else if (n.length > 60) e.name = 'Keep it to 60 characters.'; else if (other) e.name = "Already used by '" + other.name + "'.";
  if (!s.name && !(+d.rate > 0)) e.rate = 'Type the rate per gram.';
  if (d.charges.some(function (c) { return !c.n.trim() || c.a === '' || !(+c.a >= 0); })) e.charges = 'Give every charge a name and an amount.';
  return e;
}
var sel5 = function (label, field, opts, val, ro) { return '<label>' + label + '<select class="field" data-r5="' + field + '" data-fid="r5-' + field + '"' + (ro ? ' disabled' : '') + '>' + opts.map(function (o) { var v = o.join ? o[0] : o, l = o.join ? o[1] : o; return '<option value="' + esc(v) + '"' + (v === val ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select></label>'; };
var inp5 = function (field, val, o) { o = o || {}; return '<input class="field' + (o.price ? ' price' : '') + '" data-r5="' + field + '" data-fid="r5-' + (o.fid || field) + '" value="' + esc(val) + '" autocomplete="off"' + (o.mode ? ' inputmode="' + o.mode + '"' : '') + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.err ? ' aria-invalid="true"' : '') + (o.ro ? ' disabled' : '') + (o.label ? ' aria-label="' + o.label + '"' : '') + '>'; };
var err5 = function (t) { return t ? '<span class="err">' + t + '</span>' : ''; };
var sw5 = function (label, field, on, ro, extra) { return '<div class="r5sw"><label><input type="checkbox" data-r5="' + field + '" data-fid="r5-' + field + '"' + (on ? ' checked' : '') + (ro ? ' disabled' : '') + '><span>' + label + '</span></label>' + (extra || '') + '</div>'; };
function typeSheet5(f, s) {
  var d = s.d, ro = S.role === 'editor', mg = S.role === 'manager', t = s.name ? type5(s.name) : null, e = s.err || {};
  var cls = f.k === 'computer' ? 'sheet dialog right r5side' : 'sheet full';
  var title = s.name ? esc(s.name) : mg ? 'Ask for a silver type' : 'Add silver type';
  var rate = t ? '<div class="fgrp"><span class="fl">Rate per gram</span><p><span class="price">₹' + rate5(t) + '</span> since ' + ((R4S.rates[t.name] || {}).since || '2 Dec') + '. ' + (ro ? '' : btn5('Change in Prices', 'r5-toprices', null, 'link')) + '</p></div>'
    : '<label>Rate per gram, ₹' + inp5('rate', d.rate, { price: 1, mode: 'decimal', err: e.rate }) + err5(e.rate) + '</label>';
  var charges = d.charges.map(function (c, i) {
    if (ro) return '<p class="r5chargero">' + esc(c.n) + ': ' + chargeTxt5(c) + '</p>';
    return '<div class="r5charge">' + inp5('cn|' + i, c.n, { fid: 'cn' + i, label: 'Charge ' + (i + 1) + ' name', max: 40 }) + inp5('ca|' + i, c.a, { fid: 'ca' + i, price: 1, mode: 'decimal', label: 'Charge ' + (i + 1) + ' amount' }) +
      '<select class="field" data-r5="ck|' + i + '" data-fid="r5-ck' + i + '" aria-label="Charge ' + (i + 1) + ' kind">' + KIND5.map(function (k) { return '<option value="' + k[0] + '"' + (c.k === k[0] ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select>' + btn5(ic('close'), 'r5-delcharge', i, 'icon-btn', ' aria-label="Remove charge ' + (i + 1) + '"') + '</div>';
  }).join('');
  var others = R5S.types.filter(function (x) { return x.name !== s.name; });
  var copy = ro || S.brandNew ? '' : '<label>Copy charges from…<select class="field" data-r5="copy" data-fid="r5-copy"><option value="">Choose a silver type</option>' + others.map(function (x) { return '<option' + (s.copy === x.name ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></label>' +
    (s.ask === 'copy' ? '<div class="r5ask" role="alert"><p>Replace the ' + plural(d.charges.length, 'charge', 'charges') + ' here with those of ' + esc(s.copy) + '?</p><div class="btn-row">' + btn5('Replace', 'r5-copyok', null, 'btn primary') + btn5('Keep mine', 'r5-copyno') + '</div></div>' : '');
  var clash = s.clash ? '<div class="r5ask" role="alert"><p>This silver type was saved at 10:41 by someone else. Look again.</p><p class="sub">Keep mine keeps only the fields you changed.</p><div class="btn-row">' + btn5('Use theirs', 'r5-ttheirs', null, 'btn primary') + btn5('Keep mine', 'r5-tmine') + '</div></div>' : '';
  var body = '<div class="form">' + clash + (ro ? '<p class="reason">You can look. Asha changes silver types.</p>' : '') +
    '<label>Name' + inp5('name', d.name, { max: 60, err: e.name, ro: ro }) + err5(e.name) + '</label>' + rate +
    sel5('Purity', 'purity', ['92.5%', '80%', '60%'], d.purity, ro) + sw5('Purity checked', 'checked', d.checked, ro, btn5('?', 'r5-qmark', null, 'qbtn', ' aria-label="Why: purity checked"')) +
    (s.q ? '<p class="reason">Customers see a purity tested line. Switch it on only after the piece was tested.</p>' : '') +
    sel5('Finish', 'finish', ['Plain', 'Oxidised', 'Rose-gold finish'], d.finish, ro) +
    '<div class="fgrp"><span class="fl">Charges</span>' + (charges || '<p class="reason">No charges.</p>') + err5(e.charges) + (ro ? '' : btn5(ic('plus') + 'Add charge', 'r5-addcharge')) + '</div>' + copy + sw5('Switched on', 'on', d.on, ro) + '</div>';
  var foot = '';
  if (!ro) {
    var used = s.name ? count5(function (p) { return silverOf5(p) === s.name; }) : 0;
    if (s.ask === 'offtype') foot = '<p role="alert">' + prods5(used) + ' use it. They keep their prices. It can\'t be picked for new products.</p><div class="btn-row">' + btn5('Switch off', 'r5-offok', null, 'btn primary') + btn5('Keep it on', 'r5-offno') + '</div>';
    else if (s.ask === 'leave') foot = '<p role="alert">Charges not saved.</p><div class="btn-row">' + btn5('Save', 'r5-typesave', null, 'btn primary') + btn5('Leave', 'r5-leave') + btn5('Stay', 'r5-stay') + '</div>';
    else foot = '<div class="btn-row">' + btn5(s.busy ? (mg ? 'Sending…' : 'Saving…') : mg ? 'Send for approval' : 'Save', 'r5-typesave', null, 'btn primary', dis5(off5() || s.busy || s.clash || (s.name && !dirtyType5(s)))) + '</div>' + (off5() ? '<span class="reason">Needs a connection</span>' : '');
  }
  return { title: title, cls: cls, body: body, foot: foot };
}
var diffType5 = function (a, b) {
  var out = [];
  if (a.name !== b.name) out.push('Name: ' + a.name + ' → ' + b.name);
  b.charges.forEach(function (c) { var o = a.charges.filter(function (x) { return x.n === c.n; })[0]; if (!o) out.push('New charge ' + c.n + ': ' + chargeTxt5(c)); else if (o.a !== c.a || o.k !== c.k) out.push(c.n + ': ' + chargeTxt5(o) + ' → ' + chargeTxt5(c)); });
  a.charges.forEach(function (o) { if (!b.charges.some(function (c) { return c.n === o.n; })) out.push('Remove charge ' + o.n); });
  if (a.purity !== b.purity) out.push('Purity: ' + a.purity + ' → ' + b.purity);
  if (a.checked !== b.checked) out.push('Purity checked: ' + (b.checked ? 'on' : 'off'));
  if (a.finish !== b.finish) out.push('Finish: ' + a.finish + ' → ' + b.finish);
  if (a.on !== b.on) out.push(b.on ? 'Switch it on' : 'Switch it off');
  return out;
};
function saveType5(f, okOff) {
  var s = f.sheet; if (!s || s.t !== 'r5type' || s.busy || off5() || S.role === 'editor' || R5S.done[s.tok]) return;
  s.err = typeErr5(s); s.ask = ''; if (Object.keys(s.err).length) { renderFrame(f, null); return; }
  var t = s.name ? type5(s.name) : null, d = s.d, used = t ? count5(function (p) { return silverOf5(p) === t.name; }) : 0;
  if (t && t.on && !d.on && !okOff) { s.ask = 'offtype'; renderFrame(f, null); return; }
  if (R3S.signedOut) { keepSheet5(f); return; }
  if (s.name && !t) { s.err = { name: 'This silver type has a new name now. Close and open it again.' }; renderFrame(f, null); return; } /* never save it as a second type */
  if (t && s.ver !== t.ver) { showClash5(f, s); return; }
  R5S.done[s.tok] = 1; s.busy = true; renderFrame(f, null);
  run5(function () {
    var name = t ? t.name : d.name.trim(), msg, act = null;
    if (S.role === 'manager') {
      var data = JSON.parse(JSON.stringify(d)); data.isNew = !t; data.ver = t ? t.ver : 0; if (t) data.diff = diffType5(JSON.parse(s.orig), d);
      S.approvals.push({ id: Math.max.apply(null, S.approvals.map(function (a) { return a.id; }).concat([0])) + 1, who: 'Ravi', at: S.now, cat: name, code: null, data: data, st: 'pending' });
      write5(); log5('types', 'asked to ' + (t ? 'change' : 'add') + ' the silver type ' + name + '.'); msg = 'Sent for approval. Nothing changes until Asha approves it.';
    } else {
      if (t) { Object.assign(t, { purity: d.purity, checked: d.checked, finish: d.finish, charges: d.charges, on: d.on }); t.ver++; if (d.name.trim() !== t.name) renameType5(t, d.name.trim()); syncSilver5(); }
      else { addType5(name, d); S.checked['gs-types'] = true; R5S.gs.types = true; }
      write5(); log5('types', (t ? 'changed' : 'added') + ' the silver type ' + d.name.trim() + '.');
      msg = 'Saved. No price has changed yet.' + (t && used ? ' ' + prods5(used) + ' to review.' : ''); if (t && used) act = { act: 'r5-toprices', arg: '', label: 'Review' };
    }
    if (f.sheet === s) f.sheet = null;
    renderAll(); toast(f, pt(msg), null, act);
  }, 250);
}
function renameType5(t, name) {
  var old = t.name; t.name = name;
  R4S.rates[name] = R4S.rates[old] || { now: t.rate0, prev: t.rate0, since: '2 Dec', ver: 1, at: '', by: '' }; delete R4S.rates[old];
  var i = SILV4.indexOf(old); if (i > -1) SILV4[i] = name;
  S.products.forEach(function (p) { if (silverOf5(p) === old) p.silver = name; });
}

/* ============================== Settings ============================== */
var LOOKS5 = [['chandni', 'Chandni'], ['quiet', 'Quiet luxury'], ['warm', 'Warm craft'], ['bold', 'Modern bold']];
var lookName5 = function (k) { return LOOKS5.filter(function (x) { return x[0] === k; })[0][1]; };
/* the saved settings: rounding and GST are the ones every price is worked out with (Round 4), not a second copy */
var saved5 = function () { return { round: String(ROUND), way: R4S.up ? 'up' : 'near', gst: !!R4S.gst, gstRate: String(R4S.gstRate || 3), gstNo: R5S.gstNo, low: String(R5S.low), wa: R5S.wa, waNo: R5S.waNo }; };
var draftSet5 = function (f) { if (!f.screen.sd) { f.screen.sd = saved5(); f.screen.sb = saved5(); f.screen.sv = vers5(); } return f.screen.sd; };
var changes5 = function (f) {
  if (!f.screen.sd) return []; var a = saved5(), d = f.screen.sd, b = f.screen.sb;
  Object.keys(a).forEach(function (k) { if (d[k] === b[k]) d[k] = b[k] = a[k]; }); /* a field you did not touch shows what is saved now, and never counts as your change */
  Object.keys(f.screen.sv).forEach(function (s) { if (!Object.keys(d).some(function (k) { return SECT5[k] === s && d[k] !== b[k]; })) f.screen.sv[s] = R5S.setVer[s]; }); /* you have seen the newer section, so typing in it now is no clash */
  return Object.keys(a).filter(function (k) { return a[k] !== d[k]; });
};
function setErr5(d) {
  var e = {};
  if (d.gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(d.gstNo)) e.gstNo = 'Type the 15-character GST number.';
  if (d.gst && !(+d.gstRate > 0 && +d.gstRate <= 40)) e.gstRate = 'Type a rate from 1 to 40.';
  if (!/^\d{1,2}$/.test(d.low)) e.low = 'Type a number from 0 to 99.';
  if (d.wa && !/^\d{10}$/.test(d.waNo)) e.waNo = 'Type 10 digits.';
  return e;
}
/* how many saved prices would not match these settings. It only counts: no saved price is touched. */
function stale5n(d) {
  var k = [ROUND, R4S.up, R4S.gst, R4S.gstRate];
  ROUND = ROUND_T = +d.round; R4S.up = d.way === 'up'; R4S.gst = d.gst; R4S.gstRate = +d.gstRate || 3;
  var n = outOfDate();
  ROUND = ROUND_T = k[0]; R4S.up = k[1]; R4S.gst = k[2]; R4S.gstRate = k[3];
  return n;
}
var readRound5 = function (d) { var v = (d.way === 'up' ? Math.ceil(1234.4 / +d.round) : Math.round(1234.4 / +d.round)) * +d.round; return '₹1,234.40 becomes <span class="price">' + money(v) + '</span>'; };
var readGst5 = function (d) { return '₹1,234 shows as <span class="price">' + money(Math.round(1234 * (100 + (+d.gstRate || 0)) / 100)) + '</span> with GST'; };
var radios5 = function (label, field, opts, val) { return '<div class="fgrp"><span class="fl">' + label + '</span><div class="seg4" role="group" aria-label="' + label + '">' + opts.map(function (o) { return '<button type="button" class="chip" data-act="r5-opt" data-arg="' + field + '|' + o[0] + '" aria-pressed="' + (val === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>'; };
function settings5(f) {
  if (S.role !== 'owner') return refused5('Settings');
  var h = head5(f, 'Settings');
  if (f.loading || R3S.showLoading) return h + apSkel5();
  var d = draftSet5(f), e = setErr5(d), ch = changes5(f), tried = f.screen.tried;
  var er = function (k) { return tried ? e[k] : ''; };
  var gstWarn = d.gst && !R4S.gst ? '<p class="r5flag">' + plural(stale5n(d), 'price', 'prices') + ' will show with GST added. You review them in Prices before customers see them.</p>' : '';
  var sect5 = function (t, inner) { return '<section class="r5sect"><h2>' + t + '</h2><div class="form">' + inner + '</div></section>'; };
  var body = sect5('Prices', radios5('Round to', 'round', [['1', '₹1'], ['10', '₹10'], ['50', '₹50']], d.round) + radios5('Way', 'way', [['near', 'Nearest'], ['up', 'Always up']], d.way) + '<p class="r5read">' + readRound5(d) + '</p><p class="reason">Rounding is done before GST. A new shop starts at ₹1.</p>') +
    sect5('GST', sw5('Charge GST', 'gst', d.gst) + (d.gst ? '<label>Rate, %' + inp5('gstRate', d.gstRate, { mode: 'decimal', err: er('gstRate') }) + err5(er('gstRate')) + '</label><label>GST number' + inp5('gstNo', d.gstNo, { max: 15, err: er('gstNo') }) + err5(er('gstNo')) + '</label><p class="r5read">' + readGst5(d) + '</p>' : '') + gstWarn) +
    sect5('Stock alert', '<label>Low stock at this many pieces or fewer' + inp5('low', d.low, { mode: 'numeric', max: 2, err: er('low') }) + err5(er('low')) + '</label><p class="reason">Products can still set their own.</p>') +
    sect5('WhatsApp', sw5('Show "Ask on WhatsApp"', 'wa', d.wa) + '<label>Number, +91 and 10 digits' + inp5('waNo', d.waNo, { mode: 'numeric', max: 10, err: er('waNo') }) + err5(er('waNo')) + '</label>' + (/^\d{10}$/.test(d.waNo) ? btn5('Test link', 'toast', 'Sample only: opens wa.me/91' + d.waNo + ' with a sample message') : '')) +
    '<section class="r5sect"><h2>Shop look</h2><div class="list">' + LOOKS5.map(function (l) {
      var cur = R5S.look === l[0];
      return '<div class="r5look"><span class="r5sw5" data-look5="' + l[0] + '" aria-hidden="true"><i></i><i></i><i></i></span><span class="r5grow"><strong>' + l[1] + '</strong>' + (cur ? '<span class="r5sub">Customers see this now</span>' : '') + '</span><span class="btn-row">' + btn5('Preview', 'r5-look', l[0]) + (cur ? '' : btn5('Use this look', 'r5-use', l[0], 'btn', dis5(off5()))) + '</span></div>';
    }).join('') + '</div></section>';
  var mv = f.screen.clash ? moved5(f, ch) : [];
  var clash = mv.length ? '<div class="r5ask" role="alert"><p>' + mv.map(function (k) { return SECTNAME5[k]; }).join(' and ') + ' was saved at 10:41 on another device. Look again.</p><div class="btn-row">' + btn5('Use theirs', 'r5-settheirs', null, 'btn primary') + btn5('Keep mine', 'r5-setmine') + '</div></div>' : '';
  var bar = '<div class="actionbar">' + clash + btn5(f.screen.saving ? 'Saving…' : ch.length ? 'Save ' + plural(ch.length, 'change', 'changes') : 'Save', 'r5-setsave', null, 'btn primary', dis5(!ch.length || off5() || f.screen.saving || mv.length)) + (off5() ? '<span class="reason" role="status">Needs a connection. Your typing stays.</span>' : ch.length ? '' : '<span class="reason" role="status">Nothing changed.</span>') + '</div>';
  return { body: h + body, bar: bar };
}
function saveSettings5(f, then) {
  var d = f.screen.sd, ch = changes5(f); if (!ch.length || off5() || f.screen.saving) return;
  if (Object.keys(setErr5(d)).length) { f.screen.tried = true; renderFrame(f, null); return; }
  if (moved5(f, ch).length) { f.screen.clash = true; renderFrame(f, null); return; }
  f.screen.clash = false; f.screen.saving = true; renderFrame(f, null);
  var sc = f.screen;
  run5(function () {
    var gstOn = d.gst && !R4S.gst, money5 = ch.some(function (k) { return k === 'round' || k === 'way' || k === 'gst' || k === 'gstRate'; });
    ROUND = ROUND_T = +d.round; R4S.up = d.way === 'up'; R4S.gst = d.gst; R4S.gstRate = +d.gstRate || 3;
    R5S.gstNo = d.gstNo; R5S.low = +d.low; R4S.low = +d.low; R5S.wa = d.wa; R5S.waNo = d.waNo;
    var n = 0;
    if (money5) { n = outOfDate(); S.counts.prices = n; R5S.cause = n ? (gstOn || ch.indexOf('gst') > -1 ? (d.gst ? 'GST switched on' : 'GST switched off') : ch.indexOf('gstRate') > -1 ? 'GST rate changed' : 'Rounding changed') : ''; resetDrafts(); }
    ch.forEach(function (k) { R5S.setVer[SECT5[k]]++; }); log5('settings', 'changed ' + plural(ch.length, 'setting', 'settings') + '.');
    sc.sd = null; sc.saving = false; sc.tried = false; write5(); renderAll();
    toast(f, pt(money5 ? 'Saved. No price has changed yet.' + (n ? ' ' + plural(n, 'price', 'prices') + ' to review.' : '') : 'Saved.'), null, n ? { act: 'r5-toprices', arg: '', label: 'Review' } : null);
    if (then) replay(then);
  }, 250);
}

/* ============================== sheets ============================== */
function ask5(f, obj) { f.opener = currentKey(f); f.sheet = obj; renderFrame(f, null); var b = f.el.querySelector('.sheet input.field, .sheet-foot .btn, .sheet .icon-btn'); if (b) b.focus(); }
function sheet5(f) {
  var s = f.sheet; if (!s) return null;
  var foot = function (ok, act, arg) { return '<div class="btn-row">' + btn5(ok, act, arg, 'btn primary', dis5(off5())) + btn5('Go back', 'closesheet') + '</div>' + needNet5(); };
  if (s.t === 'r5type') return keptLine5(s, typeSheet5(f, s));
  var b5 = sheetB5(f); if (b5) return b5;
  if (s.t === 'r5back') return keptLine5(s, { title: 'Send back to Ravi?', body: '<label>Reason (optional)<input class="field" data-r5="reason" data-fid="r5-reason" maxlength="' + NOTE_MAX5 + '" value="' + esc(s.reason) + '"></label>' + (s.reason.length > NOTE_MAX5 - 100 ? '<p class="reason">' + s.reason.length + ' of ' + NOTE_MAX5 + '</p>' : ''), foot: foot('Send back', 'r5-backok') });
  if (s.t === 'r5all') {
    var list = s.ids.map(apById5).filter(Boolean), np = list.filter(function (a) { return !isType5(a); }).length, nt = list.length - np;
    var sum = (np ? '<p>' + plural(np, 'price goes', 'prices go') + ' live at once.</p>' : '') + (nt ? '<p>' + plural(nt, 'silver type is', 'silver types are') + ' added or changed.</p>' : '') + (R4S.batches.some(function (b) { return b.st === 'pending'; }) ? '<p class="sub">Batches have their own button.</p>' : '') + (R5S.raviOff ? '<p class="r5flag">Ravi is switched off.</p>' : '');
    return { title: 'Approve ' + plural(list.length, 'change', 'changes') + '?', body: sum + '<div class="sumlist">' + list.map(function (a) { return '<div class="sumrow"><span class="nm">' + esc(isType5(a) ? 'Silver type "' + typeName5(a) + '"' : P(a.code).name + (a.size && P(a.code).sizes.length > 1 ? ', size ' + a.size : '')) + '</span>' + (isType5(a) ? '' : '<span class="price">' + (a.old == null ? 'New price ' : money(a.old) + ' → ') + money(a.price) + '</span>') + '</div>'; }).join('') + '</div>', foot: foot('Approve ' + list.length, 'r5-allok') };
  }
  if (s.t === 'r5one') return oneSheet5(s, foot('Approve', 'r5-oneok', s.id));
  if (s.t === 'r5why') { var w = apById5(s.id), p = P(w.code), wr = p && (w.size || w.piece) ? R3.rowOf(p, w) : null; return { title: 'Why this price?', body: '<p>Ravi typed ' + money(w.price) + ' at ' + w.at + '.</p><p>Price now: ' + ((wr || p || {}).price == null ? 'none yet' : money((wr || p).price)) + '.</p><p class="sub">Approving shows the new price to customers at once. To go back, send another price change.</p>', foot: '' }; }
  if (s.t === 'r5take') return { title: 'Take it back?', body: '<p>Asha no longer sees this request.</p>', foot: foot('Take back', 'r5-takeok', s.id) };
  if (s.t === 'r5guard') return { title: plural(s.n, 'change', 'changes') + ' not saved', body: '<p>Save them before you leave?</p>', foot: '<div class="btn-row">' + btn5('Save', 'r5-gsave', null, 'btn primary') + btn5('Leave', 'r5-gleave') + btn5('Stay', 'closesheet') + '</div>' };
  if (s.t === 'r5use') return { title: 'Use ' + lookName5(s.k) + '?', body: '<p>Customers see ' + lookName5(s.k) + ' on their next visit. This is recorded in History.</p>', foot: foot('Use this look', 'r5-useok', s.k) };
  return null;
}
var _sheet5 = R3.sheet; R3.sheet = function (f) { return sheet5(f) || _sheet5(f); };
var _bc5 = R3.beforeClose;
R3.beforeClose = function (f) {
  var s = f.sheet;
  if (s && s.t === 'r5signin' && s.back !== undefined) { f.sheet = s.back; renderFrame(f, null); return true; }
  if (s && s.t === 'r5signin') { reopen5(f, s.kept); return true; } /* closing goes back to the kept typing, it never drops it */
  if (s && s.t === 'r5type' && S.role !== 'editor' && dirtyType5(s) && s.ask !== 'leave') { s.ask = 'leave'; renderFrame(f, null); var b = f.el.querySelector('.sheet-foot .btn'); if (b) b.focus(); return true; }
  if (s && s.t === 'r5list' && dirtyList5(s) && s.ask !== 'leave') { s.ask = 'leave'; renderFrame(f, null); var c = f.el.querySelector('.sheet-foot .btn'); if (c) c.focus(); return true; }
  return _bc5 ? _bc5(f) : false;
};

/* ============================== actions ============================== */
var LEAVE5 = { 'r5-practice': 1, 'practice-on': 1, 'practice-off': 1, 'r5-allhelp': 1, 'r5-toprices': 1 }; /* these also leave Settings, some from an open Help sheet */
var NAV5 = { back: 1, nav: 1, go: 1, menu: 1, found: 1, product: 1, opensearch: 1, openyou: 1 };
/* deciding, Settings and Shop look are the Owner's, whatever is on screen */
var OWNER5 = { 'r5-approve': 1, 'r5-oneok': 1, 'r5-back': 1, 'r5-backok': 1, 'r5-all': 1, 'r5-allok': 1, 'r5-setsave': 1, 'r5-setmine': 1, 'r5-use': 1, 'r5-useok': 1 };
/* sign-in ended: every tap that would write on Settings, Approvals or People stops here (silver types and lists use keepSheet5) */
var GATE5 = { 'r5-approve': 1, 'r5-oneok': 1, 'r5-back': 1, 'r5-backok': 1, 'r5-all': 1, 'r5-allok': 1, 'r4-bok': 1, 'r4-bapp': 1, 'r4-bback': 1, 'r5-takeok': 1, 'r5-remove': 1,
  'r5-setsave': 1, 'r5-setmine': 1, 'r5-gsave': 1, 'r5-use': 1, 'r5-useok': 1, 'r5-paddok': 1, 'r5-proleok': 1, 'r5-poffok': 1, 'r5-ponok': 1, 'r5-presetok': 1, 'r5-pauthok': 1,
  /* Prices and the product page: the same rule (field typing has its own queue in r3.js) */
  'r4-next1': 1, 'r4-offgo': 1, 'r4-endgo': 1, saveprice: 1, 'sz-save': 1, 'unsaved-save': 1, clearprice: 1, publish: 1, unpublish: 1, archive: 1, restore: 1, 'copy-go': 1, qasave: 1, qamore: 1, 'qaguard-keep': 1,
  sold: 1, addpieces: 1, 'modeswitch-go': 1, 'photo-left': 1, 'photo-right': 1, 'photo-remove': 1, 'photo-replace': 1, 'photo-retry': 1, choosephoto: 1, takephoto: 1, samplephoto: 1, retry: 1, 'conf-mine': 1, 'conf-theirs': 1, undo: 1 };
function gate5(f, act) {
  var back = f.sheet && f.sheet.t !== 'r5pw' && f.sheet.t !== 'r5guard' ? f.sheet : null; /* a temporary password is never held */
  f.sheet = { t: 'r5signin', back: back, hold: act === 'undo' }; if (act !== 'undo') f.toasts = []; /* Undo is still there after sign-in */ renderFrame(f, null); var b = f.el.querySelector('.sheet-foot .btn'); if (b) b.focus();
}
function act5(f, act, arg) {
  var s = f.sheet, a;
  if (S.role !== 'owner' && OWNER5[act]) return true;
  switch (act) {
    case 'r5-home': reset(f, 'today'); return true;
    case 'r5-retrytile': R5S.tileFail = false; renderAll(); return true;
    case 'r5-gshide': R5S.gsHide = true; renderAll(); return true;
    case 'r5-gsshow': R5S.gsHide = false; renderAll(); return true;
    case 'r5-chip': f.screen.ch = arg; renderFrame(f); return true;
    case 'r5-mchip': f.screen.mch = arg; renderFrame(f); return true;
    case 'r5-apretry': R5S.apFail = false; renderAll(); return true;
    case 'r5-approve': a = apById5(arg); if (a && !a.busy && a.st === 'pending' && !off5() && !bad5(a) && !stale5(a)) ask5(f, { t: 'r5one', id: arg, tok: 'r5o' + (++R5S.tok) }); return true; /* one more look before anything goes live (still no Undo, D5) */
    case 'r5-oneok': if (s && s.t === 'r5one' && !R5S.done[s.tok] && !off5()) { R5S.done[s.tok] = 1; a = apById5(s.id); f.sheet = null; if (a && a.st === 'pending' && !a.busy) approveSome5(f, [a]); else renderAll(); } return true;
    case 'r5-why': ask5(f, { t: 'r5why', id: arg }); return true;
    case 'r5-back': a = apById5(arg); if (a && a.st === 'pending' && !a.busy && !off5()) ask5(f, { t: 'r5back', id: arg, reason: '', tok: 'r5b' + (++R5S.tok) }); return true;
    case 'r5-backok': {
      if (!s || s.t !== 'r5back' || R5S.done[s.tok] || off5()) return true; R5S.done[s.tok] = 1; a = s.bid == null && apById5(s.id); f.sheet = null;
      var why = s.reason.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, NOTE_MAX5);
      if (s.bid != null) { var bb = R4S.batches.filter(function (x) { return x.id === s.bid; })[0]; if (bb && bb.st === 'pending' && !bb.busy) { bb.why = why; sendBack(bb); write5(); log5('prices', 'sent back ' + bLabel(bb) + '.'); renderAll(); toast(f, pt('Sent back.')); } else renderAll(); return true; }
      if (a && a.st === 'pending') { a.st = 'sent'; a.note = why; var p = a.code && P(a.code); if (p) { p.pend = null; R3.cleared(p, a); } write5(); log5(a.code ? 'prices' : 'types', 'sent back ' + (a.code ? asked5(a) : 'the silver type ' + typeName5(a)) + '.'); renderAll(); toast(f, pt('Sent back.')); leave5([a]); } else renderAll();
      return true;
    }
    case 'r5-all': { var ids = shownSingles5(f).map(function (x) { return x.id; }); if (ids.length && !off5()) ask5(f, { t: 'r5all', ids: ids, tok: 'r5a' + (++R5S.tok) }); return true; }
    case 'r5-allok': if (s && s.t === 'r5all' && !R5S.done[s.tok]) { R5S.done[s.tok] = 1; approveSome5(f, s.ids.map(apById5)); } return true;
    case 'r5-open': {
      var code = arg === 'sample' ? R5S.back.code : (apById5(arg) || {}).code;
      if (code) go(f, 'product', { code: code }); else { var x = apById5(arg); go(f, 'cats', { part5: 'types' }); if (x && type5(typeName5(x))) openType5(f, typeName5(x)); }
      return true;
    }
    case 'r5-remove': { var rq = arg === 'sample' ? R5S.back : apById5(arg); if (!rq || off5()) return true; log5(rq.code ? 'prices' : 'types', 'removed the sent-back ' + (rq.code ? 'price of ' + rq.code : 'silver type ' + typeName5(rq)) + '.', rq.code ? { code: rq.code } : null); } if (arg === 'sample') R5S.back.gone = true; else if ((a = apById5(arg))) a.removed = true; if (arg === 'sample') S.approvals.forEach(function (q) { if (q.code === R5S.back.code && q.st === 'pending') { q.removed = true; q.st = 'sent'; var p2 = P(q.code); if (p2) { p2.pend = null; R3.cleared(p2, q); } } }); write5(); renderAll(); toast(f, pt('Removed.')); return true;
    case 'r5-take': ask5(f, { t: 'r5take', id: arg }); return true;
    case 'r5-takeb': ask5(f, { t: 'r5take', id: 'b' + arg }); return true;
    case 'r5-takeok': {
      f.sheet = null;
      if (arg.charAt(0) === 'b') { var i = R4S.batches.map(function (b) { return 'b' + b.id; }).indexOf(arg); if (i > -1 && R4S.batches[i].st === 'pending' && !R4S.batches[i].busy) { var tb = R4S.batches[i]; log5('prices', 'took back ' + bLabel(tb).replace('Ravi: ', '') + '.'); sendBack(tb); R4S.batches.splice(i, 1); write5(); } }
      else if ((a = apById5(arg)) && a.st === 'pending' && !a.busy) { a.st = 'taken'; a.removed = true; var p3 = a.code && P(a.code); if (p3) { p3.pend = null; R3.cleared(p3, a); } write5(); log5(a.code ? 'prices' : 'types', 'took back ' + asked5(a) + '.', a.code ? { code: a.code } : null); }
      renderAll(); toast(f, pt('Taken back.')); return true;
    }
    case 'r5-part': f.screen.part5 = arg; renderFrame(f); return true;
    case 'r5-type': openType5(f, arg || null); return true;
    case 'r5-addcharge': s.d.charges.push(chg5('', '', 'gram')); renderFrame(f, null); var el = f.el.querySelector('[data-fid="r5-cn' + (s.d.charges.length - 1) + '"]'); if (el) el.focus(); return true;
    case 'r5-delcharge': s.d.charges.splice(+arg, 1); renderFrame(f, null); return true;
    case 'r5-qmark': s.q = !s.q; renderFrame(f, { act: 'r5-qmark' }); return true;
    case 'r5-copyok': { var from = type5(s.copy); if (from) s.d.charges = draftOf5(from).charges; s.ask = ''; s.copy = ''; renderFrame(f, null); return true; }
    case 'r5-copyno': s.ask = ''; s.copy = ''; renderFrame(f, null); return true;
    case 'r5-typesave': saveType5(f, false); return true;
    case 'r5-ttheirs': case 'r5-tmine': { /* Keep mine: a field you did not touch takes the newer value, so nobody's charge change is undone by accident */
      var tn = type5(s.name); if (!tn) return true; var now = draftOf5(tn), was = JSON.parse(s.orig), mine = s.d;
      s.d = draftOf5(tn); if (act === 'r5-tmine') Object.keys(now).forEach(function (k) { if (k !== 'rate' && JSON.stringify(mine[k]) !== JSON.stringify(was[k])) s.d[k] = mine[k]; });
      s.orig = JSON.stringify(now); s.ver = tn.ver; s.clash = false; s.err = {}; renderFrame(f, null); return true;
    }
    case 'r5-offok': saveType5(f, true); return true;
    case 'r5-offno': s.ask = ''; s.d.on = true; renderFrame(f, null); return true;
    case 'r5-leave': f.sheet = null; renderFrame(f, null); return true;
    case 'r5-stay': s.ask = ''; renderFrame(f, null); return true;
    case 'r5-toprices': if (s && s.t === 'r5type' && dirtyType5(s)) { s.ask = 'leave'; renderFrame(f, null); return true; } f.sheet = null; f.toasts = []; go(f, 'prices'); return true;
    case 'r5-opt': { var kv = arg.split('|'); draftSet5(f)[kv[0]] = kv[1]; renderFrame(f, { act: 'r5-opt', arg: arg }); return true; }
    case 'r5-setsave': saveSettings5(f); return true;
    case 'r5-gsave': { var st = R5S.stash; f.sheet = null; R5S.stash = null; if (Object.keys(setErr5(f.screen.sd)).length) { f.screen.tried = true; renderFrame(f, null); } else saveSettings5(f, st); return true; }
    case 'r5-gleave': { var st2 = R5S.stash; f.sheet = null; R5S.stash = null; f.screen.sd = null; if (st2) replay(st2); return true; }
    case 'r5-look': look6open(f, arg); return true; /* Round 6: a new page, not a sheet */
    case 'r5-use': if (!off5()) ask5(f, { t: 'r5use', k: arg }); return true;
    case 'r5-useok': f.sheet = null; if (R5S.look !== arg) { R5S.look = arg; write5(); log5('settings', 'changed the shop look to ' + lookName5(arg) + '.'); } renderAll(); toast(f, pt('Customers see ' + lookName5(arg) + ' now.')); return true;
  }
  return actB5(f, act, arg);
}
/* the same tap again. The unsaved-changes questions are still asked, unless they were answered already. */
function tap5(st, by) { if (by) return replay(st); var b = document.createElement('button'); b.dataset.act = st.act; if (st.arg != null) b.dataset.arg = st.arg; st.f.el.appendChild(b); b.click(); b.remove(); }
var _act5 = R3.act;
R3.act = function (f, act, arg, b, ev) {
  var sh5 = f.sheet;
  if ((/^(practice-on|practice-off|r5-practice)$/.test(act) || arg === 'practice' && (act === 'nav' || act === 'menu')) && !settle5()) {
    if (wait5) return true; wait5 = true; var by5 = R3S.bypass;
    setTimeout(function () { if (wait5) toast(f, pt('Finishing your save first.')); }, 800);
    R5.whenSaved(function () { wait5 = false; tap5({ f: f, act: act, arg: arg }, by5); }); return true;
  }
  if (f.sheet && f.sheet !== sh5) return true; /* saving what was typed needs an answer first */
  /* the unsaved-changes guard on Settings (back, nav, search) */
  if (!R3S.bypass && f.screen.n === 'settings' && NAV5[act] && !f.sheet && !(act === 'nav' && (arg === 'more' || arg === 'add'))) {
    var n = changes5(f).length; if (n) { R5S.stash = { f: f, act: act, arg: arg }; ask5(f, { t: 'r5guard', n: n }); return true; }
  }
  if (!R3S.bypass && f.screen.n === 'settings' && act === 'menu' && changes5(f).length && f.sheet) { R5S.stash = { f: f, act: act, arg: arg }; ask5(f, { t: 'r5guard', n: changes5(f).length }); return true; }
  if (!R3S.bypass && f.screen.n === 'settings' && LEAVE5[act] && changes5(f).length) { R5S.stash = { f: f, act: act, arg: arg }; ask5(f, { t: 'r5guard', n: changes5(f).length }); return true; }
  if (GATE5[act] && R3S.signedOut) { gate5(f, act); return true; }
  if ((act === 'nav' || act === 'menu') && arg === 'help') { go(f, 'help'); return true; }
  if (act === 'check' && arg.indexOf('gs-lists|') === 0) S.checked['gs-lists'] = true;
  if (act === 'check') { var c = arg.split('|'); if (c[1] === 'add') { openQA(f); return true; } if (c[1] === 'cats') { go(f, 'cats', { part5: 'types' }); if (S.role !== 'editor') openType5(f, null); return true; } go(f, c[1]); return true; }
  if (act.indexOf('r5-') === 0) return act5(f, act, arg);
  return _act5(f, act, arg, b, ev);
};
window.addEventListener('beforeunload', function (e) { if (['phone', 'computer'].some(function (k) { var f = F[k]; return (f.screen.n === 'settings' && changes5(f).length) || (f.sheet && f.sheet.t === 'r5type' && dirtyType5(f.sheet)) || (f.sheet && f.sheet.t === 'r5list' && dirtyList5(f.sheet)); })) { e.preventDefault(); e.returnValue = ''; } });
function input5(e) {
  var t = e.target; if (!t.dataset || !t.dataset.r5) return;
  var fe = t.closest('.frame'); if (!fe) return; var f = F[fe.dataset.frame], s = f.sheet, k = t.dataset.r5.split('|');
  var check = t.type === 'checkbox', pick = t.tagName === 'SELECT';
  if ((e.type === 'change') !== (check || pick || t.type === 'date')) return;
  var v = check ? t.checked : t.value, key = { fid: t.dataset.fid, pos: t.selectionStart };
  if (s && s.t === 'r5back') { s.reason = v; if (v.length > NOTE_MAX5 - 110) renderFrame(f, key); return; }
  if (s && s.t === 'r5type') {
    if (k[0] === 'copy') { s.copy = v; if (v) { if (s.d.charges.length) s.ask = 'copy'; else { s.d.charges = draftOf5(type5(v)).charges; s.copy = ''; } } else s.ask = ''; }
    else if (k[0] === 'cn') s.d.charges[+k[1]].n = v; else if (k[0] === 'ca') s.d.charges[+k[1]].a = v; else if (k[0] === 'ck') s.d.charges[+k[1]].k = v;
    else s.d[k[0]] = v;
    s.err = {}; renderFrame(f, key); return;
  }
  if (s && s.t === 'r5list') { if (k[0] === 'ladd') s.add = v; else if (k[0] === 'lv') s.rows[+k[1]].v = v; s.err = ''; renderFrame(f, key); return; }
  if (s && s.t === 'r5padd') { s.d[k[0] === 'pname' ? 'name' : 'email'] = v; s.err = {}; renderFrame(f, key); return; }
  if (f.screen.n === 'help' && k[0] === 'helpq') { f.screen.q5 = v; renderFrame(f, key); return; }
  if (f.screen.n === 'history' && /^h(from|to)$/.test(k[0])) { hf5(f)[k[0].slice(1)] = v; hf5(f).n = 50; renderFrame(f, key); return; }
  if (f.screen.n === 'settings') { draftSet5(f)[k[0]] = k[0] === 'gstNo' ? String(v).toUpperCase() : v; renderFrame(f, key); }
}
document.addEventListener('keydown', function (e) { var t = e.target; if (e.key === 'Enter' && t.dataset && t.dataset.r5 === 'ladd') { e.preventDefault(); addValue5(F[t.closest('.frame').dataset.frame]); } });
document.addEventListener('input', input5);
document.addEventListener('change', input5);

/* ============================== Part B: shared ============================== */
var other5 = function () { return S.role === 'manager' ? 'Asha' : 'Ravi'; };
var me5 = function () { return { owner: 'asha', manager: 'ravi', editor: 'meena' }[S.role]; };
var myName5 = function () { return { owner: 'Asha', manager: 'Ravi', editor: 'Meena' }[S.role]; };
function log5(kind, text, to) { R5S.hist.unshift({ day: 0, at: S.now, who: myName5(), kind: kind, text: myName5() + ' ' + text, to: to || null }); }
/* a product page save or publish. Field saves repeat, so the same line twice running is kept once. In Practice the list is the practice one, dropped on exit. */
function plog5(p, verb, kind) {
  var text = verb + ' ' + p.code + '.', top = R5S.hist[0];
  if (!(top && top.day === 0 && top.text === myName5() + ' ' + text)) log5(kind || 'products', text, { code: p.code });
}
/* on a computer "?" sits on the title line; a phone has it in the top bar */
function head5(f, t, sub) { return f.k === 'computer' ? pageH(t, sub).replace(/<h1 class="h1">[^<]*<\/h1>/, function (h) { return '<div class="r5titlerow">' + h + btn5('?', 'openhelp', null, 'qbtn', ' aria-label="Help for this screen"') + '</div>'; }) : pageH(t, sub); }
function state5x(f, title, what) {
  if (f.loading || R3S.showLoading) return head5(f, title) + apSkel5();
  if (R5S.scrFail) return head5(f, title) + '<div class="r4err" role="alert"><p>Could not load ' + what + '. Try again.</p>' + btn5('Try again', 'r5-scrretry') + '</div>';
  return '';
}
var needNet5 = function () { return off5() ? '<span class="reason">Needs a connection</span>' : ''; };

/* ============================== Size lists and tags ============================== */
function vals5(a) { return a.map(function (x) { return { v: x[0], used: x[1], retired: !!x[2] }; }); }
function lists5data() {
  var l = function (id, kind, name, used, values) { return { id: id, kind: kind, name: name, used: used, ver: 1, values: vals5(values) }; };
  return [
    l('ring', 'size', 'Ring sizes', 24, [['7', 6], ['8', 9], ['9', 8], ['10', 7], ['11', 3], ['12', 0]]),
    l('anklet', 'size', 'Anklet length', 31, [['10 in', 14], ['10.5 in', 17], ['11 in', 9]]),
    l('occ', 'occ', 'Occasions', 40, [['Wedding', 18], ['Daily wear', 22], ['Festival', 11], ['Gifting', 6], ['Baby shower', 2, true], ['Office', 1, true]]),
    l('sty', 'sty', 'Styles', 36, [['Traditional', 20], ['Minimal', 12], ['Temple', 4], ['Antique', 0]])
  ];
}
var list5 = function (id) { return R5S.lists.filter(function (l) { return l.id === id; })[0]; };
var usedN5 = function (n) { return S.brandNew ? 0 : n; };
function lists5(f) {
  if (S.role === 'editor') return refused5('Size lists and tags');
  var st = state5x(f, 'Size lists and tags', 'the lists'); if (st) return st;
  var jumps = '<div class="seg4 r5chips r5jumps" role="group" aria-label="Jump to">' + [['size', 'Sizes'], ['occ', 'Occasions'], ['sty', 'Styles']].map(function (x) { return btn5(x[1], 'r5-jump', x[0], 'chip'); }).join('') + '</div>';
  var sizes = R5S.lists.filter(function (l) { return l.kind === 'size'; }).map(function (l) {
    var on = l.values.filter(function (v) { return !v.retired; }).map(function (v) { return v.v; });
    return '<button type="button" class="r5row" data-act="r5-list" data-arg="' + l.id + '"><span class="r5grow"><strong>' + esc(l.name) + '</strong><span class="r5sub">' + esc(on.join(', ')) + '</span></span><span class="r5end">Used by ' + prods5(usedN5(l.used)) + '</span>' + ic('chev') + '</button>';
  }).join('');
  var tags = ['occ', 'sty'].map(function (id) {
    var l = list5(id), on = l.values.filter(function (v) { return !v.retired; }), off = l.values.length - on.length;
    return '<section class="r5sect" data-sec5="' + id + '"><h2>' + l.name + '</h2><ul class="r5tags">' + on.map(function (v) { return '<li>' + esc(v.v) + '</li>'; }).join('') + '</ul>' + (off ? '<p class="sub">Retired (' + off + ')</p>' : '') + '<div class="btn-row">' + btn5('Edit ' + l.name.toLowerCase(), 'r5-list', id) + '</div></section>';
  }).join('');
  return head5(f, 'Size lists and tags') + (off5() ? '<p class="r5off">Offline. You can look; saving needs a connection.</p>' : '') + jumps + '<section class="r5sect" data-sec5="size"><h2>Sizes</h2><div class="list r5rows">' + sizes + '</div></section>' + tags;
}
var draftList5 = function (l) { return l.values.map(function (v) { return { v: v.v, was: v.v, used: usedN5(v.used), retired: v.retired }; }); };
/* what the other person added since this sheet was opened, and mine does not have */
var added5 = function (s) { var had = JSON.parse(s.orig).map(function (x) { return x[0].toLowerCase(); }), mine = s.rows.map(function (r) { return r.v.trim().toLowerCase(); }); return draftList5(list5(s.id)).filter(function (r) { var k = r.v.toLowerCase(); return had.indexOf(k) < 0 && mine.indexOf(k) < 0; }); };
var sigList5 = function (rows) { return JSON.stringify(rows.map(function (r) { return [r.v, !!r.retired]; })); };
/* the question is at the top of a sheet that may be scrolled: bring it into view, on the answer that loses nothing */
function showClash5(f, s) { s.clash = true; renderFrame(f, null); var q = f.el.querySelector('.sheet .r5ask'), k = q && q.querySelector('.btn:not(.primary)'); if (k) k.focus(); if (q) q.scrollIntoView({ block: 'center' }); }
function openList5(f, id) {
  var l = list5(id); if (!l) return;
  f.opener = currentKey(f); var rows = draftList5(l);
  f.sheet = { t: 'r5list', id: id, ver: l.ver, rows: rows, orig: sigList5(rows), add: '', err: '', ask: '', clash: false, busy: false, tok: 'r5l' + (++R5S.tok) };
  renderFrame(f, null); var el = f.el.querySelector('.sheet .icon-btn'); if (el) el.focus();
}
var dirtyList5 = function (s) { return sigList5(s.rows) !== s.orig || !!s.add.trim(); };
function listErr5(rows) {
  var seen = {}, live = 0;
  for (var i = 0; i < rows.length; i++) {
    var v = rows[i].v.trim(), k = v.toLowerCase();
    if (!v) return 'Give every value a name.';
    if (v.length > 40) return 'Keep a value to 40 characters.';
    if (seen[k]) return '"' + v + '" is already in this list.';
    seen[k] = 1; live++;
  }
  return live > 60 ? 'A list holds 60 values.' : '';
}
function addValue5(f) {
  var s = f.sheet, v = s.add.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!v) return;
  var e = listErr5(s.rows.concat([{ v: v }]));
  if (e) { s.err = e; renderFrame(f, null); return; }
  s.rows.push({ v: v, was: null, used: 0, retired: false }); s.add = ''; s.err = '';
  renderFrame(f, null); var el = f.el.querySelector('[data-fid="r5-ladd"]'); if (el) el.focus();
}
function listSheet5(f, s) {
  var l = list5(s.id), size = l.kind === 'size';
  var live = [], gone = [];
  s.rows.forEach(function (r, i) { (r.retired ? gone : live).push([r, i]); });
  var row = function (x, k) {
    var r = x[0], i = x[1];
    var end = !r.used && (size || r.was == null) ? btn5('Remove', 'r5-ldel', i, 'btn', ' aria-label="Remove ' + esc(r.v) + '"') : btn5('Retire', 'r5-lretire', i, 'btn', ' aria-label="Retire ' + esc(r.v) + '"');
    return '<li class="r5val">' + inp5('lv|' + i, r.v, { fid: 'lv' + i, label: 'Value ' + (k + 1), max: 40 }) +
      btn5('↑', 'r5-lup', i, 'icon-btn', ' aria-label="Move ' + esc(r.v) + ' up"' + dis5(k === 0)) + btn5('↓', 'r5-ldown', i, 'icon-btn', ' aria-label="Move ' + esc(r.v) + ' down"' + dis5(k === live.length - 1)) + end + '</li>';
  };
  var body = '<div class="form">' +
    (s.clash ? '<div class="r5ask" role="alert"><p>' + other5() + ' saved this list at 10:41. Look again.</p>' + (added5(s).length ? '<p class="sub">Keep mine also keeps what they added: ' + esc(added5(s).map(function (r) { return r.v; }).join(', ')) + '.</p>' : '') + '<div class="btn-row">' + btn5('Use theirs', 'r5-ltheirs', null, 'btn primary') + btn5('Keep mine', 'r5-lmine') + '</div></div>' : '') +
    '<div class="r5addrow"><label>Add ' + (size ? 'a size' : 'a value') + inp5('ladd', s.add, { max: 40 }) + '</label>' + btn5(size ? 'Add size' : 'Add', 'r5-ladd') + '</div>' + err5(s.err) +
    '<ul class="r5vals">' + live.map(row).join('') + '</ul>' +
    (gone.length ? '<div class="fgrp"><span class="fl">Retired (' + gone.length + ')</span><ul class="r5vals">' + gone.map(function (x) { var r = x[0]; return '<li class="r5val r5ret"><span class="r5grow"><strong>' + esc(r.v) + '</strong><span class="r5sub">' + (r.used ? 'Used by ' + prods5(r.used) + '. They keep it; new products can\'t pick it.' : 'New products can\'t pick it.') + '</span></span>' + btn5('Bring back', 'r5-lback', x[1], 'btn', ' aria-label="Bring back ' + esc(r.v) + '"') + '</li>'; }).join('') + '</ul></div>' : '') + '</div>';
  var foot = s.ask === 'leave'
    ? '<p role="alert">List not saved.</p><div class="btn-row">' + btn5('Save', 'r5-lsave', null, 'btn primary') + btn5('Leave', 'r5-leave') + btn5('Stay', 'r5-stay') + '</div>'
    : '<div class="btn-row">' + btn5(s.busy ? 'Saving…' : 'Save list', 'r5-lsave', null, 'btn primary', dis5(off5() || s.busy || s.clash || !dirtyList5(s))) + '</div>' + needNet5();
  return { title: l.name, cls: f.k === 'computer' ? 'sheet dialog right r5side' : 'sheet full', body: body, foot: foot };
}
function saveList5(f) {
  var s = f.sheet; if (!s || s.t !== 'r5list' || s.busy || s.clash || off5() || S.role === 'editor' || R5S.done[s.tok]) return;
  var l = list5(s.id);
  s.ask = '';
  if (R3S.signedOut) { keepSheet5(f); return; }
  if (s.add.trim()) { addValue5(f); if (s.err) return; }
  s.err = listErr5(s.rows); if (s.err) { renderFrame(f, null); return; }
  if (R5S.listClash) { /* someone else saved first: their copy is stored before this save is looked at */
    R5S.listClash = false; l.ver++; l.values.push({ v: l.kind === 'size' ? (l.id === 'ring' ? '6' : '12 in') : 'Party', used: 0, retired: false });
  }
  if (s.ver !== l.ver) { showClash5(f, s); return; }
  R5S.done[s.tok] = 1; s.busy = true; renderFrame(f, null);
  run5(function () {
    l.values = s.rows.map(function (r) { return { v: r.v.trim(), used: r.used, retired: !!r.retired }; }); l.ver++; write5(); log5('lists', 'changed the list ' + l.name + '.');
    S.checked['gs-lists'] = true;
    if (f.sheet === s) f.sheet = null;
    renderAll(); toast(f, pt('Saved ' + l.name + '.'));
  }, 250);
}

/* ============================== People ============================== */
var ROLES5 = [['owner', 'Owner', 'everything'], ['manager', 'Manager', 'prices need your approval'], ['editor', 'Catalog Editor', 'products and stock, no prices']];
var roleWord5 = function (k) { return ROLES5.filter(function (r) { return r[0] === k; })[0][1]; };
function people5data() {
  var p = function (id, name, email, role, state, last) { return { id: id, name: name, email: email, role: role, state: state, last: last, ver: 1 }; };
  return [p('asha', 'Asha', 'asha@example.com', 'owner', 'active', '10:42'), p('ravi', 'Ravi', 'ravi@example.com', 'manager', 'active', '10:42'), p('meena', 'Meena', 'meena@example.com', 'editor', 'active', '09:15'),
    p('divya', 'Divya', 'divya@example.com', 'editor', 'temp', ''), p('suresh', 'Suresh', 'suresh@example.com', 'manager', 'off', '2 Dec')];
}
var person5 = function (id) { return R5S.people.filter(function (p) { return p.id === id; })[0]; };
var owners5 = function () { return R5S.people.filter(function (p) { return p.role === 'owner' && p.state !== 'off'; }).length; };
/* what the server would refuse; '' means allowed. newRole null means switching off. */
function guard5(p, newRole) {
  if (S.role !== 'owner') return 'This is for the Owner. Ask Asha.';
  if (p.role === 'owner' && newRole !== 'owner' && owners5() < 2) return p.name + ' is the only Owner. Add another Owner first.';
  if (p.id === me5()) return 'You can\'t change your own role or switch yourself off.';
  return '';
}
var stateLine5 = function (p) { return p.state === 'off' ? 'Switched off' : p.state === 'temp' ? 'Temporary password, not used yet' : 'Active · last in ' + p.last; };
function staff5(f) {
  if (S.role !== 'owner') return refused5('People');
  var st = state5x(f, 'People', 'people'); if (st) return st;
  var rows = R5S.people.map(function (p) {
    return '<div class="r5row r5person' + (p.state === 'off' ? ' r5offrow' : '') + '" data-person="' + p.id + '"><span class="avatar">' + esc(p.name.charAt(0)) + '</span><span class="r5grow"><strong>' + esc(p.name) + (p.id === me5() ? ' <span class="r5you">You</span>' : '') + '</strong><span class="r5sub mono">' + esc(p.email) + '</span><span class="r5sub">' + roleWord5(p.role) + ' · ' + stateLine5(p) + '</span></span>' + btn5(ic('more'), 'r5-person', p.id, 'icon-btn', ' aria-label="Actions for ' + esc(p.name) + '"') + '</div>';
  }).join('');
  return head5(f, 'People', '<p class="r5head">' + btn5(ic('plus') + 'Add person', 'r5-padd', null, 'btn primary', dis5(off5())) + needNet5() + '</p>') + '<div class="list r5rows">' + rows + '</div>' +
    '<p class="sub r5foot r5slot" data-future="orders">Fulfilment and Support roles come later, with orders.</p>';
}
var sheetSide5 = function (f) { return f.k === 'computer' ? 'sheet dialog right r5side' : 'sheet full'; };
var roleSeg5 = function (cur) { return '<div class="fgrp"><span class="fl">Role</span><div class="r5roles" role="group" aria-label="Role">' + ROLES5.map(function (r) { return '<button type="button" class="chip r5role" data-act="r5-prole" data-arg="' + r[0] + '" aria-pressed="' + (cur === r[0]) + '"><strong>' + r[1] + '</strong><span>' + r[2] + '</span></button>'; }).join('') + '</div></div>'; };
function peopleSheet5(f, s) {
  var p = s.id ? person5(s.id) : null, two = function (label, act, busyLabel) { return '<div class="btn-row">' + btn5(s.busy ? busyLabel : label, act, null, 'btn primary', dis5(off5() || s.busy)) + btn5('Go back', 'closesheet') + '</div>' + needNet5(); };
  if (s.t === 'r5pm') {
    var self = p.id === me5(), items = [];
    if (!self) items.push(['role', 'Change role'], ['reset', 'New temporary password']);
    items.push(['auth', 'Reset authenticator']);
    if (!self) items.push(p.state === 'off' ? ['on', 'Switch on'] : ['off', 'Switch off']);
    var why = self ? '<p class="reason">You can\'t change your own role or switch yourself off.</p>' + (owners5() < 2 && p.role === 'owner' ? '<p class="r5flag">' + esc(p.name) + ' is the only Owner. Add another Owner first.</p>' : '') : '';
    return { title: esc(p.name), body: why + items.map(function (x) { return '<button type="button" class="menu-item" data-act="r5-pdo" data-arg="' + x[0] + '"' + dis5(off5()) + '>' + x[1] + '</button>'; }).join('') + needNet5(), foot: '' };
  }
  if (s.t === 'r5padd') {
    var who = s.d.name.trim().split(/\s+/)[0];
    var body = '<div class="form"><label>Name' + inp5('pname', s.d.name, { max: 60, err: s.err.name }) + err5(s.err.name) + '</label><label>Email' + inp5('pemail', s.d.email, { mode: 'email', max: 120, err: s.err.email }) + err5(s.err.email) + '</label>' + roleSeg5(s.d.role) + '</div>';
    return keptLine5(s, { title: 'Add person', cls: sheetSide5(f), body: body, foot: '<div class="btn-row">' + btn5(s.busy ? 'Adding…' : who ? 'Add ' + esc(who) : 'Add person', 'r5-paddok', null, 'btn primary', dis5(off5() || s.busy)) + '</div>' + needNet5() });
  }
  if (s.t === 'r5pw') return { title: 'Temporary password', body: '<p>Give ' + esc(p.name) + ' this temporary password. It shows once.</p><p class="r5pw mono" data-pw5>' + esc(s.pw) + '</p>' + (s.copied ? '<p class="sub">Copied.</p>' : '') + '<p class="sub">' + esc(p.name) + ' changes it at first sign-in.</p>', foot: '<div class="btn-row">' + btn5('Copy', 'r5-pcopy') + btn5('Done', 'r5-pdone', null, 'btn primary') + '</div>' };
  if (s.t === 'r5prolesheet') {
    var out = s.role !== p.role ? '<p class="r5flag">' + esc(p.name) + ' is signed out everywhere.</p>' : '';
    return { title: 'Change role: ' + esc(p.name), cls: sheetSide5(f), body: '<div class="form">' + (s.msg ? '<p class="r5flag" role="alert">' + esc(s.msg) + '</p>' : '') + roleSeg5(s.role) + out + '</div>', foot: '<div class="btn-row">' + btn5(s.busy ? 'Changing…' : 'Change role', 'r5-proleok', null, 'btn primary', dis5(off5() || s.busy || s.role === p.role)) + btn5('Go back', 'closesheet') + '</div>' + needNet5() };
  }
  if (s.t === 'r5poff') return { title: 'Switch ' + esc(p.name) + ' off?', body: '<p class="r5flag">' + esc(p.name) + ' is signed out everywhere.</p><p class="sub">Nothing is deleted. You can switch them on again.</p>', foot: two('Switch off', 'r5-poffok', 'Switching off…') };
  if (s.t === 'r5pon') return { title: 'Switch ' + esc(p.name) + ' on?', body: '<p>They can sign in again.</p>', foot: two('Switch on', 'r5-ponok', 'Switching on…') };
  if (s.t === 'r5preset') return { title: 'New temporary password?', body: '<p>' + esc(p.name) + '\'s old password stops working.</p>', foot: two('Make a new one', 'r5-presetok', 'Making…') };
  if (s.t === 'r5pauth') return { title: 'Reset authenticator?', body: '<p>' + esc(p.name) + ' sets up the code app again at next sign-in.</p>', foot: two('Reset authenticator', 'r5-pauthok', 'Resetting…') };
  return null;
}
/* made-up samples only: never stored, never logged */
var samplePw5 = function () { return S.practice ? 'practice-only' : 'SAMPLE-made-up-' + (++R5S.tok); };
/* one decision per sheet: a second tap does nothing */
function once5(f, work) {
  var s = f.sheet; if (!s || s.busy || off5() || S.role !== 'owner' || R5S.done[s.tok]) return;
  R5S.done[s.tok] = 1; s.busy = true; renderFrame(f, null);
  run5(function () { work(s); renderAll(); }, 250);
}
function addPerson5(f) {
  var s = f.sheet; if (!s || s.t !== 'r5padd' || s.busy) return;
  var name = s.d.name.trim(), email = s.d.email.trim().toLowerCase();
  s.err = {};
  if (!name) s.err.name = 'Add a name.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) s.err.email = 'Type an email address.';
  else if (R5S.people.some(function (p) { return p.email === email; })) s.err.email = 'Already used by another person.';
  if (s.err.name || s.err.email) { renderFrame(f, null); return; }
  once5(f, function () {
    var p = { id: 'p' + (++R5S.tok), name: S.practice ? name + ' (practice)' : name, email: email, role: s.d.role, state: 'temp', last: '', ver: 1 };
    R5S.people.push(p); write5(); log5('people', 'added ' + p.name + ' as ' + roleWord5(p.role) + '.');
    if (f.sheet === s) f.sheet = { t: 'r5pw', id: p.id, pw: samplePw5() };
    toast(f, pt('Added ' + p.name + '.'));
  });
}

/* ============================== History ============================== */
var KINDS5 = [['all', 'All'], ['prices', 'Prices'], ['products', 'Products'], ['types', 'Silver types'], ['settings', 'Settings'], ['people', 'People'], ['signin', 'Sign-in']];
var WHEN5 = [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['pick', 'Pick dates']];
function hist5data() {
  var out = [], e = function (day, at, who, kind, text, o) { out.push(Object.assign({ day: day, at: at, who: who, kind: kind, text: text, to: null }, o || {})); };
  var rows = []; for (var i = 1; i <= 38; i++) rows.push('RNG-' + String(i).padStart(4, '0') + ' ₹' + (640 + i * 10) + ' → ₹' + (670 + i * 10));
  e(0, '10:42', 'Ravi', 'prices', 'Ravi asked to change RNG-0007 to ₹1,290.', { to: { code: 'RNG-0007' } });
  e(0, '10:31', 'Ravi', 'signin', 'Ravi signed in.');
  e(0, '10:12', 'Asha', 'prices', 'Asha published 38 prices (rate ₹92).', { batch: rows });
  e(0, '09:58', 'Asha', 'prices', 'Asha sent back the price of GFT-0004.', { to: { code: 'GFT-0004' } });
  e(0, '09:40', 'Meena', 'products', 'Meena changed the stock of ANK-0142.', { to: { code: 'ANK-0142' } });
  e(0, '09:15', 'Meena', 'signin', 'Meena signed in.');
  e(1, '18:20', 'Asha', 'types', 'Asha changed the charges of 92.5% plain.', { to: { type: '92.5% plain' } });
  e(1, '17:05', 'Asha', 'settings', 'Asha changed rounding to nearest ₹10.');
  e(3, '12:00', 'Asha', 'people', 'Asha switched Suresh off.');
  var verbs = [['products', 'changed the stock of'], ['products', 'edited'], ['prices', 'asked to change the price of'], ['products', 'added a photo to']];
  var who = ['Meena', 'Ravi', 'Asha'], codes = ['ANK-0142', 'RNG-0007', 'RNG-0012', 'GFT-0004'];
  for (var n = 0; n < 130; n++) {
    var v = verbs[n % 4], w = v[0] === 'prices' ? 'Ravi' : who[n % 3], c = codes[n % 4];
    e(1 + Math.floor(n / 5), (18 - n % 5 * 2) + ':' + String(10 + n % 45).padStart(2, '0'), w, v[0], w + ' ' + v[1] + ' ' + c + '.', { to: { code: c } });
  }
  return out.map(function (x, i) { x.seq = i; return x; }).sort(function (a, b) { return a.day - b.day || (b.at > a.at ? 1 : b.at < a.at ? -1 : a.seq - b.seq); });
}
var hf5 = function (f) { if (!f.screen.hf) f.screen.hf = { what: 'all', who: 'all', when: '30', from: '2026-12-01', to: '2026-12-23', n: 50, open: {} }; return f.screen.hf; };
var dayOf5 = function (iso) { return Math.round((Date.UTC(2026, 11, 23) - Date.parse(iso + 'T00:00:00Z')) / 86400000); };
var dayWord5 = function (d) { return new Date(Date.UTC(2026, 11, 23 - d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
function histRows5(h) {
  if (S.brandNew) return [];
  return R5S.hist.filter(function (x) {
    if (h.what !== 'all' && x.kind !== h.what) return false;
    if (h.who !== 'all' && x.who !== h.who) return false;
    if (h.when === 'today') return x.day === 0;
    if (h.when === '7') return x.day < 7;
    if (h.when === '30') return x.day < 30;
    var from = dayOf5(h.from), to = dayOf5(h.to); return !(x.day > from || x.day < to);
  });
}
var WHO5 = [['all', 'Everyone'], ['Asha', 'Asha'], ['Ravi', 'Ravi'], ['Meena', 'Meena']];
var HDEF5 = { what: 'all', who: 'all', when: '30' };
var hbad5 = function (h) { return h.when === 'pick' && !(h.from && h.to && h.from <= h.to); };
function hfilters5(h) {
  return hchips5('What', 'what', KINDS5, h.what) + hchips5('Who', 'who', WHO5, h.who) + hchips5('When', 'when', WHEN5, h.when) +
    (h.when === 'pick' ? '<div class="r5dates"><label>From<input type="date" class="field" data-r5="hfrom" data-fid="r5-hfrom" value="' + h.from + '"></label><label>To<input type="date" class="field" data-r5="hto" data-fid="r5-hto" value="' + h.to + '"></label></div>' + (hbad5(h) ? err5('"From" must be on or before "To".') : '') : '');
}
var hword5 = function (h, k) { if (k === 'when' && h.when === 'pick') return h.from && h.to ? dayWord5(dayOf5(h.from)) + ' to ' + dayWord5(dayOf5(h.to)) : 'Pick dates'; return ({ what: KINDS5, who: WHO5, when: WHEN5 })[k].filter(function (o) { return o[0] === h[k]; })[0][1]; };
/* phone: one Filters button, with the filters in use shown under it, as on Products */
function hfold5(h) {
  var on = Object.keys(HDEF5).filter(function (k) { return h[k] !== HDEF5[k]; });
  return '<div class="r5hbar"><button type="button" class="btn" data-act="r5-hfil">Filters' + (on.length ? ' (' + on.length + ')' : '') + '</button><span class="reason">' + esc(h.when === HDEF5.when ? 'Last 30 days' : '') + '</span></div>' +
    (on.length ? '<div class="r4act" role="group" aria-label="Active filters">' + on.map(function (k) { return '<button type="button" class="chip r4rm" data-act="r5-hclear" data-arg="' + k + '" aria-label="Remove filter ' + esc(hword5(h, k)) + '">' + esc(hword5(h, k)) + ' ' + ic('close') + '</button>'; }).join('') + '</div>' : '') +
    (hbad5(h) ? err5('"From" must be on or before "To".') : '');
}
var hchips5 = function (label, key, opts, cur) { return '<div class="fgrp r5hf"><span class="fl">' + label + '</span><div class="r5wrapchips" role="group" aria-label="' + label + '">' + opts.map(function (o) { return '<button type="button" class="chip" data-act="r5-hf" data-arg="' + key + '|' + o[0] + '" aria-pressed="' + (cur === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>'; };
function history5(f) {
  if (S.role === 'editor') return refused5('History');
  var st = state5x(f, 'History', 'history'); if (st) return st;
  var h = hf5(f), all = histRows5(h), shown = all.slice(0, h.n);
  var bad = hbad5(h);
  var filters = f.k === 'phone' ? hfold5(h) : hfilters5(h);
  var list = shown.map(function (x, i) {
    var key = x.day + x.at + x.text, open = h.open[key], code = x.to && x.to.code && P(x.to.code), type = x.to && x.to.type && type5(x.to.type);
    var go5 = code ? btn5(ic('chev'), 'product', x.to.code, 'icon-btn', ' aria-label="Open ' + x.to.code + '"') : type ? btn5(ic('chev'), 'r5-htype', x.to.type, 'icon-btn', ' aria-label="Open ' + esc(x.to.type) + '"') : '';
    return '<li class="r5ev"><span class="r5time mono">' + (x.day ? dayWord5(x.day) + '<br>' : '') + x.at + '</span><span class="avatar">' + x.who.charAt(0) + '</span><span class="r5grow"><span>' + esc(x.text) + '</span>' +
      (x.batch ? btn5(open ? 'Hide ' + x.batch.length : 'Show ' + x.batch.length, 'r5-hopen', i, 'link', ' aria-expanded="' + !!open + '"') + (open ? '<span class="r5batch mono">' + x.batch.map(function (b) { return '<span>' + b + '</span>'; }).join('') + '</span>' : '') : '') + '</span>' + go5 + '</li>';
  }).join('');
  var body = bad ? '' : shown.length ? '<ul class="r5hist">' + list + '</ul><p class="sub r5foot">' + shown.length + ' of ' + all.length + '</p>' + (all.length > shown.length ? btn5('Show 50 more', 'r5-hmore') : '') : '<p class="empty">Nothing in this period.</p>';
  return head5(f, 'History') + (off5() ? '<p class="r5off">Offline. Showing history up to 10:42.</p>' : '') + filters + body;
}

/* ============================== Help and Practice ============================== */
var TOPICS5 = [
  ['add', 'Add a product', 'today', 'Tap Add product. Add a photo, a name, a price and how many you have. Save as draft if something is missing; customers see it only after you publish. Copy last product helps when the next piece is nearly the same.'],
  ['photos', 'Photos', 'products', 'Use a plain background and good light. Add the whole piece first, then close details. You can add several and change their order. A photo that is too big is refused with the reason, and the others still upload.'],
  ['stock', 'Sizes and stock', 'products', 'One size is the default. For rings, pick the ring size list and type how many you have of each. The Low stock chip on Products shows what is running out.'],
  ['prices', 'Prices and rounding', 'prices', 'Prices are typed before tax. GST is added on top once it is switched on. Rounding happens before GST. Changing rounding or GST never changes a saved price by itself: you review them in Prices.'],
  ['rate', 'Rate change', 'prices', 'When silver moves, open Prices, Rate change. Type the new rate, look at each new price, then publish. Nothing reaches customers until you publish.'],
  ['offers', 'Offers', 'prices', 'An offer lowers prices for a set time. Choose the products, the amount and the dates. It ends by itself and the old price comes back.'],
  ['approvals', 'Approvals', 'approvals', 'A Manager\'s price or silver type change waits for the Owner. The Owner approves it or sends it back with a reason. Approving is live at once; to go back, send another change.'],
  ['types', 'Silver types', 'cats', 'A silver type holds the rate per gram, purity, finish and making charges. After it is made, the rate changes only in Prices, Rate change. A type is switched off, never deleted.'],
  ['lists', 'Size lists', 'lists', 'Size lists, occasions and styles fill the choices on a product. Use the arrows to change the order. A value in use is retired, not deleted: products keep it.'],
  ['people', 'People', 'staff', 'The Owner adds people and hands over a temporary password, shown once. Changing a role or switching someone off signs them out everywhere. There is always one Owner.'],
  ['history', 'History', 'history', 'History lists what was done, by whom and when. Pick what, who and when. It is read only: nothing in it can be changed or removed.'],
  ['settings', 'Settings', 'settings', 'Settings holds rounding, GST, the low stock limit, the WhatsApp number and the shop look. Change what you need, then tap Save once. Changing rounding or GST never changes a saved price: you review them in Prices. Only the Owner opens Settings.'],
  ['practice', 'Practice', 'today', 'Practice is a copy of the shop to try things in. Nothing there reaches customers. Messages start with "Practice:". Leave it with Exit practice and everything you did there is gone.'],
  ['signin', 'Signing in', 'today', 'Sign in with your email and password, then the code from your app. You are signed out after 60 quiet minutes. Kept changes come back when you sign in again. Ask Asha for a new temporary password.']
];
var MINE5 = { owner: ['approvals', 'prices', 'rate'], manager: ['rate', 'prices', 'approvals'], editor: ['add', 'photos', 'stock'] };
var topic5 = function (id) { return TOPICS5.filter(function (t) { return t[0] === id; })[0]; };
var topicFor5 = function (n) { return { today: 'add', products: 'stock', product: 'photos', prices: 'prices', approvals: 'approvals', cats: 'types', lists: 'lists', staff: 'people', settings: 'settings', history: 'history', help: 'practice' }[n] || 'add'; };
/* can this role open the screen a topic points at? if not, Practice opens Today */
var mayOpen5 = function (n) { return n === 'staff' || n === 'settings' ? S.role === 'owner' : /^(prices|approvals|lists|history)$/.test(n) ? S.role !== 'editor' : true; };
function helpList5(q) {
  var mine = MINE5[S.role], words = q.trim().toLowerCase();
  var list = TOPICS5.slice().sort(function (a, b) { var x = mine.indexOf(a[0]), y = mine.indexOf(b[0]); return (x < 0 ? 9 : x) - (y < 0 ? 9 : y); })
    .filter(function (t) { return !words || (t[1] + ' ' + t[3]).toLowerCase().indexOf(words) > -1; });
  return list.length ? '<div class="list r5rows">' + list.map(function (t) { return '<button type="button" class="r5row" data-act="r5-topic" data-arg="' + t[0] + '"><span class="r5grow"><strong>' + t[1] + '</strong></span>' + ic('chev') + '</button>'; }).join('') + '</div>' : '<p class="empty">Nothing found. Try \'price\' or \'photo\'.</p>';
}
function gsHelp5() {
  var r = S.role;
  if (r === 'editor' && S.brandNew) return '<p class="empty">No silver types yet. Asha adds them first.</p>';
  var steps = gsSteps5(), d = steps.filter(function (x) { return x.on; }).length;
  return '<p class="sub">' + d + ' of ' + steps.length + ' done' + (R5S.gsHide ? ' · hidden on Today' : '') + '</p><ul class="checklist">' + steps.map(function (x) {
    var inner = '<span class="tick' + (x.on ? ' on' : '') + '">' + (x.on ? ic('check') : '') + '</span><span class="r5grow">' + esc(x.l) + '</span>' + (x.on ? '<span class="sr">done</span>' : '') + (x.to ? ic('chev') : '');
    return '<li>' + (x.to ? '<button type="button" class="check" data-act="check" data-arg="gs-' + x.id + '|' + x.to + '">' + inner + '</button>' : '<div class="check">' + inner + '</div>') + '</li>';
  }).join('') + '</ul><div class="btn-row">' + btn5('Show again on Today', 'r5-gsagain') + (R5S.gsHide ? '' : btn5('Skip for now', 'r5-gshide')) + '</div>';
}
function help5(f) {
  var st = state5x(f, 'Help', 'help'); if (st) return st;
  var q = f.screen.q5 || '';
  return head5(f, 'Help') + (off5() ? '<p class="r5off">Offline. Help still opens.</p>' : '') + '<div class="form r5search"><label>Search help' + inp5('helpq', q, { max: 80 }) + '</label></div>' +
    (q.trim() ? '' : '<section class="r5sect"><h2>Getting started</h2>' + gsHelp5() + '</section><section class="r5sect"><h2>Practice</h2><p>Try anything without touching the real shop.</p><div class="btn-row">' + btn5(S.practice ? 'Exit practice' : 'Try it in Practice', S.practice ? 'practice-off' : 'r5-practice', 'today') + '</div></section>') +
    '<section class="r5sect"><h2>Topics</h2><div data-help5>' + helpList5(q) + '</div></section>';
}
function topicSheet5(id) {
  var t = topic5(id);
  return { title: t[1], body: '<p class="r5topic">' + esc(t[3]) + '</p>', foot: '<div class="btn-row">' + btn5('Try it in Practice', 'r5-practice', mayOpen5(t[2]) ? t[2] : 'today', 'btn primary') + btn5('All help', 'r5-allhelp') + '</div>' };
}

/* ============================== session ended with a sheet open (spec 6.4) ============================== */
var KEY5 = function () { return 'argiva.mock.r5sheet.' + me5(); };
function keepSheet5(f) {
  var s = f.sheet, kept = s.t === 'r5type' ? { t: s.t, name: s.name, ver: s.ver, d: s.d, orig: s.orig } : { t: s.t, id: s.id, ver: s.ver, rows: s.rows, orig: s.orig, add: s.add };
  if (!S.practice) try { sessionStorage.setItem(KEY5(), JSON.stringify(kept)); } catch (e) {}
  f.sheet = { t: 'r5signin', kept: kept }; f.toasts = []; renderFrame(f, null); var b = f.el.querySelector('.sheet-foot .btn'); if (b) b.focus();
}
function signin5(f) {
  if (f.sheet.back !== undefined) {
    var hold = f.sheet.hold; R3S.signedOut = false; R3S.signShown = false; f.sheet = f.sheet.back; if (f.sheet) f.sheet.kept5 = true;
    renderFrame(f, null); if (!hold) toast(f, pt('Signed in. Nothing was saved yet.')); flush(); return; /* flush: product fields typed while signed out save now */
  }
  var kept = f.sheet.kept;
  try { var raw = sessionStorage.getItem(KEY5()); if (raw) kept = JSON.parse(raw); sessionStorage.removeItem(KEY5()); } catch (e) {}
  R3S.signedOut = false; R3S.signShown = false;
  reopen5(f, kept); flush();
}
function reopen5(f, kept) {
  f.sheet = Object.assign({ ask: '', copy: '', err: kept.t === 'r5type' ? {} : '', busy: false, clash: false, kept5: true, tok: 'r5k' + (++R5S.tok) }, kept);
  renderFrame(f, null);
}
var keptLine5 = function (s, out) { if (s.kept5) out.body = '<p class="note ok" role="status">' + ic('check') + '<span>Your typing was kept.</span></p>' + out.body; return out; };

/* ============================== Settings: someone saved a section meanwhile (spec 6.2) ============================== */
var SECT5 = { round: 'prices', way: 'prices', gst: 'gst', gstRate: 'gst', gstNo: 'gst', low: 'stock', wa: 'wa', waNo: 'wa' };
var SECTNAME5 = { prices: 'Prices', gst: 'GST', stock: 'Stock alert', wa: 'WhatsApp' };
var vers5 = function () { return { prices: R5S.setVer.prices, gst: R5S.setVer.gst, stock: R5S.setVer.stock, wa: R5S.setVer.wa }; };
var moved5 = function (f, ch) { var sv = f.screen.sv || R5S.setVer, out = []; ch.forEach(function (k) { var s = SECT5[k]; if (sv[s] !== R5S.setVer[s] && out.indexOf(s) < 0) out.push(s); }); return out; };

/* ============================== Part B actions ============================== */
function actB5(f, act, arg) {
  var s = f.sheet, p;
  switch (act) {
    case 'r5-scrretry': R5S.scrFail = false; renderAll(); return true;
    case 'r5-jump': { var el = f.el.querySelector('[data-sec5="' + arg + '"]'); if (el) el.scrollIntoView({ block: 'start' }); return true; }
    case 'r5-list': openList5(f, arg); return true;
    case 'r5-ladd': addValue5(f); return true;
    case 'r5-lup': case 'r5-ldown': {
      var i = +arg, step = act === 'r5-lup' ? -1 : 1, j = i + step;
      while (s.rows[j] && s.rows[j].retired) j += step;
      if (!s.rows[j]) return true;
      var tmp = s.rows[i]; s.rows[i] = s.rows[j]; s.rows[j] = tmp; s.err = ''; renderFrame(f, { act: act, arg: String(j) }); return true;
    }
    case 'r5-lretire': s.rows[+arg].retired = true; s.err = ''; renderFrame(f, { act: 'r5-lback', arg: arg }); return true;
    case 'r5-lback': s.rows[+arg].retired = false; renderFrame(f, { fid: 'r5-lv' + arg }); return true;
    case 'r5-ldel': if (s.rows[+arg] && !s.rows[+arg].used) s.rows.splice(+arg, 1); renderFrame(f, null); return true;
    case 'r5-lsave': saveList5(f); return true;
    case 'r5-ltheirs': { var l = list5(s.id); s.rows = draftList5(l); s.orig = sigList5(s.rows); s.ver = l.ver; s.add = ''; s.clash = false; renderFrame(f, null); return true; }
    case 'r5-lmine': s.rows = s.rows.concat(added5(s)); s.ver = list5(s.id).ver; s.clash = false; saveList5(f); return true;
    case 'r5-padd': if (!off5() && S.role === 'owner') { ask5(f, { t: 'r5padd', d: { name: '', email: '', role: 'editor' }, err: {}, busy: false, tok: 'r5p' + (++R5S.tok) }); } return true;
    case 'r5-paddok': addPerson5(f); return true;
    case 'r5-prole': if (s.t === 'r5padd') s.d.role = arg; else s.role = arg; renderFrame(f, { act: act, arg: arg }); return true;
    case 'r5-person': ask5(f, { t: 'r5pm', id: arg }); return true;
    case 'r5-pdo': {
      p = person5(s.id); if (!p || off5()) return true;
      var t = { role: 'r5prolesheet', off: 'r5poff', on: 'r5pon', reset: 'r5preset', auth: 'r5pauth' }[arg];
      f.sheet = { t: t, id: p.id, role: p.role, ver: p.ver, msg: '', busy: false, tok: 'r5p' + (++R5S.tok) }; renderFrame(f, null);
      var b = f.el.querySelector('.sheet-foot .btn'); if (b) b.focus(); return true;
    }
    case 'r5-proleok': {
      p = person5(s.id); if (!p || s.role === p.role) return true;
      if (R5S.roleClash) { R5S.roleClash = false; p.ver++; p.role = p.role === 'editor' ? 'manager' : 'editor'; }
      if (s.ver !== p.ver) { s.msg = p.name + '\'s role changed at 10:41. Look again.'; s.ver = p.ver; s.role = p.role; renderFrame(f, null); return true; }
      var no = guard5(p, s.role); if (no) { s.msg = no; renderFrame(f, null); return true; }
      once5(f, function () { p.role = s.role; p.ver++; write5(); log5('people', 'changed ' + p.name + ' to ' + roleWord5(p.role) + '.'); if (f.sheet === s) f.sheet = null; toast(f, pt(p.name + ' is ' + roleWord5(p.role) + ' now, and signed out everywhere.')); });
      return true;
    }
    case 'r5-poffok': p = person5(s.id); if (guard5(p, null)) return true; once5(f, function () { p.state = 'off'; p.ver++; if (p.id === 'ravi') R5S.raviOff = true; write5(); log5('people', 'switched ' + p.name + ' off.'); if (f.sheet === s) f.sheet = null; toast(f, pt('Switched ' + p.name + ' off.')); }); return true;
    case 'r5-ponok': p = person5(s.id); once5(f, function () { p.state = p.last ? 'active' : 'temp'; p.ver++; if (p.id === 'ravi') R5S.raviOff = false; write5(); log5('people', 'switched ' + p.name + ' on.'); if (f.sheet === s) f.sheet = null; toast(f, pt('Switched ' + p.name + ' on.')); }); return true;
    case 'r5-presetok': p = person5(s.id); if (p.id === me5()) return true; once5(f, function () { if (p.state === 'active') p.state = 'temp'; p.ver++; write5(); log5('people', 'made a new temporary password for ' + p.name + '.'); if (f.sheet === s) f.sheet = { t: 'r5pw', id: p.id, pw: samplePw5() }; toast(f, pt('New password made.')); }); return true;
    case 'r5-pauthok': p = person5(s.id); once5(f, function () { p.ver++; write5(); log5('people', 'reset the authenticator for ' + p.name + '.'); if (f.sheet === s) f.sheet = null; toast(f, pt('Authenticator reset.')); }); return true;
    case 'r5-pcopy': try { navigator.clipboard.writeText(s.pw).catch(function () {}); } catch (e) {} s.copied = true; renderFrame(f, { act: 'r5-pcopy' }); return true;
    case 'r5-pdone': f.sheet = null; renderFrame(f, null); return true;
    case 'r5-hf': { var kv = arg.split('|'), h = hf5(f); h[kv[0]] = kv[1]; h.n = 50; h.open = {}; renderFrame(f, { act: act, arg: arg }); return true; }
    case 'r5-hfil': ask5(f, { t: 'r5hfil' }); return true;
    case 'r5-hclear': { var hc = hf5(f); if (arg === 'all') Object.assign(hc, HDEF5); else hc[arg] = HDEF5[arg]; hc.n = 50; hc.open = {}; renderFrame(f, null); return true; }
    case 'r5-hmore': hf5(f).n += 50; renderFrame(f, null); return true;
    case 'r5-hopen': { var hs = hf5(f), x = histRows5(hs)[+arg], key = x.day + x.at + x.text; hs.open[key] = !hs.open[key]; renderFrame(f, { act: act, arg: arg }); return true; }
    case 'r5-htype': go(f, 'cats', { part5: 'types' }); openType5(f, arg); return true;
    case 'r5-topic': ask5(f, { t: 'r5topic', id: arg }); return true;
    case 'r5-allhelp': f.sheet = null; go(f, 'help'); return true;
    case 'r5-practice': f.sheet = null; if (!S.practice) setPractice(true); if (f.screen.n !== arg) go(f, arg); return true;
    case 'r5-gsagain': R5S.gsHide = false; R5S.gsReplay = true; renderAll(); toast(f, pt('Getting started is on Today.')); return true;
    case 'r5-signin': signin5(f); return true;
    case 'r5-settheirs': { var saved = saved5(), mv = moved5(f, changes5(f)); Object.keys(saved).forEach(function (k) { if (mv.indexOf(SECT5[k]) > -1) f.screen.sd[k] = saved[k]; }); f.screen.sv = vers5(); renderFrame(f, null); return true; }
    case 'r5-setmine': f.screen.sv = vers5(); saveSettings5(f); return true;
  }
  return false;
}
function sheetB5(f) {
  var s = f.sheet;
  if (s.t === 'r5list') return keptLine5(s, listSheet5(f, s));
  if (/^r5p(m|add|w|rolesheet|off|on|reset|auth)$/.test(s.t)) return peopleSheet5(f, s);
  if (s.t === 'r5hfil') { var hv = hf5(f); return { title: 'Filters', body: hfilters5(hv), foot: '<div class="btn-row">' + btn5('Show ' + (hbad5(hv) ? 0 : histRows5(hv).length), 'closesheet', null, 'btn primary') + btn5('Clear', 'r5-hclear', 'all') + '</div>' }; }
  if (s.t === 'r5topic') return topicSheet5(s.id);
  if (s.t === 'help') return topicSheet5(topicFor5(f.screen.n));
  if (s.t === 'r5signin') return { title: 'Sign in to save your work', body: '<p>Your sign-in ended. What you typed is kept.</p><p class="sub">Only ' + myName5() + ' can get it back. A temporary password is never kept.</p>', foot: '<div class="btn-row">' + btn5('Sign in', 'r5-signin', null, 'btn primary') + '</div>' };
  return null;
}

/* ============================== screens, control strip, reset, Practice ============================== */
R5.titles = { cats: 'Categories', settings: 'Settings', lists: 'Size lists and tags', staff: 'People', history: 'History', help: 'Help' };
R5.screens = { today: today5, approvals: approvals5, cats: cats5, settings: settings5, lists: lists5, staff: staff5, history: history5, help: help5 };
var note5 = function (t) { note(t); };
var STATE5 = {
  apfail: function () { R5S.apFail = !R5S.apFail; renderAll(); note5('Approvals fail to load: ' + (R5S.apFail ? 'on' : 'off')); },
  tile: function () { R5S.tileFail = !R5S.tileFail; renderAll(); note5('A Today row fails: ' + (R5S.tileFail ? 'on' : 'off')); },
  stale: function () { var p = P('RNG-0007'); p.price += 20; p.sizes && p.sizes.forEach(function (r) { if (r.on && r.price != null) r.price += 20; }); renderAll(); note5('Asha changed the price of RNG-0007 after Ravi sent it.'); },
  invalid: function () { S.approvals.forEach(function (a) { if (isType5(a) && a.st === 'pending') { a.cat = '92.5% oxidised'; } }); renderAll(); note5('The silver type request now uses a taken name.'); },
  ravioff: function () { R5S.raviOff = !R5S.raviOff; renderAll(); note5('Ravi is switched off: ' + (R5S.raviOff ? 'on' : 'off')); },
  gs: function () { R5S.gsHide = false; R5S.gs = { types: true, lists: true, add: true, price: false, publish: false }; renderAll(); note5('Getting started is 3 of 5.'); },
  future: function () { var on = $root.hasAttribute('data-future5'); if (on) $root.removeAttribute('data-future5'); else $root.setAttribute('data-future5', ''); note5('Hidden Orders and Add category slots: ' + (on ? 'hidden' : 'shown')); },
  scrfail: function () { R5S.scrFail = !R5S.scrFail; renderAll(); note5('Lists, People, History and Help fail to load: ' + (R5S.scrFail ? 'on' : 'off')); },
  typeclash: function () { var t = type5('92.5% plain'); if (!t) return; t.charges.push(chg5('Polish', '5', 'fixed')); t.ver++; renderAll(); note5('Someone else added a Polish charge to 92.5% plain.'); },
  listclash: function () { R5S.listClash = true; note5('Someone else saves the list before your next Save list.'); },
  roleclash: function () { R5S.roleClash = true; note5('A role changes elsewhere before your next Change role.'); },
  setclash: function () { R5S.setVer.stock++; R5S.low = 3; R4S.low = 3; renderAll(); note5('The low stock limit was saved on another device.'); },
  refused: function () { if (S.role === 'owner') { note5('Switch Role to Ravi or Meena first.'); return; } ['phone', 'computer'].forEach(function (k) { go(F[k], S.role === 'editor' ? 'staff' : 'settings'); }); note5('A link to a page this role cannot use.'); }
};
var snap5 = function () { return JSON.stringify({ r: R5S, sv: SILVER, s4: SILV4, round: ROUND, up: R4S.up, gstRate: R4S.gstRate, low: R4S.low, chk: S.checked }); };
var fill5 = function (arr, v) { arr.length = 0; v.forEach(function (x) { arr.push(x); }); };
var snapped5 = null;
var _wire5 = R3.wire;
R3.wire = function () {
  _wire5();
  [].forEach.call(document.querySelectorAll('[data-r5state]'), function (b) { b.addEventListener('click', function () { var fn = STATE5[b.dataset.r5state]; if (fn) fn(); }); });
  ['owner', 'manager', 'editor'].forEach(function (r) { var e = document.getElementById('r-' + r); if (e) e.addEventListener('change', function () { ['phone', 'computer'].forEach(function (k) { F[k].screen.sd = null; F[k].screen.hf = null; F[k].screen.ch = null; F[k].screen.mch = null; }); R5S.stash = null; renderAll(); }); });
};
/* the sample prices are worked out from these: put them back before the sample shop is made again (a type may be renamed, rounding or GST changed) */
R5.beforeSeed = function () { fill5(SILV4, SILV40_5); ROUND = ROUND_T = 10; R4S.up = false; R4S.gst = false; R4S.gstRate = 3; };
var _reset5 = R3.reset;
R3.reset = function () {
  _reset5();
  Object.keys(R5S).forEach(function (k) { delete R5S[k]; }); Object.assign(R5S, fresh5()); snapped5 = null;
  ROUND = ROUND_T = 10; R4S.up = false; R4S.gstRate = 3; R4S.low = 2;
  fill5(SILV4, SILV40_5); R4S.rates = mkRates(); syncSilver5(); $root.removeAttribute('data-future5');
  ['asha', 'ravi', 'meena'].forEach(function (k) { try { sessionStorage.removeItem('argiva.mock.r5sheet.' + k); } catch (e) {} });
};
var _pc5 = R3.practiceChanged;
R3.practiceChanged = function (v) {
  if (v && !S.practice) { snapped5 = snap5(); R5S.hist = []; R5S.people.forEach(function (p) { p.name += ' (practice)'; }); }
  else if (!v && S.practice && snapped5) {
    var o = JSON.parse(snapped5); snapped5 = null; Object.keys(R5S).forEach(function (k) { delete R5S[k]; }); Object.assign(R5S, o.r);
    fill5(SILVER, o.sv); fill5(SILV4, o.s4); ROUND = ROUND_T = o.round; R4S.up = o.up; R4S.gstRate = o.gstRate; R4S.low = o.low; S.checked = o.chk;
  }
  ['phone', 'computer'].forEach(function (k) { F[k].screen.sd = null; F[k].screen.hf = null; if (F[k].sheet && /^r5/.test(F[k].sheet.t)) F[k].sheet = null; });
  R5S.stash = null; _pc5(v);
};
