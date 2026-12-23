/* ===== Round 3, Option 2: short steps (Photo, Basics, Price and stock, Check) and the Compare page.
   Inlined after r3.js inside the app.js scope by build.mjs. It reuses r3.js: photos section, sizes table, price rows, piece table, Ready bar,
   conflict, sign-in and copy sheets, Copy / Archive / Publish actions, the photo guide, and the guard stash and replay.
   There is no autosave here: each step saves with its one button. Spec: ../../round-3/spec.md section 3. All data is made up. ===== */
var o2seq = 0;
STUB.compare = 'Compare';
var STEPS = ['Photo', 'Basics', 'Price and stock', 'Check'];
var FIXTXT = { photo: 'Add a photo', name: 'Add a name', category: 'Choose a category', code: 'Add a code', silver: 'Choose the silver', description: 'Add a description', care: 'Add care instructions', pieces: 'Add the pieces', price: 'Add a price' };
var stepOf = function (key) { return key === 'photos' ? 1 : key === 'sizes' || key === 'price' ? 3 : 2; };
var isRo = function (p) { return isEd() && p.status === 'live'; };
var queuedFor = function (p) { return R3S.o2q.some(function (q) { return q.code === p.code; }); };
function o2Count() { return R3S.o2q.reduce(function (s, q) { return s + (q.n || 1); }, 0); }

/* ---------- the step draft: what is typed on step 2 and not saved yet ---------- */
function detSaved(p, x) { var v = p.det[x[0]]; return v == null ? (x[2] === 'chk' ? false : '') : v; }
function o2d(p) {
  if (!p.o2d) {
    var d = { name: p.name, cat: p.cat, code: hasCode(p) ? p.code : '', silver: p.silver, desc: p.desc, care: p.care, codeEdited: hasCode(p), silverSet: !!p.silver, careEdited: !!p.care, careNote: '' };
    DET.forEach(function (x) { d['d_' + x[0]] = detSaved(p, x); });
    p.o2d = d; p.o2err = {};
  }
  return p.o2d;
}
function o2Changed(p) {
  if (!p.o2d || queuedFor(p)) return 0;
  var d = p.o2d, n = 0;
  ['name', 'cat', 'silver', 'desc', 'care'].forEach(function (k) { if (d[k] !== p[k]) n++; });
  if (d.code !== (hasCode(p) ? p.code : '')) n++;
  DET.forEach(function (x) { if (d['d_' + x[0]] !== detSaved(p, x)) n++; });
  return n;
}
function recode(p, n) {
  var o = p.code; p.code = n;
  [R3S.queue].concat(R3S.held ? [R3S.held.q] : []).forEach(function (q) { q.forEach(function (e) { if (e.code === o) e.code = n; }); });
  Object.keys(TYPING).forEach(function (k) { if (k.indexOf(o + '|') === 0) { TYPING[n + k.slice(o.length)] = TYPING[k]; delete TYPING[k]; } });
  S.approvals.forEach(function (a) { if (a.code === o) a.code = n; });
  S.recent = S.recent.map(function (c) { return c === o ? n : c; });
  ['phone', 'computer'].forEach(function (k) { var fr = F[k]; if (fr.screen.code === o) fr.screen.code = n; fr.stack.forEach(function (s) { if (s.code === o) s.code = n; }); if (fr.sheet && fr.sheet.code === o) fr.sheet.code = n; if (fr.seenP) fr.seenP[n] = 1; });
}

/* ---------- start, steps ---------- */
function o2Start(f, pre) {
  if (R3S.noCats) { f.opener = currentKey(f); f.sheet = { t: 'qa' }; renderFrame(f, null); return; }
  pre = pre || {};
  var p = { code: 'NEW-' + String(++o2seq).padStart(4, '0'), name: pre.name || '', cat: pre.cat || '', silver: pre.silver || '', desc: pre.desc || '', care: pre.care || '', status: 'draft', price: null, stock: 0, photo: false, added: true, photos: [], o2new: true, sizes: [{ n: 'One size', on: true, qty: 1, wt: '', price: null, pend: null, locked: false }] };
  ensure(p); if (p.cat) p.code = nextCode(p.cat);
  S.products.unshift(p); S.counts.drafts++;
  f.stack.push(f.screen); f.screen = { n: 'product', code: p.code, step: 1 }; f.sheet = null; f.seenP = f.seenP || {}; f.seenP[p.code] = 1;
  renderAll(); focusMain(f);
}
function setStep(f, p, n) {
  if (!queuedFor(p)) p.o2d = null;
  p.o2err = {}; p.o2fail = 0; f.screen.step = n; f.sheet = null; renderFrame(f, null);
  var c = f.el.querySelector('.content'); if (c) c.scrollTop = 0;
  var h = f.el.querySelector('[data-o2title]'); if (h) h.focus({ preventScroll: true });
}
function o2Finish(f, p, act, arg) { /* leaving the flow: a new product with no name keeps its photos as "Untitled product", or goes if it is empty */
  if (!p || !p.o2new || p.name.trim() || ['back', 'nav', 'go', 'menu', 'found', 'product'].indexOf(act) < 0 || (act === 'product' && arg === p.code)) return;
  if (p.photos.length) { p.name = 'Untitled product'; return; }
  S.products = S.products.filter(function (x) { return x !== p; }); S.counts.drafts--;
}

/* ---------- saving a step ---------- */
function save2(f, p) {
  var d = o2d(p), err = {}, first = '';
  if (!d.name.trim()) err.name = 'Add a name.';
  if (d.code && S.products.some(function (x) { return x !== p && x.code === d.code; })) err.code = 'Taken. Pick another code.';
  if (p.status === 'live') ['name', 'cat', 'silver', 'desc', 'care'].forEach(function (k) { if (REQ[k === 'name' ? 'name' : k] && !String(d[k]).trim() && !err[k]) err[k] = 'A live product needs ' + REQ[k] + '.'; });
  var keys = Object.keys(err);
  if (keys.length) { p.o2err = err; first = ['name', 'cat', 'code', 'silver', 'desc', 'care'].filter(function (k) { return err[k]; })[0]; renderFrame(f, { fid: 'o2-' + first }); var e1 = f.el.querySelector('[data-o2="' + first + '"]'); if (e1) e1.focus(); return false; }
  var th = p.theirs;
  if (th && !p.theirsDone && d[th.key] !== p[th.key]) { f.sheet = { t: 'conflict', kind: 'text', key: th.key, mine: String(d[th.key]), theirs: th.val, who: 'Ravi', at: th.at, o2: 1 }; f.opener = null; f.toasts = []; renderFrame(f, null); return false; }
  var was5 = JSON.stringify([p.name, p.cat, p.silver, p.desc, p.care, p.det, p.code]);
  ['name', 'cat', 'silver', 'desc', 'care'].forEach(function (k) { p[k] = d[k]; });
  DET.forEach(function (x) { p.det[x[0]] = d['d_' + x[0]]; });
  if (d.code && d.code !== p.code) recode(p, d.code);
  if (p.o2new && !p.o2rec && p.name.trim()) { p.o2rec = 1; S.recent.unshift(p.code); }
  if (was5 !== JSON.stringify([p.name, p.cat, p.silver, p.desc, p.care, p.det, p.code])) plog5(p, 'edited');
  p.ver++; p.o2d = null; p.o2err = {}; return true;
}
function save3(f, p) {
  if (tblChanged(p)) { szSave(f, p); if (p.tbl && p.tbl.some(function (r) { return r.err; })) return false; }
  if (!isEd() && p.pd && Object.keys(p.pd).some(function (k) { return pdChanged(p, k); })) { savePrice(f, p); if (Object.keys(p.perr).length) return false; }
  if (!isEd() && p.price == null && p.status === 'draft' && !(p.sizes.some(function (r) { return r.pend != null; }))) p.status = 'needs';
  syncAgg(p); return true;
}
/* returns 'saved', 'kept' (offline or signed out: kept in the browser) or '' (not saved: errors or a sheet is open) */
function o2Persist(f, p, st) {
  var n = dirtyCount(p);
  if (R3S.signedOut) { R3S.o2q.push({ code: p.code, step: st, n: n || 1 }); R3S.signShown = true; f.sheet = { t: 'signedout', n: n || 1 }; f.opener = null; f.toasts = []; renderFrame(f, null); return 'kept'; }
  if (R3S.net === 'offline') { if (!queuedFor(p)) R3S.o2q.push({ code: p.code, step: st, n: n || 1 }); renderAll(); return 'kept'; }
  if (R3S.failNext) { R3S.failNext = false; p.o2fail = st; renderFrame(f, null); toast(f, 'Could not save this step. Your changes are kept. Try again'); return ''; }
  p.o2fail = 0;
  return (st === 2 ? save2(f, p) : save3(f, p)) ? 'saved' : '';
}
function o2Run(f, p) {
  var st = f.screen.step;
  if (st === 1 || isRo(p) && st < 4) return setStep(f, p, st + 1);
  var r = o2Persist(f, p, st);
  if (r === 'saved') { if (st === 3 && !isMgr()) toast(f, pfx() + 'Saved. Last step: check it.'); setStep(f, p, st + 1); }
  else if (r === 'kept' && f.sheet == null) toast(f, pfx() + 'Kept on this phone. It saves when you are back online.');
}
function o2Go(f, p) {
  var st = f.screen.step;
  if (R3S.net === 'slow' && st > 1 && st < 4 && !isRo(p) && !f.o2busy) {
    f.o2busy = true; var b = f.el.querySelector('[data-o2go]'); if (b) { b.textContent = 'Saving…'; b.setAttribute('aria-disabled', 'true'); }
    run5(function () { f.o2busy = false; o2Run(f, p); }, 1400); return;
  }
  o2Run(f, p);
}
var _flush = flush;
flush = function () {
  _flush();
  if (R3S.signedOut || R3S.net === 'offline' || !R3S.o2q.length) return;
  var q = R3S.o2q, f = shownFrame(), saved = 0; R3S.o2q = [];
  q.forEach(function (e) {
    var p = P(e.code); if (!p) return;
    var ok = e.step === 2 ? save2(f, p) : save3(f, p); if (ok) saved++;
    if (ok && f.screen.code === p.code && f.screen.step === e.step) setStep(f, p, e.step + 1);
  });
  if (saved) toast(f, pfx() + 'Back online. Saved ' + saved + (saved === 1 ? ' step.' : ' steps.'));
};

/* ---------- the page ---------- */
function o2fld(f, p, k, label, kind, o) {
  o = o || {}; var d = o2d(p), v = d[k] == null ? '' : d[k], id = 'o2-' + k, er = p.o2err[k];
  var attrs = 'data-fid="' + id + '" data-o2="' + k + '" data-jump="' + k + '"' + (er ? ' aria-invalid="true"' : '') + ' aria-describedby="' + id + '-e"', c;
  var errEl = '<span class="err" data-o2err="' + k + '" id="' + id + '-e">' + esc(er || '') + '</span>';
  if (kind === 'chk') return '<label class="chk"><input type="checkbox" ' + attrs + (v ? ' checked' : '') + '>' + label + '</label>';
  if (kind === 'area') c = '<textarea class="field' + (er ? ' is-failed' : '') + '" rows="2" maxlength="4000" ' + attrs + '>' + esc(v) + '</textarea>';
  else if (kind === 'sel') c = '<select class="field' + (er ? ' is-failed' : '') + '" ' + attrs + '>' + (o.placeholder ? '<option value="">' + o.placeholder + '</option>' : '') + o.opts.map(function (x) { return '<option' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
  else c = '<input class="field' + (er ? ' is-failed' : '') + (o.mono ? ' mono' : '') + '" ' + (kind === 'num' ? 'inputmode="numeric" ' : '') + 'maxlength="' + (o.max || 200) + '" ' + attrs + ' value="' + esc(v) + '">';
  var note = k === 'care' && d.careNote ? '<span class="reason" data-carenote>' + esc(d.careNote) + '</span>' : '';
  return '<div class="fgrp"><label><span class="lrow">' + label + (o.help ? '<button class="qbtn" type="button" data-act="info" data-arg="' + o.help + '" aria-label="Why: ' + label + '">?</button>' : '') + '</span>' + c + '</label>' + errEl + note + '</div>';
}
function o2Basics(f, p) {
  var ro = isRo(p);
  if (ro) return '<section class="sect" data-sect="basics" id="s-' + f.k + '-basics"><div class="sh"><h2 tabindex="-1" data-sec="basics">Basics</h2></div>' + lockNote() + [['Name', p.name], ['Category', p.cat], ['Code', p.code], ['Silver', p.silver], ['Description', p.desc], ['Care', p.care]].map(function (r) { return '<div class="ro"><span class="rl">' + r[0] + '</span><span class="rv">' + (esc(r[1]) || '–') + '</span></div>'; }).join('') + '</section>';
  var out = '<section class="sect" data-sect="basics" id="s-' + f.k + '-basics"><div class="sh"><h2 tabindex="-1" data-sec="basics">Basics</h2></div><div class="scanslot" data-future="scan"><label>Scan or type a code<input class="field mono" data-o2scan autocomplete="off"></label><button type="button" class="btn" data-act="o2scan">' + ic('scan') + 'Scan</button><span class="reason" data-o2scan-note></span></div><div class="form">' +
    o2fld(f, p, 'name', 'Name', 'txt', { max: 80 }) + o2fld(f, p, 'cat', 'Category', 'sel', { opts: CATS.slice(), placeholder: 'Choose a category' }) +
    o2fld(f, p, 'code', 'Code', 'txt', { mono: true, max: 20, help: 'code' }) + o2fld(f, p, 'silver', 'Silver', 'sel', { opts: SILVER, placeholder: 'Choose silver', help: 'silver' }) +
    o2fld(f, p, 'desc', 'Description', 'area') + o2fld(f, p, 'care', 'Care', 'area') + '</div>' + modeSeg(p, p.pieces.length > 0 || p.sizes.some(function (r) { return r.locked || r.price != null; })) + '</section>';
  var locked = p.sizes.some(function (r) { return r.locked || r.price != null; });
  out += '<section class="sect" data-sect="details" id="s-' + f.k + '-details"><details class="mored"' + (p.moreOpen ? ' open' : '') + ' data-mored><summary><h2 tabindex="-1" data-sec="details">' + ic('chev') + 'More details</h2></summary>' +
    '<div class="fgrp"><span class="fl">Price <button class="qbtn" type="button" data-act="info" data-arg="price" aria-label="Why: price">?</button></span><div class="chips"><button class="chip" type="button" data-act="calc" data-arg="0" aria-pressed="' + !p.calc + '"' + (locked ? ' aria-disabled="true"' : '') + '>I type the price</button><button class="chip" type="button" data-act="calc" data-arg="1" aria-pressed="' + p.calc + '"' + (locked ? ' aria-disabled="true"' : '') + '>Work it out from the weight</button></div></div>' +
    '<div class="form">' + DET.map(function (x) { return x[2] === 'chk' ? o2fld(f, p, 'd_' + x[0], x[1], 'chk') : x[2] === 'sel' ? o2fld(f, p, 'd_' + x[0], x[1], 'sel', { opts: ['Returns allowed', 'No returns'] }) : o2fld(f, p, 'd_' + x[0], x[1], x[2] === 'num' ? 'num' : 'txt'); }).join('') + '</div></details></section>';
  return out;
}
function o2Card(f, title, step, lines) {
  return '<section class="sect o2card"><div class="sh"><h2 tabindex="-1" data-sec="c' + step + '">' + title + '</h2><button class="btn" type="button" data-act="o2step" data-arg="' + step + '" aria-label="Change ' + title + '">Change</button></div>' + lines.map(function (l) { return '<p>' + l + '</p>'; }).join('') + '</section>';
}
function o2Check(f, p) {
  var m = miss(p), mg = isMgr(), ed = isEd(), waiting = p.pend != null || pendingFor(p).length, h = '';
  var items = m.filter(function (x) { return !(mg && x[0] === 'price' && waiting); });
  var needsPrice = ed && items.some(function (x) { return x[0] === 'price'; }), rest = ed ? items.filter(function (x) { return x[0] !== 'price'; }) : items;
  if (p.status === 'live') h += '<section class="sect o2ok"><h2 tabindex="-1" data-o2title>This product is live</h2><p>Live since ' + (p.liveSince || S.now) + '. ' + (ed ? 'Live products are changed by Asha or Ravi. Stock can still change on Price and stock.' : 'Change anything below. Each step saves with its button.') + '</p></section>';
  else if (rest.length) h += '<section class="sect o2miss"><h2 tabindex="-1" data-o2title>Missing before it can go live</h2><ul class="mlist">' + rest.map(function (x) { return '<li><button class="link" type="button" data-act="o2fix" data-arg="' + x[1] + '">' + FIXTXT[x[0]] + '</button></li>'; }).join('') + (needsPrice ? '<li><span class="reason">A price (Asha or Ravi sets it)</span></li>' : '') + '</ul></section>';
  else if (needsPrice) h += '<section class="sect o2ok"><h2 tabindex="-1" data-o2title>Ready for a price</h2><p>Asha or Ravi sets it.</p></section>';
  else if (mg && waiting) h += '<section class="sect o2ok"><h2 tabindex="-1" data-o2title>Waiting for Asha</h2><p>The price is sent for approval. You can publish once it is approved.</p></section>';
  else h += '<section class="sect o2ok"><h2 tabindex="-1" data-o2title>Ready to publish</h2><p>Everything needed is here. Preview it, then publish.</p></section>';
  var nph = p.photos.filter(okPh).length, on = p.sizes.filter(function (r) { return r.on; });
  var l3 = [];
  if (p.mode === 'each') l3.push(p.pieces.length ? p.pieces.length + ' pieces, ' + p.stock + ' available.' : 'No pieces yet.');
  else l3.push(on.length === 1 ? (Number(on[0].qty) || 0) + ' in stock.' : on.length + ' sizes, ' + p.stock + ' in stock.');
  if (!ed) l3.push(p.price != null ? 'Price now <span class="price">' + rupee(p.price) + '</span>' + (on.length > 1 ? ' and up' : '') : 'No price yet.');
  if (!ed && (p.pend != null || (waiting && mg))) l3.push('<span class="pend"><span class="price">' + rupee(p.pend != null ? p.pend : pendingFor(p)[0].price) + '</span> waiting for Asha</span>');
  return h + '<div class="o2cards">' + o2Card(f, 'Photo', 1, [nph ? nph + (nph === 1 ? ' photo. It is the main one.' : ' photos. The first is the main one.') : 'No photo yet.']) +
    o2Card(f, 'Basics', 2, [esc(p.name) || 'No name yet.', esc(p.cat || 'No category') + ' · <span class="mono">' + esc(hasCode(p) ? p.code : 'no code') + '</span> · ' + esc(p.silver || 'no silver'), 'Care: ' + (esc(p.care).slice(0, 70) || 'none yet') + (p.care.length > 70 ? '…' : '')]) +
    o2Card(f, 'Price and stock', 3, l3) + '</div>';
}
function o2Status(p) {
  var n = dirtyCount(p);
  return queuedFor(p) ? 'Waiting to save' : n ? n + (n === 1 ? ' change not saved' : ' changes not saved') : 'All changes saved';
}
function o2FootMsg(f, p, st) {
  if (st === 1) { var n = p.photos.filter(okPh).length; return n ? n + ' of 5 photos. Photos are already saved.' : 'No photo yet. You can add it later.'; }
  if (isRo(p) && st < 4) return 'Live products are changed by Asha or Ravi.';
  if (queuedFor(p)) return 'Kept on this phone. It saves when you are back online.';
  var c = dirtyCount(p);
  return (c ? c + (c === 1 ? ' change on this step.' : ' changes on this step.') : 'No changes on this step.') + (R3S.net === 'offline' ? ' You are offline.' : '');
}
function o2Bar(f, p, st) {
  if (st === 4) return readyBar(f, p, { short: true });
  var ro = isRo(p), label = st === 1 || ro ? 'Next' : R3S.net === 'offline' ? 'Save when back online' : isMgr() && st === 3 ? 'Send and next' : 'Save and next';
  return '<div class="ready o2foot"><span class="msg" role="status" data-o2msg>' + o2FootMsg(f, p, st) + '</span><button class="btn primary" type="button" data-act="o2next" data-o2go' + (f.o2busy ? ' aria-disabled="true"' : '') + '>' + label + '</button></div>';
}
function stepBar(p, st) {
  var done = [p.photos.some(okPh), secOk(p, 'basics'), secOk(p, 'sizes') && p.price != null, false];
  return '<nav class="stepbar" aria-label="Steps"><ol>' + STEPS.map(function (nm, i) {
    var cur = st === i + 1;
    return '<li><button class="stp' + (cur ? ' is-cur' : '') + (done[i] && !cur ? ' is-done' : '') + '" type="button" data-act="o2step" data-arg="' + (i + 1) + '"' + (cur ? ' aria-current="step"' : '') + '><span class="sn">' + (done[i] ? ic('check') : i + 1) + '</span><span class="sl">' + nm + '</span><span class="sr">' + (done[i] ? ', done' : '') + '</span></button></li>';
  }).join('') + '</ol><div class="sprog" role="progressbar" aria-valuemin="1" aria-valuemax="4" aria-valuenow="' + st + '" aria-label="Step ' + st + ' of 4"><i style="width:' + st * 25 + '%"></i></div></nav>';
}
function o2Page(f, p) {
  var st = f.screen.step || (f.screen.step = 4), comp = f.k === 'computer', ro = isRo(p), body;
  var head = '<div class="pgh o2h"><div class="pgh-row"><button class="icon-btn" type="button" data-act="back" aria-label="Back">' + ic('back') + '</button><h1 class="h1 pgh-name" data-pname>' + (esc(p.o2d && p.o2d.name != null && f.screen.step === 2 ? p.o2d.name : p.name) || 'New product') + '</h1>' + pstamp(p) + (comp ? '<button class="btn" type="button" data-act="preview" data-arg="' + p.code + '">' + ic('eye') + 'Preview</button>' : '') + '<button class="icon-btn" type="button" data-act="pmore" aria-label="More for this product">' + ic('more') + '</button></div><div class="pgh-sub">' + (hasCode(p) ? '<span class="mono">' + esc(p.code) + '</span>' : '<span>New product</span>') + '<span class="savehdr" role="status" data-o2status>' + o2Status(p) + '</span>' + pendLine(p) + '</div>' + netBand() + stepBar(p, st) + '</div>';
  var intro = function (t) { return '<h2 class="o2t" tabindex="-1" data-o2title>Step ' + st + ' of 4: ' + STEPS[st - 1] + '</h2><p class="sub o2sub">' + t + '</p>'; };
  var fail = p.o2fail === st ? '<div class="note bad" role="alert"><span>Not saved. Your changes are kept.</span><button class="link" type="button" data-act="o2next">Try again</button></div>' : '';
  if (st === 1) body = intro('Add up to 5 photos. The first one is the main photo. Photos save as they are added.') + secPhotos(f, p, ro);
  else if (st === 2) body = intro('Name, category, silver and the words shoppers read.') + fail + o2Basics(f, p);
  else if (st === 3) body = intro(isEd() ? 'How many of each. The price is set by Asha or Ravi.' : 'How many of each, and the price.') + fail + secSizes(f, p, { noFoot: true, noMode: true }) + secPrice(f, p, { noBtn: true });
  else body = o2Check(f, p);
  return { body: head + noteBlock(f, p) + '<div class="o2wrap">' + body + '</div>', bar: o2Bar(f, p, st) };
}
function o2Patch(f, p) {
  var el = f.el, st = f.screen.step, m = el.querySelector('[data-o2msg]'); if (m) m.textContent = o2FootMsg(f, p, st);
  var s = el.querySelector('[data-o2status]'); if (s) s.textContent = o2Status(p);
  var nm = el.querySelector('[data-pname]'); if (nm) nm.textContent = (st === 2 && p.o2d ? p.o2d.name : p.name) || 'New product';
  var sp = el.querySelector('[data-pstamp]'); if (sp) sp.outerHTML = pstamp(p);
}

/* ---------- typing on step 2 ---------- */
function o2Input(e) {
  var t = e.target, fe = t.closest && t.closest('.frame'); if (!fe || !t.dataset) return;
  if (t.dataset.o2scan != null) { var sn = fe.querySelector('[data-o2scan-note]'); if (sn && e.type === 'input') sn.textContent = scanNote(t.value); return; }
  if (t.dataset.o2 == null) return;
  var f = F[fe.dataset.frame], p = P(f.screen.code); if (!p) return; var d = o2d(p), k = t.dataset.o2, isSel = t.tagName === 'SELECT', chk = t.type === 'checkbox';
  if ((e.type === 'input') === (isSel || chk)) return;
  var v = chk ? t.checked : String(t.value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); if (!chk && v !== t.value) t.value = v;
  if (k === 'cat') { qaCat(d, v, true); renderFrame(f, { fid: 'o2-cat' }); o2Patch(f, p); return; }
  if (k === 'code') { v = v.toUpperCase(); t.value = v; d.codeEdited = true; }
  if (k === 'silver') d.silverSet = true;
  if (k === 'care') { d.careEdited = true; d.careNote = ''; var cn = f.el.querySelector('[data-carenote]'); if (cn) cn.remove(); }
  d[k] = v;
  var er = null;
  if (k === 'code' && v && S.products.some(function (x) { return x !== p && x.code === v; })) er = 'Taken. Pick another code.';
  if (er) p.o2err[k] = er; else delete p.o2err[k];
  var ee = f.el.querySelector('[data-o2err="' + k + '"]'); if (ee) ee.textContent = er || '';
  t.classList.toggle('is-failed', !!er); if (er) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid');
  o2Patch(f, p);
}
document.addEventListener('input', o2Input);
document.addEventListener('change', o2Input);

/* ---------- sheets ---------- */
var _sheet = R3.sheet;
R3.sheet = function (f) {
  var s = f.sheet;
  if (s && s.t === 'o2guard') { var p = P(f.screen.code), n = p ? dirtyCount(p) : 0; return { title: 'You changed ' + n + (n === 1 ? ' thing' : ' things') + ' on this step.', body: '<p>If you leave now, ' + (n === 1 ? 'it is' : 'they are') + ' lost. Save and go keeps ' + (n === 1 ? 'it' : 'them') + '.</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="o2guard-save">Save and go</button><button class="btn danger" type="button" data-act="o2guard-discard">Discard</button><button class="btn" type="button" data-act="closesheet">Stay</button></div>' }; }
  return _sheet(f);
};

/* ---------- actions ---------- */
function setRadio(id) { var e = document.getElementById(id); if (e && !e.checked) { e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); } }
var _act = R3.act;
R3.act = function (f, act, arg, b, ev) {
  var p = f.screen.n === 'product' ? P(f.screen.code) : null, o2 = R3S.opt === 2 && p && f.screen.step;
  switch (act) {
    case 'cmp-tick': R3S.cmpDone[arg] = !R3S.cmpDone[arg]; renderFrame(f, { act: act, arg: arg }); return true;
    case 'cmp-start': { var opt = arg; setRadio(opt === '2' ? 'o-2' : 'o-1'); setRadio('r-owner'); if (S.practice) setPractice(false); vfDo(function (x) { x.stack = []; x.screen = { n: 'today' }; x.sheet = null; visitToday(x); }); renderAll(); R3.openQA(f); return true; }
  }
  if (o2) {
    switch (act) {
      case 'o2step': if (guarded(f, act, arg)) return true; if (+arg !== f.screen.step) setStep(f, p, +arg); return true;
      case 'o2scan': { var si = f.el.querySelector('[data-o2scan]'); if (si) si.focus(); return true; }
      case 'o2next': o2Go(f, p); return true;
      case 'o2fix': { var key = arg, to = stepOf(key); if (to !== f.screen.step) setStep(f, p, to); jumpTo(f, key); return true; }
      case 'o2guard-save': { var stash = R3S.stash, st = f.screen.step; f.sheet = null; var r = st === 2 || st === 3 ? o2Persist(f, p, st) : 'saved'; if (r === 'saved' || r === 'kept') { if (r === 'kept' && f.sheet) return true; renderFrame(f, null); if (stash) replay(stash); } return true; }
      case 'o2guard-discard': { var stash2 = R3S.stash; p.o2d = null; p.o2err = {}; p.tbl = null; p.pd = null; p.perr = {}; f.sheet = null; renderFrame(f, null); if (stash2) replay(stash2); return true; }
      case 'conf-mine': if (f.sheet && f.sheet.o2) { p.theirs = null; p.theirsDone = true; f.sheet = null; o2Go(f, p); return true; } break;
      case 'conf-theirs': if (f.sheet && f.sheet.o2) { var cs = f.sheet; o2d(p)[cs.key] = cs.theirs; p.theirs = null; p.theirsDone = true; f.sheet = null; o2Go(f, p); return true; } break;
      case 'noteshow': { var th = p.theirs, same = p.o2d && th && p.o2d[th.key] === p[th.key]; var r2 = _act(f, act, arg, b, ev); if (same && p.o2d) p.o2d[th.key] = p[th.key]; return r2; }
    }
  }
  var res = _act(f, act, arg, b, ev);
  if (!res && p) o2Finish(f, p, act, arg);
  return res;
};

/* ---------- states menu: jump to the step the state is about, and say what it means here ---------- */
var O2AT = { photos: 1, noph: 1, pieces: 3, newdraft: 3, priceerr: 3, ravi: 2, 'conf-text': 2 };
Object.keys(O2AT).forEach(function (k) {
  var fn = STATE_FN[k];
  STATE_FN[k] = function () { fn(); if (R3S.opt === 2) { vfDo(function (f) { if (f.screen.n === 'product') { f.screen.step = O2AT[k]; var p = P(f.screen.code); if (p) { p.o2d = null; } } }); renderAll(); if (k === 'ravi') note('Ravi changed Care. Change Care on Basics and tap Save and next to see the conflict sheet.'); } };
});
[['fail', 'The next Save and next will fail. Change something on Basics or Price and stock and save.'], ['signout', 'Sign-in ended. Tap Save and next on Basics or Price and stock to see the sheet.']].forEach(function (a) {
  var fn = STATE_FN[a[0]]; STATE_FN[a[0]] = function () { fn(); if (R3S.opt === 2) note(a[1]); };
});
var _reset = R3.reset;
R3.reset = function () { _reset(); S.products.forEach(function (p) { p.o2d = null; p.o2err = {}; p.o2fail = 0; }); };

/* ---------- Compare page ---------- */
var CMP = [
  ['a', 'A one-size product, from Home to published', ['About 12 taps and 10 entries, 6 page loads', '4 taps and 6 entries, 1 page load', '7 taps and 6 entries, 1 page load']],
  ['b', 'A product with four sizes', ['About 20 taps and 18 entries', '9 taps and 10 entries (13 if the prices differ)', '12 taps and 10 entries']],
  ['c', 'Change one price on an existing product', ['About 4 taps and 1 entry, 3 page loads', '4 taps and 2 entries, 2 page loads (3 taps and 1 entry from Today\'s "Needs price" row)', '5 taps and 2 entries, 2 page loads']]
];
var SCRIPT = [
  'As Asha, tap + Add. Take a photo. Open "How to take a good photo" and close it.',
  'Type the name, pick Category "Toe rings", and check that the Code fills itself. Pick Silver "60% plain". Price 450, How many 6. Read the pre-filled Care and change one word.',
  'Option 1: tap Save and publish, then Undo, then publish again from the page\'s Ready bar. Option 2: walk the 4 steps to Publish.',
  'Change the Description and watch the Saved tick (Option 1). Option 2: change it and try to leave the step to see the guard.',
  'Set Network to Offline and change Care. Check that the offline band appears and that Save price is disabled. Set it back Online and watch the change save.',
  'Tap "Ravi edits this now" in the States menu, then change Care. Read the conflict sheet and pick Keep mine.',
  'Tap "Sign-in ends now", change the name, sign in again and check the change was kept.',
  'Add 4 sizes (7, 8, 9, 10) with "Same price for all" ₹450, and set How many 2 each. One Save.',
  'Switch Role to Ravi: change a price, then Send for approval. See Publish wait. Switch to Meena: there is no price, and a live product is read only but stock can still change.',
  '"…" menu: Copy (double-tap the button; only one copy is made), Archive, then Undo.',
  'Preview from the page. Turn Practice on and repeat step 3.',
  'Do it all in dark mode on the computer.'
];
R3.compare = function (f) {
  var li = function (a) { return '<ul class="cmpul">' + a.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>'; };
  var done = Object.keys(R3S.cmpDone).filter(function (k) { return R3S.cmpDone[k]; }).length;
  return '<h1 class="h1">Compare the two ways to add a product</h1><p class="sub">Taps and entries are for the Owner, taken from the spec. An entry is typing or choosing. The code is filled in for you. Care is filled in from the last product in the same category (the first product in a category needs 1 more entry). Scrolling is not counted.</p>' +
    '<h2 class="cmph">How much work</h2>' + CMP.map(function (c) {
      return '<section class="sect cmptask"><h3>(' + c[0] + ') ' + c[1] + '</h3><dl class="cmpd"><div><dt>Today</dt><dd>' + c[2][0] + '</dd></div><div><dt>Option 1</dt><dd>' + c[2][1] + '</dd></div><div><dt>Option 2</dt><dd>' + c[2][2] + '</dd></div></dl></section>';
    }).join('') +
    '<h2 class="cmph">What each is like</h2><div class="cmpopts"><section class="sect cmpopt"><h3>Option 1: Quick add, then one page</h3><p class="fl">Good</p>' + li(['Fewest taps for the commonest job: a one-size piece is published in 4 taps.', 'Text edits save by themselves, so nothing is lost silently.', 'Everything about a product is on one page you can scan.']) + '<p class="fl">Not so good</p>' + li(['Two rules to learn: text saves itself, but prices and stock need a Save.', 'The page is long on a phone.', 'Needs a server change so two people editing different fields do not clash.']) + '</section>' +
    '<section class="sect cmpopt"><h3>Option 2: short steps</h3><p class="fl">Good</p>' + li(['One simple rule: each step saves with its button.', 'One thing at a time, so it is easy to explain to a new Editor.', 'The Check step lists what is missing, with a link to fix each thing.']) + '<p class="fl">Not so good</p>' + li(['3 more taps for every new product.', 'Every step needs a guard so changes are not lost when leaving.', 'Changing one price takes 5 taps instead of 4.']) + '</section></div>' +
    '<h2 class="cmph">Your test: same product both ways</h2><p class="sub">Use "Toe ring pair, 60% silver". Do it once in each option, on the phone first, then the computer. Note the time taken, anything you had to look for, and anything that surprised you.</p>' +
    '<div class="btn-row cmpstart"><button class="btn primary" type="button" data-act="cmp-start" data-arg="1">Start in Option 1</button><button class="btn primary" type="button" data-act="cmp-start" data-arg="2">Start in Option 2</button></div>' +
    '<p class="reason" role="status">' + done + ' of 12 done</p><ol class="cmpscript">' + SCRIPT.map(function (t, i) {
      var on = !!R3S.cmpDone[i];
      return '<li><button class="tickbtn" type="button" role="checkbox" aria-checked="' + on + '" aria-label="Step ' + (i + 1) + ' done" data-act="cmp-tick" data-arg="' + i + '"><span class="tick' + (on ? ' on' : '') + '">' + (on ? ic('check') : '') + '</span></button><span class="cmpt">' + (i + 1) + '. ' + esc(t) + '</span></li>';
    }).join('') + '</ol><div class="btn-row"><button class="btn" type="button" data-act="nav" data-arg="today">Back to Today</button></div>';
};
(function () { var c = document.getElementById('go-cmp'); if (c) c.addEventListener('click', function () { vfDo(function (x) { x.stack = []; x.screen = { n: 'compare' }; x.sheet = null; }); renderAll(); }); })();
