/* ===== Round 3, Option 1: Quick add, then one product page with sections and autosave. Inlined inside the app.js scope by build.mjs.
   Spec: ../../round-3/spec.md. All data is made up. Nothing here touches apps/ or packages/. ===== */
var R3S = S.r3 = { o2q: [], cmpDone: {}, opt: 1, net: 'online', showLoading: false, failNext: false, signedOut: false, signShown: false, queue: [], restored: 0, noCats: false, noSilver: false, noLists: false, catOff: false, priceErr: false, guideSeen: false, uploads: 0 };
var SILVER = ['92.5% plain', '92.5% oxidised', '92.5% rose gold', '80% plain', '80% oxidised', '60% plain'];
var RING_SIZES = ['7', '8', '9', '10', '11', '12'];
var CARE0 = 'Wipe with a soft dry cloth. Keep away from water and perfume.';
var THEIR_CARE = 'Wipe with a soft dry cloth. Keep away from water, perfume and chlorine. Store in a pouch.';
var SLOW_MS = 9000, FAST_MS = 450;
var LAB = { name: 'Name', cat: 'Category', code: 'Code', silver: 'Silver', desc: 'Description', care: 'Care', photos: 'Photos' };
var REQ = { name: 'a name', cat: 'a category', code: 'a code', silver: 'silver composition', desc: 'a description', care: 'care instructions' };
var DET = [['pair', 'Sold as a pair', 'chk'], ['occ', 'Occasions', 'txt'], ['sty', 'Styles', 'txt'], ['ret', 'Return eligibility', 'sel'], ['dim', 'Dimensions', 'txt'], ['shipwt', 'Shipping weight', 'txt'], ['pkg', 'Package note', 'txt'], ['seot', 'Search title', 'txt'], ['seod', 'Search description', 'txt'], ['low', 'Low-stock limit', 'num'], ['showwt', 'Show the weight', 'chk'], ['perpair', 'Say the price is per pair', 'chk'], ['charges', 'Charge lines shown', 'chk'], ['purity', 'Purity tested (I have proof)', 'chk']];
var META = {
  'ANK-0142': { cat: 'Anklets', silver: '80% plain', desc: 'Ghungroo anklet pair with small bells. Sold as a pair.' },
  'ANK-0143': { cat: 'Anklets', silver: '92.5% plain', desc: 'Plain chain anklet pair.' },
  'EAR-0031': { cat: 'Earrings', silver: '92.5% oxidised', desc: 'Peacock jhumka earrings.', care: '' },
  'RNG-0007': { cat: 'Rings', silver: '92.5% rose gold', desc: 'Leaf ring with a rose-gold finish over silver.' },
  'BNG-0019': { cat: 'Bangles and Bracelets', silver: '80% plain', desc: 'Kada bangle, heavy and plain.' },
  'GFT-0004': { cat: 'Silver Gifting', silver: '92.5% plain', desc: 'Coin pendant in a gift box.' },
  'CHN-0011': { cat: 'Chains and Pendants', silver: '92.5% plain', desc: 'Box chain, 18 inch.' },
  'RNG-0012': { cat: 'Toe rings', silver: '60% plain', desc: 'A pair of adjustable toe rings.' }
};
var uid = 0;
var shortName = function (p) { return p.name.split(',')[0]; };
var okPh = function (x) { return x.st === 'ok'; };
var mkPh = function (p, n) { return { id: 'ph' + (++uid), st: 'ok', pct: 100, alt: shortName(p) + ', photo ' + n, msg: '' }; };
var hasCode = function (p) { return !!p.code && !/^NEW-/.test(p.code); };
var isEd = function () { return S.role === 'editor'; };
var isOwner = function () { return S.role === 'owner'; };
var isMgr = function () { return S.role === 'manager'; };
var pfx = function () { return S.practice ? 'Practice: ' : ''; };
function ensure(p) {
  if (p.r3) return p;
  var m = META[p.code] || {};
  p.r3 = 1;
  if (p.cat == null) p.cat = m.cat || '';
  if (p.silver == null) p.silver = m.silver || '';
  if (p.desc == null) p.desc = m.desc == null ? 'A made-up description for ' + shortName(p) + '.' : m.desc;
  if (p.care == null) p.care = m.care == null ? CARE0 : m.care;
  if (!p.photos) p.photos = p.photo ? [mkPh(p, 1), mkPh(p, 2)] : [];
  if (!p.sizes) p.sizes = [{ n: 'One size', on: true, qty: p.stock || 0, wt: '', price: p.price == null ? null : p.price, pend: p.pend || null, locked: (p.stock || 0) > 0 }];
  p.mode = p.mode || 'same'; p.pieces = p.pieces || []; p.det = p.det || { ret: 'Returns allowed' };
  p.ver = p.ver || 1; p.fs = p.fs || {}; p._t = p._t || {}; p.pd = p.pd || null; p.tbl = p.tbl || null; p.calc = !!p.calc; p.perr = p.perr || {};
  p.liveSince = p.liveSince || (p.status === 'live' ? '09:10' : null); p.moreOpen = !!p.moreOpen; p.pmsg = p.pmsg || []; p.openRow = p.openRow == null ? -1 : p.openRow;
  p.photo = p.photos.some(okPh);
  return p;
}
function enrichAll() { S.products.forEach(ensure); }
enrichAll();
var _seed = seed; seed = function () { var d = _seed(); d.products.forEach(ensure); return d; };

/* ---------- data helpers ---------- */
function syncAgg(p) {
  var pr;
  if (p.mode === 'each') {
    var av = p.pieces.filter(function (x) { return x.st !== 'sold'; }); p.stock = av.length;
    var pw = av.filter(function (x) { return x.pend != null; })[0]; p.pend = pw ? pw.pend : null;
    pr = av.filter(function (x) { return x.price != null; }).map(function (x) { return x.price; }); p.price = pr.length ? Math.min.apply(null, pr) : null;
  } else {
    var on = p.sizes.filter(function (r) { return r.on; });
    p.stock = on.reduce(function (s, r) { return s + (Number(r.qty) || 0); }, 0);
    pr = on.filter(function (r) { return r.price != null; }).map(function (r) { return r.price; }); p.price = pr.length ? Math.min.apply(null, pr) : null;
    var pe = on.filter(function (r) { return r.pend != null; })[0]; p.pend = pe ? pe.pend : null;
  }
  p.photo = p.photos.some(okPh);
}
function nextCode(cat) {
  var pre = PREFIX[cat] || 'PRD', max = 0;
  S.products.forEach(function (p) { var m = p.code.match(/^([A-Z]+)-(\d+)$/); if (m && m[1] === pre) max = Math.max(max, +m[2]); });
  return pre + '-' + String(max + 1).padStart(4, '0');
}
function lastIn(cat) { return S.products.filter(function (p) { return p.cat === cat && p.status !== 'archived'; })[0] || null; }
function listWords(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
function miss(p) {
  var m = [];
  if (!p.photos.some(okPh)) m.push(['photo', 'photos']);
  if (!p.name.trim()) m.push(['name', 'name']);
  if (!p.cat) m.push(['category', 'cat']);
  if (!hasCode(p)) m.push(['code', 'code']);
  if (!p.silver) m.push(['silver', 'silver']);
  if (!p.desc.trim()) m.push(['description', 'desc']);
  if (!p.care.trim()) m.push(['care', 'care']);
  if (p.mode === 'each' && !p.pieces.some(function (x) { return x.st !== 'sold'; })) m.push(['pieces', 'sizes']);
  if (p.price == null) m.push(['price', 'price']);
  return m;
}
function fsGet(p, k) { return (p.fs || {})[k] || null; }
function setFs(p, k, s, msg) {
  var moved = k === 'code' && s === 'saved' && p.codeT != null; if (moved) { var nc = p.codeT; p.codeT = null; recode(p, nc); }
  p.fs = p.fs || {}; p.fs[k] = s ? { s: s, msg: msg || '' } : null; if (moved) renderAll(); patchPage(p);
}
/* a typed code waits in p.codeT until it saves: every page, request and queue finds the product by p.code */
function getv(p, k) { return k === 'code' && p.codeT != null ? p.codeT : k.indexOf('d_') === 0 ? (p.det[k.slice(2)] == null ? '' : p.det[k.slice(2)]) : p[k]; }
function setv(p, k, v) { if (k === 'code') p.codeT = v === p.code ? null : v; else if (k.indexOf('d_') === 0) p.det[k.slice(2)] = v; else p[k] = v; }
function pendingFor(p) { return S.approvals.filter(function (a) { return a.code === p.code && a.st === 'pending'; }); }
function dirtyCount(p) {
  var n = 0, i;
  if (p.pd) Object.keys(p.pd).forEach(function (k) { if (pdChanged(p, k)) n++; });
  n += tblChanged(p) + o2Changed(p);
  return n;
}
function pdChanged(p, k) {
  var cur = p.pd && p.pd[k]; if (cur == null) return false;
  if (k.charAt(0) === 'c') { var pc = p.pieces[+k.slice(1)]; return pc && String(pc.price == null ? '' : pc.price) !== cur; }
  if (k.charAt(0) === 'o') { var r0 = p.sizes[+k.slice(1)]; return r0 && String(r0.offer == null ? '' : r0.offer) !== cur; }
  var r = p.sizes[+k]; return r && String(r.price == null ? '' : r.price) !== cur;
}
function getTbl(p) { if (!p.tbl) p.tbl = p.sizes.map(function (r) { return { n: r.n, on: r.on, qty: String(r.qty || 0), wt: String(r.wt || ''), price: r.price == null ? '' : String(r.price), locked: !!r.locked, err: '' }; }); return p.tbl; }
function tblChanged(p) {
  if (!p.tbl) return 0; var n = 0;
  p.tbl.forEach(function (t, i) { var r = p.sizes[i]; if (!r) return; if (t.on !== r.on || t.qty !== String(r.qty || 0) || t.wt !== String(r.wt || '') || (t.price !== (r.price == null ? '' : String(r.price)) && !isEd() && p.tbl.length > 1)) n++; });
  return n;
}
function saveHdr(p) {
  var n = 0, saving = false;
  Object.keys(p.fs || {}).forEach(function (k) { var s = p.fs[k]; if (!s) return; if (s.s === 'failed' || s.s === 'queued' || s.s === 'refused') n++; else if (s.s === 'saving' || s.s === 'slow' || s.s === 'editing') saving = true; });
  n += dirtyCount(p);
  var w = waitNames(p), q = 0;
  Object.keys(p.fs || {}).forEach(function (k) { var s = p.fs[k]; if (s && s.s === 'queued') q++; });
  var verb = n && q === n ? ' waiting to save' : ' not saved'; // offline queue: kept on this phone, not lost
  if (n === 1 && w.length === 1 && !o2Changed(p)) return w[0] + verb;
  return n ? n + (n === 1 ? ' change' : ' changes') + verb : saving ? 'Saving…' : 'All changes saved';
}
/* what is waiting, by name (B1): one name when exactly one thing waits */
function waitNames(p) {
  var out = [];
  Object.keys(p.fs || {}).forEach(function (k) { var s = p.fs[k]; if (s && (s.s === 'failed' || s.s === 'queued' || s.s === 'refused')) out.push(k.indexOf('d_') === 0 ? ((DET.filter(function (d) { return 'd_' + d[0] === k; })[0] || [0, 'A detail'])[1]) : LAB[k] || k); });
  if (p.pd) Object.keys(p.pd).forEach(function (k) { if (pdChanged(p, k)) out.push(k.charAt(0) === 'o' ? 'Offer' : 'Price'); });
  if (tblChanged(p)) out.push('Stock');
  return out;
}
function fstInner(p, k) {
  var s = fsGet(p, k); if (!s) return { h: '', c: '' };
  var t = { saving: '<span class="spin" aria-hidden="true"></span>Saving…', slow: '<span class="spin" aria-hidden="true"></span>Still saving…', saved: ic('check') + 'Saved', savedq: 'Saved ' + S.now, queued: 'Waiting to save', editing: '' };
  if (s.s === 'failed') return { h: 'Not saved. <button class="link" type="button" data-act="retry" data-arg="' + k + '">Try again</button>', c: 'is-failed' };
  if (s.s === 'refused') return { h: esc(s.msg), c: 'is-failed' };
  return { h: t[s.s] || '', c: s.s === 'savedq' ? 'quiet' : '' };
}
function fstHTML(p, k) { var o = fstInner(p, k); return '<span class="fst ' + o.c + '" data-fst="' + k + '">' + o.h + '</span>'; }
var SEC_KEYS = { photos: ['photos'], basics: ['name', 'cat', 'code', 'silver', 'desc', 'care'], sizes: ['sizes'], price: ['price'], details: DET.map(function (d) { return 'd_' + d[0]; }) };
function secStat(p, id) {
  var ks = SEC_KEYS[id] || [], best = null, rank = { failed: 5, refused: 5, queued: 4, slow: 3, saving: 3, saved: 2, savedq: 1 };
  ks.forEach(function (k) { var s = fsGet(p, k); if (s && rank[s.s] && (!best || rank[s.s] > rank[best.s])) best = s; });
  if (!best) return '';
  var o = { failed: 'Not saved', refused: 'Not saved', queued: 'Waiting to save', slow: 'Saving…', saving: 'Saving…', saved: ic('check') + 'Saved', savedq: 'Saved ' + S.now };
  return o[best.s];
}
function secOk(p, id) {
  if (id === 'photos') return p.photos.some(okPh);
  if (id === 'basics') return !!(p.name.trim() && p.cat && hasCode(p) && p.silver && p.desc.trim() && p.care.trim());
  if (id === 'sizes') return p.mode === 'each' ? p.pieces.some(function (x) { return x.st !== 'sold'; }) : p.sizes.some(function (r) { return r.on && Number(r.qty) > 0; });
  if (id === 'price') return p.price != null;
  return null;
}

/* ---------- patching the page without re-rendering (typing keeps its place) ---------- */
function patchPage(p) {
  ['phone', 'computer'].forEach(function (k) {
    var f = F[k]; if (!f.el || f.screen.n !== 'product' || f.screen.code !== p.code) return;
    var el = f.el;
    if (R3S.opt === 2) { o2Patch(f, p); return; }
    [].forEach.call(el.querySelectorAll('[data-fst]'), function (e) {
      var o = fstInner(p, e.dataset.fst); e.innerHTML = o.h; e.className = 'fst ' + o.c;
      var inp = el.querySelector('[data-fk="' + e.dataset.fst + '"]'); if (inp) { inp.classList.toggle('is-failed', o.c === 'is-failed'); if (o.c === 'is-failed') inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid'); }
    });
    [].forEach.call(el.querySelectorAll('[data-sstat]'), function (e) { e.innerHTML = secStat(p, e.dataset.sstat); });
    var h = el.querySelector('[data-savehdr]'); if (h) h.textContent = saveHdr(p);
    [].forEach.call(el.querySelectorAll('[data-nsk]'), function (e) { e.hidden = !pdChanged(p, e.dataset.nsk); });
    var nm = el.querySelector('[data-pname]'); if (nm) nm.textContent = p.name || 'New product';
    var sp = el.querySelector('[data-pstamp]'); if (sp) sp.outerHTML = pstamp(p);
    var rd = el.querySelector('.ready'); if (rd && !f.sheet) { var tmp = document.createElement('div'); tmp.innerHTML = readyBar(f, p); var btns = function (x) { return [].map.call(x.querySelectorAll(':scope > .btn'), function (b) { return b.outerHTML; }).join(''); }; if (btns(rd) === btns(tmp.firstChild)) { rd.className = tmp.firstChild.className; rd.querySelector('.msg').innerHTML = tmp.firstChild.querySelector('.msg').innerHTML; } else rd.replaceWith(tmp.firstChild); /* r6: the buttons stay, so a tap that also saves a field is not lost */ el.style.setProperty('--bar-h', el.querySelector('.ready').offsetHeight + 'px'); }
    var jl = el.querySelector('.jump'); if (jl) jl.innerHTML = jumpInner(p);
    var sv = el.querySelector('[data-save="price"]'); if (sv) { var on = priceReady(p); if (on) sv.removeAttribute('aria-disabled'); else sv.setAttribute('aria-disabled', 'true'); }
    var st = el.querySelector('[data-save="table"]'); if (st) { var c = tblChanged(p); if (c) st.removeAttribute('aria-disabled'); else st.setAttribute('aria-disabled', 'true'); var ct = el.querySelector('[data-tblcount]'); if (ct) ct.textContent = c ? c + (c === 1 ? ' row changed' : ' rows changed') : 'No changes'; }
  });
}
function pstamp(p) { return '<span data-pstamp style="display:contents">' + stamp(ds(p)) + '</span>'; }
function repaint(p) { renderAll(); if (p) patchPage(p); }

/* ---------- product page ---------- */
function netBand() {
  return R3S.net === 'offline' ? '<div class="netband"><strong>Offline.</strong> Changes kept on this phone.</div>' : R3S.net === 'slow' ? '<div class="netband">Slow network. Saving may take a while.</div>' : '';
}
function noteBlock(f, p) {
  var h = '';
  if (R3S.restored && R3S.restoredCode === p.code) h += '<div class="note ok" role="status">' + ic('check') + '<span>Your ' + R3S.restored + (R3S.restored === 1 ? ' change was' : ' changes were') + ' kept and saved.</span><button class="link" type="button" data-act="notedismiss">Dismiss</button></div>';
  if (p.theirs && !p.theirsShown) h += '<div class="note" role="status"><span>Ravi changed ' + LAB[p.theirs.key] + ' 2 min ago.</span><button class="link" type="button" data-act="noteshow">Show</button></div>';
  if (p.status === 'archived') h += '<div class="note"><span>Archived at ' + (p.archivedAt || S.now) + '.</span>' + (isEd() ? '' : '<button class="link" type="button" data-act="restore">Bring back as a draft</button>') + '</div>';
  return h;
}
function jumpInner(p) {
  return [['photos', 'Photos'], ['basics', 'Basics'], ['sizes', 'Stock'], ['price', 'Price'], ['details', 'More']].map(function (x) {
    var ok = secOk(p, x[0]);
    return '<button class="chip jchip" type="button" data-act="goto" data-arg="' + x[0] + '"><span class="sd' + (ok ? ' ok' : '') + (ok == null ? ' none' : '') + '" aria-hidden="true">' + (ok ? ic('check') : '') + '</span>' + x[1] + '<span class="sr">' + (ok ? ', done' : ok == null ? '' : ', not done') + '</span></button>';
  }).join('');
}
var CAPS = { sizes: 'Tap Save stock to change what customers can buy', price: 'Prices are saved only when you tap Save price' };
function cap(id) { var t = id === 'price' && isMgr() ? 'New prices go to Asha only when you tap Send for approval' : CAPS[id]; return '<p class="seccap" data-cap="' + id + '">' + t + '</p>'; }
function sect(f, p, id, title, inner) {
  return '<section class="sect" data-sect="' + id + '" id="s-' + f.k + '-' + id + '"><div class="sh"><h2 tabindex="-1" data-sec="' + id + '">' + title + '</h2><span class="sstat" data-sstat="' + id + '">' + secStat(p, id) + '</span></div>' + inner + '</section>';
}
function fld(f, p, key, label, kind, ro, o) {
  o = o || {}; var v = getv(p, key), id = 'pg-' + key;
  if (ro) return '<div class="ro"><span class="rl">' + label + '</span><span class="rv">' + (esc(v) || '–') + '</span></div>';
  var st = fsGet(p, key), bad = st && (st.s === 'failed' || st.s === 'refused');
  var attrs = 'data-fid="' + id + '" data-fk="' + key + '" data-jump="' + (o.jump || key) + '"' + (bad ? ' aria-invalid="true"' : '');
  var c;
  if (kind === 'area') c = '<textarea class="field' + (bad ? ' is-failed' : '') + '" rows="2" maxlength="4000" ' + attrs + '>' + esc(v) + '</textarea>';
  else if (kind === 'sel') c = '<select class="field" ' + attrs + '>' + (o.placeholder ? '<option value="">' + o.placeholder + '</option>' : '') + o.opts.map(function (x) { return '<option' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
  else if (kind === 'chk') return '<label class="chk"><input type="checkbox" ' + attrs + (v ? ' checked' : '') + '>' + label + '</label>' + fstHTML(p, key);
  else c = '<input class="field' + (bad ? ' is-failed' : '') + (o.mono ? ' mono' : '') + '" ' + (kind === 'num' ? 'inputmode="numeric" ' : '') + 'maxlength="' + (o.max || 200) + '" ' + attrs + ' value="' + esc(v) + '">';
  return '<div class="fgrp"><label><span class="lrow">' + label + (o.help ? '<button class="qbtn" type="button" data-act="info" data-arg="' + o.help + '" aria-label="Why: ' + label + '">?</button>' : '') + '</span>' + c + '</label>' + fstHTML(p, key) + '</div>';
}

function secPhotos(f, p, ro) {
  var n = p.photos.length, inner = '';
  if (!n) inner += ro ? '<p class="sub">No photos yet.</p>' : '<div class="dash-tile"><button class="btn" type="button" data-act="takephoto" data-arg="pg" data-jump="photos">Add the first photo</button></div>';
  else inner += '<div class="tiles">' + p.photos.map(function (ph, i) { return tile(p, ph, i, ro); }).join('') + '</div>';
  if (p.pmsg.length) inner += '<div class="msgs" role="status">' + p.pmsg.map(function (m) { return '<p class="err">' + esc(m) + '</p>'; }).join('') + '</div>';
  if (!ro) inner += '<div class="tilerow">' + (n ? '<button class="btn" type="button" data-act="takephoto" data-arg="pg" data-jump="photos"' + (n >= 5 ? ' aria-disabled="true"' : '') + '>Take photo</button>' : '') + '<button class="btn" type="button" data-act="choosephoto" data-arg="pg"' + (n >= 5 ? ' aria-disabled="true"' : '') + '>Choose</button><span class="reason">' + n + ' of 5</span></div><div class="tilerow"><button class="link" type="button" data-act="guide">How to take a good photo</button><button class="link" type="button" data-act="samplephoto" data-arg="pg">Add a sample photo (mock only)</button></div>';
  return sect(f, p, 'photos', 'Photos', inner);
}
function lockNote() { return '<p class="lock reason"><strong>Locked.</strong> Live products are changed by Asha or Ravi.</p>'; }
function tile(p, ph, i, ro) {
  var body, main = i === 0 && ph.st === 'ok' ? '<span class="maintag">MAIN</span>' : '';
  if (ph.st === 'uploading') body = '<span class="prog" role="progressbar" aria-valuenow="' + ph.pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="Uploading photo ' + (i + 1) + '"><i style="width:' + ph.pct + '%"></i></span><span class="reason">Uploading…</span>';
  else if (ph.st === 'waiting') body = '<span class="reason">Waiting for network</span><button class="link" type="button" data-act="photo-retry" data-arg="' + i + '">Retry</button>';
  else if (ph.st === 'refused') body = '<span class="err">' + esc(ph.msg) + '</span>';
  else body = '';
  var acts = ro ? '' : '<div class="tact">' + (ph.st === 'refused' ? '<button class="btn" type="button" data-act="photo-remove" data-arg="' + i + '">Remove</button>' : '<button class="icon-btn" type="button" data-act="photo-left" data-arg="' + i + '" aria-label="Move earlier"' + (i === 0 ? ' aria-disabled="true"' : '') + '>‹</button><button class="icon-btn" type="button" data-act="photo-right" data-arg="' + i + '" aria-label="Move later"' + (i === p.photos.length - 1 ? ' aria-disabled="true"' : '') + '>›</button><button class="icon-btn" type="button" data-act="photo-more" data-arg="' + i + '" aria-label="More for photo ' + (i + 1) + '">' + ic('more') + '</button>') + '</div>';
  return '<div class="ptile' + (ph.st !== 'ok' ? ' is-' + ph.st : '') + '"' + (ro ? '' : ' draggable="true" data-pi="' + i + '"') + '><div class="pimg" role="img" aria-label="' + esc(ph.alt) + '">' + main + '<span class="pn">PHOTO ' + (i + 1) + '</span></div>' + body + acts + '</div>';
}

function secBasics(f, p, ro) {
  var out = ro ? lockNote() : '';
  var cats = CATS.slice(), sv = p.silver && SILVER.indexOf(p.silver) < 0 ? SILVER.concat([p.silver]) : SILVER; /* a switched-off type stays on the product that has it */
  out += '<div class="form">' + fld(f, p, 'name', 'Name', 'txt', ro, { max: 80 }) + fld(f, p, 'cat', 'Category', 'sel', ro, { opts: cats, placeholder: 'Choose a category' }) +
    fld(f, p, 'code', 'Code', 'txt', ro, { mono: true, max: 20, help: 'code' }) + fld(f, p, 'silver', 'Silver', 'sel', ro, { opts: sv, placeholder: 'Choose silver', help: 'silver' }) +
    fld(f, p, 'desc', 'Description', 'area', ro) + fld(f, p, 'care', 'Care', 'area', ro) + '</div>';
  return sect(f, p, 'basics', 'Basics', out);
}

/* sizes table (shared by Quick add and the product page) */
function szRows(f, ctx, holder, o) {
  var phone = f.k === 'phone', calc = o.calc, showPrice = o.price, rows = holder;
  var head = phone ? '' : '<div class="szh"><span></span><span>Size</span><span>How many</span>' + (calc ? '<span>Weight (g)</span>' : '') + (showPrice ? '<span>Price</span>' : '') + (o.now ? '<span>Price now</span>' : '') + '</div>';
  return '<div class="szt' + (calc ? ' calc' : '') + (showPrice ? ' hasp' : '') + (o.now ? ' hasnow' : '') + '" role="group" aria-label="Sizes">' + head + rows.map(function (r, i) {
    var lk = r.locked, id = ctx + '-' + i, open = phone && o.open === i;
    var tick = '<button class="tickbtn" type="button" role="checkbox" aria-checked="' + !!r.on + '" aria-label="Size ' + esc(r.n) + (lk ? ', has stock' : '') + '" data-act="sz-tick" data-arg="' + ctx + '|' + i + '"' + (lk ? ' aria-disabled="true"' : '') + '><span class="tick' + (r.on ? ' on' : '') + '">' + (r.on ? ic('check') : '') + '</span></button>';
    var qty = '<input class="field price" inputmode="numeric" aria-label="How many, size ' + esc(r.n) + '" data-fid="' + id + '-qty" data-sz="qty" data-ctx="' + ctx + '" data-i="' + i + '" value="' + esc(r.qty) + '"' + (r.on ? '' : ' disabled') + '>';
    var wt = calc ? '<input class="field price" inputmode="decimal" aria-label="Weight in grams, size ' + esc(r.n) + '" data-fid="' + id + '-wt" data-sz="wt" data-ctx="' + ctx + '" data-i="' + i + '" value="' + esc(r.wt) + '"' + (r.on ? '' : ' disabled') + '>' : '';
    var pr = showPrice ? '<input class="field price" inputmode="numeric" aria-label="Price, size ' + esc(r.n) + '" data-fid="' + id + '-price" data-sz="price" data-ctx="' + ctx + '" data-i="' + i + '" value="' + esc(r.price) + '"' + (r.on ? '' : ' disabled') + (i === o.firstOn ? ' data-jump="price"' : '') + '>' : '';
    var now = o.now ? '<span class="now price">' + (o.nowOf(i)) + '</span>' : '';
    var err = r.err ? '<span class="err szerr" id="' + id + '-err">' + esc(r.err) + '</span>' : '';
    if (phone) {
      var sum = '<button class="szsum" type="button" data-act="sz-open" data-arg="' + ctx + '|' + i + '" aria-expanded="' + open + '"><span class="szn">' + esc(r.n) + '</span><span class="szq">' + (lk ? 'Has stock · ' : '') + (r.on ? (Number(r.qty) || 0) + ' pcs' + (showPrice && r.price ? ' · ₹' + Number(r.price).toLocaleString('en-IN') : '') : 'Not sold') + '</span>' + ic('chev') + '</button>';
      return '<div class="szrow' + (open ? ' open' : '') + (r.err ? ' bad' : '') + '"><div class="szline">' + tick + sum + '</div>' + (open || r.err ? '<div class="szedit">' + '<label>How many' + qty + '</label>' + (calc ? '<label>Weight (g)' + wt + '</label>' : '') + (showPrice ? '<label>Price' + pr + '</label>' : '') + '</div>' + err : '') + '</div>';
    }
    return '<div class="szrow' + (r.err ? ' bad' : '') + '">' + tick + '<span class="szn">' + esc(r.n) + (lk ? '<span class="reason"> Has stock</span>' : '') + '</span>' + qty + wt + pr + now + err + '</div>';
  }).join('') + '</div>';
}

function modeSeg(p, locked) {
  var each = p.mode === 'each';
  return '<div class="seg3" role="group" aria-label="Are the pieces different?"><span class="fl">Are the pieces different? <button class="qbtn" type="button" data-act="info" data-arg="pieces" aria-label="Why: are the pieces different">?</button></span><div class="chips">' +
    '<button class="chip" type="button" data-act="modeswitch" data-arg="same" aria-pressed="' + !each + '"' + (locked ? ' aria-disabled="true"' : '') + '>All the same: one price per size</button>' +
    '<button class="chip" type="button" data-act="modeswitch" data-arg="each" aria-pressed="' + each + '"' + (locked ? ' aria-disabled="true"' : '') + '>Each one is different: its own weight and code</button></div>' + (locked ? '<span class="reason">Locked once there is stock or a price.</span>' : '') + '</div>';
}
function secSizes(f, p, o) {
  o = o || {};
  var ed = isEd(), live = p.status === 'live', each = p.mode === 'each', locked = p.pieces.length > 0 || p.sizes.some(function (r) { return r.locked || r.price != null; });
  var out = (o.noFoot ? '' : cap('sizes')) + (o.noMode ? '' : modeSeg(p, locked));
  if (each) out += pieceTable(f, p);
  else {
    var t = getTbl(p), multi = t.length > 1, calc = p.calc;
    var firstOn = -1; t.forEach(function (r, i) { if (r.on && firstOn < 0) firstOn = i; });
    out += '<div class="chips sizechips"><button class="chip" type="button" data-act="sizelist" data-arg="pg|one" aria-pressed="' + !multi + '"' + (locked ? ' aria-disabled="true"' : '') + '>One size</button>' + (R3S.noLists ? '' : '<button class="chip" type="button" data-act="sizelist" data-arg="pg|ring" aria-pressed="' + multi + '"' + (locked ? ' aria-disabled="true"' : '') + '>Ring sizes 7 to 12</button>') + '</div>' + (R3S.noLists ? '<p class="reason">Only one size so far. <button class="link" type="button" data-act="go" data-arg="lists|">Make a size list</button></p>' : '');
    if (multi && !ed) out += '<label class="same">Same price for all ticked<span class="pre"><span>₹</span><input class="field price" inputmode="numeric" data-fid="pg-same" data-sz="same" data-ctx="pg" value="' + esc(p.same || '') + '"></span></label>';
    out += szRows(f, 'pg', t, { calc: calc, price: multi && !ed, now: multi, firstOn: firstOn, open: p.openRow, nowOf: function (i) { var r = p.sizes[i]; return r && r.on ? (r.price == null ? '–' : rupee(r.price)) + (r.pend != null && !ed ? '<span class="pend">' + rupee(r.pend) + ' waiting</span>' : '') : ''; } });
    var nOn = t.filter(function (r) { return r.on; }).length, c = tblChanged(p);
    var lab = multi ? (isMgr() ? 'Save stock and send ' + nOn + ' prices' : 'Save stock (' + nOn + ' sizes)') : 'Save stock';
    if (!o.noFoot) out += '<div class="tblfoot"><span class="reason" data-tblcount>' + (c ? c + (c === 1 ? ' row changed' : ' rows changed') : 'No changes') + '</span><button class="btn primary" type="button" data-act="sz-save" data-save="table"' + (c ? '' : ' aria-disabled="true"') + '>' + lab + '</button></div>';
  }
  return sect(f, p, 'sizes', 'Sizes and stock', out);
}

function pieceTable(f, p) {
  var pf = p.pf || (p.pf = { size: 'One size', wts: '', cnt: '' });
  var list = pieceParse(pf), btn = list.err ? list.err : list.n ? 'Add ' + list.n + (list.n === 1 ? ' piece' : ' pieces') : 'Add pieces';
  var out = '<div class="form addp"><label>Size<select class="field" data-fid="pc-size" data-pcf="size">' + ['One size'].concat(RING_SIZES).map(function (x) { return '<option' + (x === pf.size ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
    '<label>Weights in grams, separated by commas<input class="field" data-fid="pc-wts" data-pcf="wts" placeholder="4.2, 4.5, 3.9" value="' + esc(pf.wts) + '"></label><p class="readback reason" data-readback role="status">' + esc(list.read) + '</p>' +
    '<label>Or just how many<input class="field" inputmode="numeric" data-fid="pc-cnt" data-pcf="cnt" value="' + esc(pf.cnt) + '"></label><button class="btn primary" type="button" data-act="addpieces" data-add' + (list.n && !list.err ? '' : ' aria-disabled="true"') + '>' + esc(btn) + '</button></div>';
  if (!p.pieces.length) return out + '<p class="reason">No pieces yet.</p>';
  out += '<div class="pcl">' + p.pieces.map(function (c, i) {
    var sold = c.st === 'sold';
    return '<div class="pcr' + (sold ? ' sold' : '') + '"><span class="mono code">' + esc(c.code) + '</span><span class="pw">' + (c.wt ? c.wt + ' g' : '–') + '</span>' + (sold ? '<span class="reason">Sold</span>' : (c.price == null ? stamp('needs') : p.status === 'live' ? stamp('live') : stamp('draft'))) + '<span class="price pnow">' + (c.price == null ? '–' : rupee(c.price)) + '</span>' + (sold ? '<span></span>' : '<button class="btn" type="button" data-act="sold" data-arg="' + i + '">Mark sold</button>') + '<button class="btn" type="button" data-future="scan" data-act="toast" data-arg="Add tag: later">Add tag</button></div>';
  }).join('') + '</div>';
  return out;
}
function pieceParse(pf) {
  var w = String(pf.wts || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean), n, read = '', err = '';
  if (w.length) {
    var bad = w.filter(function (x) { return !/^\d+(\.\d+)?$/.test(x) || Number(x) <= 0; });
    if (bad.length) err = 'Fix the weights'; n = w.length;
    read = err ? 'Weights need numbers, for example 4.2, 4.5, 3.9.' : n + (n === 1 ? ' piece: ' : ' pieces: ') + w.map(function (x) { return x + ' g'; }).join(', ');
  } else if (Number(pf.cnt) > 0) { n = Math.floor(Number(pf.cnt)); read = n + (n === 1 ? ' piece, no weight yet.' : ' pieces, no weight yet.'); }
  else { n = 0; read = 'Type the weights, or how many.'; }
  if (n > 100) err = '100 pieces at most at once';
  return { n: n, w: w, read: err === '100 pieces at most at once' ? '100 pieces at most at once.' : read, err: err };
}

function nsMark(p, k) { return '<span class="notsaved" data-nsk="' + k + '"' + (pdChanged(p, k) ? '' : ' hidden') + '>Not saved</span>'; }
function priceReady(p) {
  if (isEd() || R3S.net === 'offline') return false;
  if (p.mode === 'each') return Object.keys(p.pd || {}).some(function (k) { return pdChanged(p, k); });
  return Object.keys(p.pd || {}).some(function (k) { return pdChanged(p, k); });
}
function secPrice(f, p, o) {
  o = o || {};
  var inner = '';
  if (R3S.priceErr) return sect(f, p, 'price', 'Price', '<p class="err">Could not load Price. The other sections still work.</p><button class="btn" type="button" data-act="priceretry">Try again</button>');
  if (isEd()) return sect(f, p, 'price', 'Price', '<p>Price is set by Asha or Ravi.</p>' + (p.price != null ? '<p class="sub">Price now <span class="price">' + rupee(p.price) + '</span></p>' : ''));
  var offline = R3S.net === 'offline';
  var pend = pendingFor(p), wait = '';
  var multiP = p.mode !== 'each' && p.sizes.length > 1;
  if (!o.noBtn) inner += multiP ? '<p class="seccap" data-cap="price">Prices are saved only when you tap Save stock above</p>' : cap('price');
  if (p.pend != null || pend.length) { var who = pend[0] ? pend[0].who : 'Ravi'; wait = '<span class="pend" data-pend="price"><span class="price">' + rupee(p.pend != null ? p.pend : pend[0].price) + '</span> waiting for Asha' + (isOwner() ? ' · sent by ' + who : '') + '</span>'; }
  var rows = '';
  if (p.mode === 'each') {
    if (!p.pieces.length) rows = '<p class="reason">Add pieces first. Prices are set per piece.</p>';
    else {
      rows = '<label class="same">Same price for all new pieces<span class="pre"><span>₹</span><input class="field price" inputmode="numeric" data-fid="pg-samepc" data-pf="samepc" value="' + esc(p.samepc || '') + '"></span></label>';
      rows += p.pieces.map(function (c, i) {
        if (c.st === 'sold') return '';
        var v = p.pd && p.pd['c' + i] != null ? p.pd['c' + i] : (c.price == null ? '' : String(c.price));
        return '<div class="prr"><span class="mono code">' + esc(c.code) + '</span><span class="pre"><span>₹</span><input class="field price" inputmode="numeric" aria-label="Price, piece ' + esc(c.code) + '" data-fid="pg-pc' + i + '" data-pf="c' + i + '"' + (i === 0 ? ' data-jump="price"' : '') + ' value="' + esc(v) + '"></span>' + nsMark(p, 'c' + i) + (c.pend != null ? '<span class="pend" data-pend="piece"><span class="price">' + rupee(c.pend) + '</span> waiting for Asha</span>' : '') + (p.perr['c' + i] ? '<span class="err">' + esc(p.perr['c' + i]) + '</span>' : '') + '</div>';
      }).join('');
    }
  } else if (p.sizes.length > 1) {
    rows = '<p class="sub">Prices are in the sizes table above. Price now: ' + p.sizes.filter(function (r) { return r.on; }).map(function (r) { return esc(r.n) + ' ' + (r.price == null ? '–' : rupee(r.price)); }).join(', ') + '.</p>' + (wait ? wait : '');
  } else {
    var r0 = p.sizes[0], v0 = p.pd && p.pd['0'] != null ? p.pd['0'] : (r0.price == null ? '' : String(r0.price));
    rows = '<p class="sub pnow" data-pnow>Price now ' + (r0.price != null ? '<span class="price">' + rupee(r0.price) + '</span>' : 'not set') + '</p>' + '<label><span class="lrow">' + (isMgr() ? 'New price (sent for approval)' : 'New price') + nsMark(p, '0') + '</span><span class="pre"><span>₹</span><input class="field price" inputmode="numeric" data-fid="pg-price-0" data-pf="0" data-jump="price" value="' + esc(v0) + '"' + (p.perr['0'] ? ' aria-invalid="true"' : '') + '></span></label>' + (p.perr['0'] ? '<span class="err">' + esc(p.perr['0']) + '</span>' : '') + wait;
  }
  inner += rows;
  var multiCount = p.mode !== 'each' && p.sizes.length > 1;
  if (!multiCount && o.noBtn) { /* Option 2: the step's one button saves */ }
  else if (!multiCount) {
    var lab = isMgr() ? 'Send for approval' : 'Save price', rdy = priceReady(p);
    inner += '<div class="btn-row"><button class="btn primary" type="button" data-act="saveprice" data-save="price"' + (rdy ? '' : ' aria-disabled="true"') + ' aria-describedby="pwhy-' + f.k + '">' + lab + '</button>' + (isOwner() && p.price != null && p.mode !== 'each' ? '<button class="btn" type="button" data-act="clearprice">Clear price</button>' : '') + '<span class="reason" id="pwhy-' + f.k + '">' + (offline ? 'Needs a connection' : '') + '</span></div>';
  } else if (offline && !o.noBtn) inner += '<p class="reason">Needs a connection</p>';
  return sect(f, p, 'price', 'Price', inner);
}

function secDetails(f, p, ro) {
  var open = p.moreOpen ? ' open' : '', out = '';
  if (ro) return sect(f, p, 'details', 'More details', lockNote());
  out += '<div class="fgrp"><span class="fl">Price <button class="qbtn" type="button" data-act="info" data-arg="price" aria-label="Why: price">?</button></span><div class="chips"><button class="chip" type="button" data-act="calc" data-arg="0" aria-pressed="' + !p.calc + '"' + (p.sizes.some(function (r) { return r.locked || r.price != null; }) ? ' aria-disabled="true"' : '') + '>I type the price</button><button class="chip" type="button" data-act="calc" data-arg="1" aria-pressed="' + p.calc + '"' + (p.sizes.some(function (r) { return r.locked || r.price != null; }) ? ' aria-disabled="true"' : '') + '>Work it out from the weight</button></div></div>';
  if (p.calc) out += '<div class="btn-row"><button class="btn" type="button" data-act="usesug">Use suggested ' + rupee(1240) + '</button><span class="reason">Weight per size is in the sizes table.</span></div>';
  out += '<div class="form">' + DET.map(function (d) {
    var k = 'd_' + d[0];
    if (d[2] === 'chk') return fld(f, p, k, d[1], 'chk', false);
    if (d[2] === 'sel') return fld(f, p, k, d[1], 'sel', false, { opts: ['Returns allowed', 'No returns'], jump: k });
    return fld(f, p, k, d[1], d[2] === 'num' ? 'num' : 'txt', false, { jump: k, max: 200 });
  }).join('') + '</div>';
  if (!isEd()) out += '<div class="fgrp"><span class="fl">Offer price</span>' + p.sizes.filter(function (r) { return r.on; }).map(function (r) {
    var i = p.sizes.indexOf(r), v = p.pd && p.pd['o' + i] != null ? p.pd['o' + i] : (r.offer == null ? '' : String(r.offer));
    return '<label class="offer">' + esc(r.n) + '<span class="pre"><span>₹</span><input class="field price" inputmode="numeric" data-fid="pg-o' + i + '" data-pf="o' + i + '" value="' + esc(v) + '"></span></label>';
  }).join('') + '<span class="reason">Offers are saved with ' + (isMgr() ? 'Send for approval' : 'Save price') + '.</span></div>';
  return '<section class="sect" data-sect="details" id="s-' + f.k + '-details"><details class="mored"' + open + ' data-mored><summary><h2 tabindex="-1" data-sec="details">' + ic('chev') + 'More details</h2><span class="sstat" data-sstat="details">' + secStat(p, 'details') + '</span></summary>' + out + '</details></section>';
}

function readyBar(f, p, o) {
  o = o || {};
  var m = miss(p), live = p.status === 'live', ed = isEd(), mg = isMgr(), msg, btns = '', cls = 'ready';
  var prev = '<button class="btn" type="button" data-act="preview" data-arg="' + p.code + '"' + (R3S.net === 'offline' ? ' aria-disabled="true" title="Needs a connection"' : '') + '>' + ic('eye') + 'Preview</button>';
  var link = function (x) { return '<button class="link" type="button" data-act="jump" data-arg="' + x[1] + '">' + x[0] + '</button>'; }, links = o.short ? function (a) { return '<span class="shortn">' + a.length + (a.length === 1 ? ' thing' : ' things') + '</span>'; } : function (a) { return a.map(function (x, i) { return link(x) + (i < a.length - 1 ? '<span class="cm">,</span>' : ''); }).join(''); };
  if (live) { cls += ' compact'; msg = 'Live since ' + (p.liveSince || S.now); btns = prev; }
  else if (ed) {
    var nm = m.filter(function (x) { return x[0] !== 'price'; }), onlyPrice = m.length === 1 && m[0][0] === 'price';
    msg = !m.length ? 'Ready to publish. Asha or Ravi publishes it.' : onlyPrice ? 'Ready for a price. Asha or Ravi sets it.' : '<span class="miss">Missing: </span>' + links(nm) + (m.length > nm.length ? ' and a price (Asha or Ravi sets it)' : '');
    btns = prev;
  } else if (mg && m.length === 1 && m[0][0] === 'price' && (p.pend != null || pendingFor(p).length)) {
    msg = 'Waiting for Asha to approve the price. <button class="link" type="button" data-act="go" data-arg="approvals|">Sent for approval</button><span class="sr" id="why-' + f.k + '">You can publish once Asha approves the price.</span>'; btns = prev + '<button class="btn primary" type="button" data-act="publish" data-arg="' + p.code + '" aria-disabled="true" aria-describedby="why-' + f.k + '">Publish</button>';
  } else if (m.length) {
    msg = '<span class="miss">Missing: </span>' + links(m) + '<span class="sr" id="why-' + f.k + '">Add ' + listWords(m.map(function (x) { return x[0]; })) + ' to publish.</span>';
    btns = prev + '<button class="btn primary" type="button" data-act="publish" data-arg="' + p.code + '" aria-disabled="true" aria-describedby="why-' + f.k + '">Publish</button>';
  } else { msg = 'Ready to publish'; btns = prev + '<button class="btn primary" type="button" data-act="publish" data-arg="' + p.code + '">Publish</button>'; }
  return '<div class="' + cls + '"><span class="msg">' + msg + '</span>' + btns + '</div>';
}

R3.product = function (f) {
  var code = f.screen.code, p = P(code);
  if (code === 'ZZZ-0000' || !p) return '<div class="errpage"><h1 class="h1">We could not find this product</h1><p class="sub">It may have been removed from the link. Nothing was lost.</p><div class="btn-row"><button class="btn primary" type="button" data-act="nav" data-arg="products">Back to Products</button></div></div>';
  ensure(p); syncAgg(p);
  f.seenP = f.seenP || {};
  if (!f.seenP[code]) { f.seenP[code] = 1; f.screen.sk = true; setTimeout(function () { f.screen.sk = false; if (f.screen.n === 'product' && f.screen.code === code) renderFrame(f); }, 450); }
  if (f.screen.sk || R3S.showLoading) {
    var bar = function (w, h) { return '<span class="bar" style="display:block;width:' + w + ';height:' + (h || 14) + 'px"></span>'; };
    var sk = '<div class="skel pgskel" aria-busy="true" aria-label="Loading product">' + bar('55%', 26) + '<span class="skel-stamp"></span>' + ['Photos', 'Basics', 'Sizes and stock', 'Price', 'More details'].map(function () { return '<div class="sect skelsect">' + bar('35%') + bar('90%') + bar('70%') + '</div>'; }).join('') + '</div>';
    return sk;
  }
  if (R3S.opt === 2) return o2Page(f, p);
  var ed = isEd(), ro = ed && p.status === 'live', comp = f.k === 'computer';
  if (f._jhCode !== code) { f._jhCode = code; f._jh = false; f._jy = null; }
  var head = '<div class="pgh' + (f._jh && !comp ? ' jhide' : '') + '"><div class="pgh-row"><button class="icon-btn" type="button" data-act="back" aria-label="Back">' + ic('back') + '</button><h1 class="h1 pgh-name" data-pname>' + esc(p.name || 'New product') + '</h1>' + pstamp(p) + (comp ? '<button class="btn" type="button" data-act="preview" data-arg="' + p.code + '"' + (R3S.net === 'offline' ? ' aria-disabled="true" title="Needs a connection"' : '') + '>' + ic('eye') + 'Preview</button>' : '') + '<button class="icon-btn" type="button" data-act="pmore" aria-label="More for this product">' + ic('more') + '</button></div><div class="pgh-sub"><span class="mono">' + esc(p.code) + '</span><span class="savehdr" role="status" data-savehdr>' + saveHdr(p) + '</span>' + pendLine(p) + '</div>' + netBand() + (comp ? '' : '<nav class="jump" aria-label="Sections">' + jumpInner(p) + '</nav>') + '</div>';
  var photos = secPhotos(f, p, ro), basics = secBasics(f, p, ro), sizes = secSizes(f, p), price = secPrice(f, p), det = secDetails(f, p, ro);
  var body = head + noteBlock(f, p);
  if (comp) body += '<div class="pcols"><div class="pcol">' + photos + basics + '</div><div class="pcol">' + sizes + price + det + '</div></div>';
  else body += photos + basics + sizes + price + det;
  return { body: body, bar: readyBar(f, p) };
};

/* ---------- autosave engine ---------- */
var TYPING = {}; /* typed, and saving in a moment: entering or leaving Practice saves these first, in the shop they were typed in */
function fieldInput(f, t, now) {
  var p = P(f.screen.code); if (!p || (isEd() && p.status === 'live')) return;
  var key = t.dataset.fk, v = t.type === 'checkbox' ? t.checked : String(t.value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  if (key === 'code') v = v.toUpperCase().replace(/\s+/g, '');
  if (t.type !== 'checkbox' && v !== t.value) { var at = t.selectionStart; t.value = v; if (key === 'code') try { t.setSelectionRange(at, at); } catch (x) {} }
  setv(p, key, v); p.ver = p.ver; clearTimeout(p._t[key]); delete TYPING[p.code + '|' + key];
  if (p.status === 'live' && REQ[key] && !String(v).trim()) { setFs(p, key, 'refused', 'A live product needs ' + REQ[key] + '.'); return; }
  setFs(p, key, 'editing');
  if (now) saveField(f, p, key); else { TYPING[p.code + '|' + key] = function () { saveField(f, p, key); }; p._t[key] = setTimeout(function () { saveField(f, p, key); }, 800); }
}
function saveField(f, p, key) {
  clearTimeout(p._t[key]); delete TYPING[p.code + '|' + key];
  var val = getv(p, key), sval = String(val);
  if (p.status === 'live' && REQ[key] && !sval.trim()) return setFs(p, key, 'refused', 'A live product needs ' + REQ[key] + '.');
  if (key === 'name' && !sval.trim()) return setFs(p, key, 'refused', 'Add a name.');
  if (key === 'code' && !sval && hasCode(p)) return setFs(p, key, 'refused', 'Add a code.');
  if (key === 'code' && S.products.some(function (x) { return x !== p && x.code === sval; })) return setFs(p, key, 'refused', 'Taken. Pick another code.');
  if (R3S.signedOut) { enqueue(p, key, val); setFs(p, key, 'queued'); if (!R3S.signShown) { R3S.signShown = true; f.sheet = { t: 'signedout' }; f.toasts = []; renderFrame(f); } return; }
  if (R3S.net === 'offline') { enqueue(p, key, val); setFs(p, key, 'queued'); /* never redraw the page being typed on: it would drop the cursor from the next field */ ['phone', 'computer'].forEach(function (k) { if (P(F[k].screen.code) !== p) renderFrame(F[k]); }); patchPage(p); return; }
  commit(f, p, key, val);
}
function enqueue(p, key, val) {
  R3S.queue = R3S.queue.filter(function (q) { return !(q.code === p.code && q.key === key); }); R3S.queue.push({ code: p.code, key: key, val: val, base: p.ver });
}
function commit(f, p, key, val) {
  if (R3S.failNext) { R3S.failNext = false; setFs(p, key, 'saving'); setTimeout(function () { setFs(p, key, 'failed'); var dl = key.indexOf('d_') === 0 ? (DET.filter(function (d) { return 'd_' + d[0] === key; })[0] || [0, 'this field'])[1] : LAB[key]; toast(f, 'Could not save ' + dl + '. Your text is kept.', null, { label: 'Try again', act: 'retry', arg: key }); var fe = f.el.querySelector('[data-fk="' + key + '"]'); if (fe && fe.scrollIntoView) fe.scrollIntoView({ block: 'center' }); }, 700); return; }
  if (p.theirs && p.theirs.key === key && !p.theirsDone) { f.sheet = { t: 'conflict', kind: 'text', key: key, mine: String(val), theirs: oneWord(String(val)), who: 'Ravi', at: p.theirs.at }; setFs(p, key, 'refused', 'Needs your choice'); f.toasts = []; renderFrame(f); return; }
  setFs(p, key, 'saving');
  var slow = R3S.net === 'slow';
  if (slow) setTimeout(function () { var s = fsGet(p, key); if (s && s.s === 'saving') setFs(p, key, 'slow'); }, 8000);
  run5(function () {
    if (getv(p, key) !== val) return; p.ver++; plog5(p, 'edited');
    setFs(p, key, 'saved'); setTimeout(function () { var s = fsGet(p, key); if (s && s.s === 'saved') setFs(p, key, 'savedq'); }, 2000);
  }, slow ? SLOW_MS : FAST_MS);
}
function flush() {
  if (R3S.signedOut || R3S.net === 'offline' || !R3S.queue.length) return;
  var q = R3S.queue.slice(); R3S.queue = []; var f = shownFrame(), n = q.length;
  q.forEach(function (e, i) { var p = P(e.code); if (!p) return; run5(function () { commit(f, p, e.key, e.val); }, 150 * i); });
  setTimeout(function () { toast(f, pfx() + 'Back online. Saved ' + n + (n === 1 ? ' change.' : ' changes.')); }, 150 * n + 600);
}
function shownFrame() { var vf = visibleFrames(), pf = vf.filter(function (k) { return F[k].screen.n === 'product'; }); return F[pf.length ? pf[pf.length - 1] : vf[vf.length - 1]]; }

/* ---------- prices, table ---------- */
/* the request names its size, so approving changes that size and no other */
function newApproval(p, price, r, pc) { S.approvals.forEach(function (a) { if (a.code === p.code && a.st === 'pending' && !a.busy && (pc || r) && rowOf(p, a) === (pc || r)) { a.st = 'taken'; a.removed = true; } }); /* r6: a newer price for the same size or piece replaces the one still waiting */ S.approvals.push({ id: Math.max.apply(null, S.approvals.map(function (a) { return a.id; }).concat([0])) + 1, who: 'Ravi', at: S.now, code: p.code, size: r ? r.n : null, piece: pc ? pc.code : null, old: pc ? pc.price : r ? r.price : p.price, price: price, st: 'pending' }); } /* pc: one piece, where each piece has its own price */
function savePrice(f, p) {
  var keys = Object.keys(p.pd || {}).filter(function (k) { return pdChanged(p, k); }), err = false, n = 0, sent = 0; p.perr = {};
  keys.forEach(function (k) { var v = p.pd[k], num = Number(String(v).replace(/[^\d]/g, '')); if (k.charAt(0) !== 'o' && (v === '' || num < 100)) { p.perr[k] = 'Price too low. It must be at least ₹100.'; err = true; } });
  if (err) { renderFrame(f); return; }
  var live = p.status === 'live';
  keys.forEach(function (k) {
    var v = p.pd[k], num = v === '' ? null : Number(String(v).replace(/[^\d]/g, ''));
    if (k.charAt(0) === 'o') { p.sizes[+k.slice(1)].offer = num; return; }
    if (k.charAt(0) === 'c') { var pc = p.pieces[+k.slice(1)]; if (isMgr()) { pc.pend = num; sent++; newApproval(p, num, null, pc); } else { pc.price = num; pc.pend = null; pc.rv = (pc.rv || 0) + 1; } n++; return; }
    var r = p.sizes[+k];
    if (isMgr()) { r.pend = num; sent++; newApproval(p, num, r); } else { r.price = num; r.pend = null; r.rv = (r.rv || 0) + 1; n++; }
  });
  p.pd = null;
  if (keys.length) plog5(p, isMgr() && sent ? 'asked to change the price of' : 'saved the price of', 'prices');
  if (isMgr() && sent) { if (p.price == null && p.status !== 'live') p.status = 'waiting'; syncAgg(p); renderAll(); toast(f, pfx() + 'Sent for approval. Asha will see ' + (sent === 1 ? 'it' : 'them') + ' in Approvals.'); return; }
  if (p.status === 'needs' || p.status === 'waiting') p.status = 'draft';
  p.ver++; syncAgg(p); renderAll(); toast(f, pfx() + 'Saved ' + (n === 1 ? 'the price.' : n + ' prices.'));
}
/* B-fix (Round 4 wording): name sizes and counts, never code prefixes. "Size 9 not saved: price too low." */
function szErrText(errs) {
  var by = {}, order = [];
  errs.forEach(function (e) { if (!by[e.why]) { by[e.why] = []; order.push(e.why); } by[e.why].push(e.n); });
  return order.map(function (w) { var a = by[w]; return ' ' + (a.length === 1 ? 'Size ' + a[0] : 'Sizes ' + listWords(a)) + ' not saved: ' + w + '.'; }).join('');
}
function szSave(f, p) {
  var t = getTbl(p), saved = 0, errs = [], sentP = 0, own = 0;
  t.forEach(function (r, i) {
    r.err = ''; var o = p.sizes[i]; if (!o) return;
    var q = String(r.qty).trim(), qn = Number(q);
    if (r.on && (q === '' || !(qn >= 0 && qn <= 100000) || qn !== Math.floor(qn))) { r.err = 'How many must be 0 to 100000.'; errs.push({ n: r.n, why: 'how many must be 0 to 100000' }); return; }
    var pn = r.price === '' ? null : Number(String(r.price).replace(/[^\d]/g, ''));
    if (r.on && r.price !== '' && pn < 100 && !isEd() && t.length > 1) { r.err = 'Price too low. It must be at least ₹100.'; errs.push({ n: r.n, why: 'price too low' }); return; }
    o.on = r.on; o.qty = r.on ? qn : o.qty; o.wt = r.wt; if (!r.on) { return; }
    if (!isEd() && t.length > 1 && r.on && r.price !== (o.price == null ? '' : String(o.price))) { if (isMgr()) { o.pend = pn; sentP++; newApproval(p, pn, o); } else { o.price = pn; o.pend = null; o.rv = (o.rv || 0) + 1; own++; } }
    o.locked = o.on && Number(o.qty) > 0; saved++;
  });
  if (sentP && p.price == null && p.status !== 'live') p.status = 'waiting';
  else if (!isMgr() && p.status === 'needs' && p.sizes.some(function (r) { return r.price != null; })) p.status = 'draft';
  p.tbl = null; getTbl(p).forEach(function (x, i) { var e = t[i]; if (e && e.err) { x.err = e.err; x.qty = e.qty; x.price = e.price; x.on = e.on; } });
  if (p.tbl.every(function (x) { return !x.err; })) p.tbl = null;
  if (saved) plog5(p, 'changed the sizes and stock of');
  if (sentP) plog5(p, 'asked to change the price of', 'prices'); else if (own) plog5(p, 'saved the price of', 'prices');
  p.ver++; syncAgg(p); setFs(p, 'sizes', 'saved'); setTimeout(function () { var s = fsGet(p, 'sizes'); if (s && s.s === 'saved') setFs(p, 'sizes', 'savedq'); }, 2000);
  renderAll(); patchPage(p);
  toast(f, pfx() + 'Saved ' + saved + (saved === 1 ? ' size' : ' sizes') + '.' + szErrText(errs));
}
function szInput(f, t) {
  var ctx = t.dataset.ctx, k = t.dataset.sz, holder, p = null;
  if (ctx === 'qa') holder = f.qa.rows; else { p = P(f.screen.code); holder = getTbl(p); }
  if (k === 'same') {
    var v = t.value.replace(/[^\d]/g, ''); if (ctx === 'qa') f.qa.same = v; else p.same = v;
    holder.forEach(function (r, i) { if (r.on) { r.price = v; var el = f.el.querySelector('[data-fid="' + ctx + '-' + i + '-price"]'); if (el) el.value = v; } });
  } else { var i = +t.dataset.i; holder[i][k] = k === 'wt' ? t.value : t.value.replace(/[^\d]/g, ''); if (k !== 'wt' && t.value !== holder[i][k]) t.value = holder[i][k]; holder[i].err = ''; }
  if (ctx === 'qa') qaRefresh(f); else patchPage(p);
}
function pcInput(f, t) {
  var p = P(f.screen.code), pf = p.pf; pf[t.dataset.pcf] = t.value;
  var list = pieceParse(pf), rb = f.el.querySelector('[data-readback]'); if (rb) rb.textContent = list.read;
  var b = f.el.querySelector('[data-add]'); if (b) { b.textContent = list.err ? list.err : list.n ? 'Add ' + list.n + (list.n === 1 ? ' piece' : ' pieces') : 'Add pieces'; if (list.n && !list.err) b.removeAttribute('aria-disabled'); else b.setAttribute('aria-disabled', 'true'); }
}
function priceInput(f, t) {
  var p = P(f.screen.code), k = t.dataset.pf; if (!p) return;
  var v = t.value.replace(/[^\d]/g, ''); if (v !== t.value) t.value = v;
  if (k === 'samepc') { p.samepc = v; p.pieces.forEach(function (c, i) { if (c.st !== 'sold') { p.pd = p.pd || {}; p.pd['c' + i] = v; var el = f.el.querySelector('[data-fid="pg-pc' + i + '"]'); if (el) el.value = v; } }); }
  else { p.pd = p.pd || {}; p.pd[k] = v; }
  delete p.perr[k]; patchPage(p);
}

/* ---------- photos ---------- */
function photoCheck(list, file) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) return 'This file is not a photo (JPEG, PNG, WebP or HEIC)';
  if (file.size > 10 * 1024 * 1024) return 'Too big: ' + Math.round(file.size / 1048576) + ' MB. The limit is 10 MB';
  if (list.filter(function (x) { return x.st !== 'refused'; }).length >= 5) return '5 photos already. Remove one to add another';
  if (R3S.uploads >= 30) return 'Too many uploads. Wait 4 minutes';
  return '';
}
function addPhoto(tgt, file) {
  var f = tgt.f, p = tgt.ctx === 'pg' ? P(f.screen.code) : null, list = p ? p.photos : f.qa.photos, msgs = p ? p.pmsg : null, why = photoCheck(list, file);
  if (why) { if (p) { p.pmsg = [file.name + ': ' + why]; } else f.qa.pmsg = file.name + ': ' + why; renderAll(); return; }
  if (p) p.pmsg = []; else f.qa.pmsg = '';
  R3S.uploads++;
  var ph = { id: 'ph' + (++uid), st: R3S.net === 'offline' ? 'waiting' : 'uploading', pct: 5, alt: (p ? shortName(p) : (f.qa.name || 'New product')) + ', photo ' + (list.length + 1), msg: '' };
  list.push(ph); stepUpload(f, p, ph); renderAll();
}
function stepUpload(f, p, ph) {
  if (ph.st !== 'uploading' || ph.keep) return;
  run5(function () {
    if (ph.st !== 'uploading') return; ph.pct += 35;
    if (ph.pct >= 100) { ph.pct = 100; ph.st = 'ok'; if (p) { p.photo = true; p.ver++; plog5(p, 'changed the photos of'); setFs(p, 'photos', 'saved'); setTimeout(function () { var s = fsGet(p, 'photos'); if (s && s.s === 'saved') setFs(p, 'photos', 'savedq'); }, 2000); } }
    renderAll(); if (p) patchPage(p); stepUpload(f, p, ph);
  }, 260);
}
function photosSaved(p) { plog5(p, 'changed the photos of'); p.ver++; syncAgg(p); setFs(p, 'photos', 'saved'); setTimeout(function () { var s = fsGet(p, 'photos'); if (s && s.s === 'saved') setFs(p, 'photos', 'savedq'); }, 2000); }
function fileTargets() {
  var mk = function (id) { var e = document.createElement('input'); e.type = 'file'; e.id = id; e.className = 'sr'; e.tabIndex = -1; e.setAttribute('aria-hidden', 'true'); e.accept = 'image/jpeg,image/png,image/webp,image/heic'; document.body.appendChild(e); return e; };
  var ch = mk('r3-file-choose'); ch.multiple = true; var cam = mk('r3-file-camera'); cam.setAttribute('capture', 'environment');
  [ch, cam].forEach(function (e) { e.addEventListener('change', function () { var t = R3S.fileTo; if (!t) return; [].forEach.call(e.files, function (fl) { if (t.replace != null) { var p = P(t.f.screen.code); if (p) { var old = p.photos[t.replace]; var why = photoCheck(p.photos.filter(function (x, i) { return i !== t.replace; }), fl); if (why) { p.pmsg = [fl.name + ': ' + why]; renderAll(); return; } old.st = 'ok'; photosSaved(p); renderAll(); patchPage(p); } } else addPhoto(t, fl); }); e.value = ''; }); });
}
function startPicker(f, ctx, cam, replace) { R3S.fileTo = { f: f, ctx: ctx, replace: replace }; document.getElementById(cam ? 'r3-file-camera' : 'r3-file-choose').click(); }

/* ---------- Quick add ---------- */
R3.openQA = function (f, pre) {
  if (R3S.opt === 2) { o2Start(f, pre); return; }
  var q = { photos: [], name: '', cat: '', code: '', codeEdited: false, silver: '', silverSet: false, price: '', qty: '1', desc: '', care: '', careNote: '', careEdited: false, sizesOpen: false, rows: null, same: '', err: false, scan: '', pmsg: '', busy: false, dirty: false };
  if (pre) { Object.keys(pre).forEach(function (k) { q[k] = pre[k]; }); q.dirty = true; if (q.cat) { q.code = nextCode(q.cat); q.codeEdited = false; } }
  f.qa = q; openSheet(f, 'qa');
};
function qaRows(q) { if (!q.rows) q.rows = RING_SIZES.map(function (n) { return { n: n, on: false, qty: '1', wt: '', price: q.price || '', locked: false, err: '' }; }); return q.rows; }
function qaMiss(q) {
  var m = [];
  if (!q.photos.some(okPh)) m.push('a photo'); if (!q.name.trim()) m.push('a name'); if (!q.cat) m.push('a category'); if (!q.silver) m.push('silver');
  if (!isEd() && !q.sizesOpen && !q.price) m.push('a price');
  if (!isEd() && q.sizesOpen && qaRows(q).filter(function (r) { return r.on && r.price; }).length === 0) m.push('a size with a price');
  if (q.sizesOpen && qaRows(q).filter(function (r) { return r.on; }).length === 0 && isEd()) m.push('a size');
  if (!q.desc.trim()) m.push('a description'); if (!q.care.trim()) m.push('care instructions');
  if (q.code && S.products.some(function (p) { return p.code === q.code; })) m.push('another code');
  return m;
}
function qaWhy(q) {
  var m = qaMiss(q).map(function (x) { return x.replace(/^an? /, ''); }), n = m.length;
  if (!n) return '';
  return n + (n === 1 ? ' thing' : ' things') + ' missing: ' + m.slice(0, 2).join(', ') + (n > 2 ? ', …' : '');
}
function qaRefresh(f) {
  var q = f.qa, pub = f.el.querySelector('#qa-pub'), why = f.el.querySelector('#qa-why'); if (!q) return;
  var ok = !qaMiss(q).length; if (pub) { if (ok) pub.removeAttribute('aria-disabled'); else pub.setAttribute('aria-disabled', 'true'); }
  if (why) why.textContent = ok ? '' : qaWhy(q);
  var sg = f.el.querySelector('[data-silvergrp]'); if (sg) { sg.classList.toggle('must', !q.silver && !R3S.noSilver); var rt = sg.querySelector('[data-reqtag]'); if (rt) rt.textContent = q.silver || R3S.noSilver ? '' : 'Required, choose one'; }
  var cn = f.el.querySelector('[data-codenote]'); if (cn) cn.textContent = q.code && S.products.some(function (p) { return p.code === q.code; }) ? 'Taken. Pick another code.' : '';
}
function qaCat(q, cat, o2) {
  q.cat = cat; var last = lastIn(cat);
  if (!q.codeEdited) q.code = cat ? nextCode(cat) : '';
  /* D3: Quick add never pre-fills Silver (a required choice). Option 2 (archived) keeps its old pre-fill. */
  if (o2 && !q.silverSet && last && last.silver) q.silver = last.silver;
  if (!q.careEdited) { q.care = last ? last.care : ''; q.careNote = last && last.care ? (o2 ? 'From ' + shortName(last) + '. Check it.' : 'Filled in from ' + shortName(last)) : ''; }
}
function qaSheet(f) {
  var q = f.qa, ed = isEd(), mg = isMgr(), comp = f.k === 'computer';
  var cls = comp ? 'sheet dialog right' : 'sheet full';
  if (R3S.noCats) return { title: 'Quick add', cls: cls, body: isOwner() ? '<p class="empty">Add a category first.</p><button class="btn primary" type="button" data-act="go" data-arg="cats|">Open Categories and charges</button>' : '<p class="empty">No categories yet. Ask Asha to add a category.</p>', foot: '' };
  var m = qaMiss(q), ok = !m.length;
  var tiles = q.photos.map(function (ph, i) { return '<span class="ptile mini is-' + ph.st + '"><span class="pimg">' + (i === 0 && ph.st === 'ok' ? '<span class="maintag">MAIN</span>' : '') + '<span class="pn">PHOTO ' + (i + 1) + '</span></span>' + (ph.st === 'uploading' ? '<span class="prog"><i style="width:' + ph.pct + '%"></i></span>' : ph.st === 'waiting' ? '<span class="reason">Waiting for network</span>' : '') + '<button class="btn" type="button" data-act="qa-photo-remove" data-arg="' + i + '" aria-label="Remove photo ' + (i + 1) + '">Remove</button></span>'; }).join('');
  var body = '<form class="form qaform" data-form="qa" novalidate>' +
    '<div class="scanslot" data-future="scan"><label>Scan or type a code<input class="field mono" data-scan="qa" autocomplete="off" value="' + esc(q.scan) + '"></label><button type="button" class="btn" data-act="qascan">' + ic('scan') + 'Scan</button><span class="reason" data-scan-note>' + esc(scanNote(q.scan)) + '</span></div>' +
    '<div class="fgrp"><span class="fl">Photo</span>' + (tiles ? '<div class="tilerow minis">' + tiles + '</div>' : '') + (q.pmsg ? '<p class="err" role="status">' + esc(q.pmsg) + '</p>' : '') + '<div class="tilerow">' + (q.photos.length < 5 ? '<button class="btn" type="button" data-act="takephoto" data-arg="qa">' + (q.photos.length ? 'Take another' : 'Take photo') + '</button><button class="btn" type="button" data-act="choosephoto" data-arg="qa">Choose</button>' : '') + '<span class="reason">' + q.photos.length + ' of 5</span></div><div class="tilerow"><button class="link" type="button" data-act="guide">How to take a good photo</button><button class="link" type="button" data-act="samplephoto" data-arg="qa">Add a sample photo (mock only)</button></div></div>' +
    '<div class="fgrp"><label>Name<input class="field" data-fid="qa-name" data-q="name" maxlength="80" value="' + esc(q.name) + '"' + (q.err ? ' aria-invalid="true" aria-describedby="qa-err"' : '') + '></label>' + (q.err ? '<span class="err" id="qa-err">Add a name.</span>' : '') + '</div>' +
    '<div class="fgrp"><label>Category<select class="field" data-fid="qa-cat" data-q="cat"><option value="">Choose a category</option>' + CATS.map(function (c) { return '<option' + (c === q.cat ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label></div>' +
    '<div class="fgrp"><label><span class="lrow">Code<button class="qbtn" type="button" data-act="info" data-arg="code" aria-label="Why: code">?</button></span><input class="field mono" data-fid="qa-code" data-q="code" maxlength="20" value="' + esc(q.code) + '"></label><span class="err" data-codenote></span></div>' +
    '<div class="fgrp' + (q.silver || R3S.noSilver ? '' : ' must') + '" data-silvergrp><label><span class="lrow">Silver<span class="reqtag" data-reqtag>' + (q.silver ? '' : 'Required, choose one') + '</span><button class="qbtn" type="button" data-act="info" data-arg="silver" aria-label="Why: silver">?</button></span><select class="field" data-fid="qa-silver" data-q="silver"' + (R3S.noSilver ? ' disabled' : '') + '><option value="">' + (R3S.noSilver ? 'No silver types yet' : 'Choose silver') + '</option>' + SILVER.map(function (c) { return '<option' + (c === q.silver ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label>' + (R3S.noSilver ? '<span class="reason">' + (isOwner() ? 'Add one in Categories and charges.' : 'Ask Asha to add a silver type.') + '</span>' : '') + '</div>' +
    (ed ? '' : '<div class="fgrp"><label>' + (mg ? 'Price (sent for approval)' : 'Price') + '<span class="pre"><span>₹</span><input class="field price" inputmode="decimal" data-fid="qa-price" data-q="price" value="' + esc(q.price) + '"></span></label></div>') +
    '<div class="fgrp"><span class="fl">Sizes</span><div class="chips"><button class="chip" type="button" data-act="sizelist" data-arg="qa|one" aria-pressed="' + !q.sizesOpen + '">One size</button>' + (R3S.noLists ? '' : '<button class="chip" type="button" data-act="sizelist" data-arg="qa|ring" aria-pressed="' + q.sizesOpen + '">Ring sizes 7 to 12</button>') + '</div>' + (R3S.noLists ? '<span class="reason">Only one size so far. <button class="link" type="button" data-act="go" data-arg="lists|">Make a size list</button></span>' : '') + '</div>';
  if (q.sizesOpen) {
    var rows = qaRows(q);
    body += (ed ? '' : '<label class="same">Same price for all ticked<span class="pre"><span>₹</span><input class="field price" inputmode="numeric" data-fid="qa-same" data-sz="same" data-ctx="qa" value="' + esc(q.same) + '"></span></label>') + szRows(f, 'qa', rows, { calc: false, price: !ed, now: false, open: q.open, firstOn: -1 });
  } else body += '<div class="fgrp"><span class="fl" id="qa-qty-l">How many</span><div class="stepper"><button type="button" class="btn" data-act="qa-qty" data-arg="-1" aria-label="One less">−</button><input id="qa-qty" aria-labelledby="qa-qty-l" class="field price" inputmode="numeric" data-fid="qa-qty" data-q="qty" value="' + esc(q.qty) + '"><button type="button" class="btn" data-act="qa-qty" data-arg="1" aria-label="One more">+</button></div></div>';
  body += '<div class="fgrp"><label>Description<textarea class="field" rows="2" maxlength="4000" data-fid="qa-desc" data-q="desc">' + esc(q.desc) + '</textarea></label></div>' +
    '<div class="fgrp"><label>Care<textarea class="field" rows="2" data-fid="qa-care" data-q="care">' + esc(q.care) + '</textarea></label>' + (q.careNote ? '<span class="reason" data-carenote>' + esc(q.careNote) + '</span>' : '') + '</div>' +
    '<button class="link" type="button" data-act="qamore">More details</button></form>';
  var foot = ed ? '<div class="btn-row"><button class="btn primary" type="button" data-act="qasave" data-arg="draft">Save draft</button></div><span class="reason" id="qa-why"></span>'
    : '<div class="btn-row"><button class="btn" type="button" data-act="qasave" data-arg="draft">Save as draft</button><button class="btn primary" type="button" id="qa-pub" data-act="qasave" data-arg="publish" aria-describedby="qa-why"' + (ok ? '' : ' aria-disabled="true"') + '>' + (mg ? 'Save and send price' : 'Save and publish') + '</button></div><span class="reason" id="qa-why">' + (ok ? '' : esc(qaWhy(q))) + '</span>';
  return { title: S.practice ? 'Quick add (practice)' : 'Quick add', cls: cls, body: body, foot: foot };
}
function qaSave(f, mode) {
  var q = f.qa; if (!q || q.busy) return;
  if (!q.name.trim()) { q.err = true; renderFrame(f, { fid: 'qa-name' }); return; }
  if (mode === 'publish' && qaMiss(q).length) return;
  q.busy = true;
  var code = q.code || nextCode(q.cat || 'Rings'), cat = q.cat, sizes, price = null;
  if (q.sizesOpen) sizes = qaRows(q).filter(function (r) { return r.on; }).map(function (r) { var n = r.price ? Number(String(r.price).replace(/[^\d]/g, '')) : null; return { n: r.n, on: true, qty: Number(r.qty) || 0, wt: r.wt, price: isEd() || isMgr() ? null : n, pend: isMgr() ? n : null, locked: (Number(r.qty) || 0) > 0 }; });
  else { var n1 = q.price ? Number(String(q.price).replace(/[^\d]/g, '')) : null; sizes = [{ n: 'One size', on: true, qty: Number(q.qty) || 0, wt: '', price: isEd() || isMgr() ? null : n1, pend: isMgr() ? n1 : null, locked: (Number(q.qty) || 0) > 0 }]; }
  var p = { code: code, name: q.name.trim(), cat: cat, silver: q.silver, desc: q.desc, care: q.care, photos: q.photos.filter(okPh), sizes: sizes, status: 'draft', added: true, price: null, stock: 0, photo: false };
  ensure(p); syncAgg(p);
  var willPub = mode === 'publish' && isOwner();
  if (isMgr() && sizes.some(function (r) { return r.pend != null; })) { p.status = 'waiting'; sizes.forEach(function (r) { if (r.pend != null) newApproval(p, r.pend, r); }); }
  else if (!isEd() && p.price == null && !willPub) p.status = 'needs';
  if (willPub) { p.status = 'live'; p.liveSince = S.now; }
  S.products.unshift(p); S.recent.unshift(code);
  plog5(p, willPub ? 'published' : 'added'); if (isMgr() && p.status === 'waiting') plog5(p, 'asked to change the price of', 'prices');
  if (willPub) S.counts.live++; else S.counts.drafts++;
  f.sheet = null; f.qa = null; f.stack.push(f.screen); f.screen = { n: 'product', code: code }; f.seenP = f.seenP || {}; f.seenP[code] = 1;
  renderAll(); focusMain(f);
  var nm = shortName(p);
  if (willPub) toast(f, pfx() + 'Published ' + nm + '. ', function () { p.status = 'draft'; S.counts.live--; S.counts.drafts++; syncAgg(p); plog5(p, 'unpublished'); renderAll(); });
  else if (isMgr() && mode === 'publish') toast(f, pfx() + 'Saved ' + nm + '. The price is sent for approval.');
  else toast(f, pfx() + 'Saved ' + nm + ' as a draft.');
}
R3.beforeClose = function (f) {
  var s = f.sheet; if (!s) return false;
  if ((s.t === 'guide' || s.t === 'info') && f.under) { f.sheet = f.under; f.under = null; renderFrame(f, null); return true; }
  if (s.t === 'qa' && f.qa && (f.qa.dirty || f.qa.photos.length || f.qa.name) && !R3S.noCats) { f.sheet = { t: 'qaguard' }; renderFrame(f, null); var b = f.el.querySelector('.sheet .btn'); if (b) b.focus(); return true; }
  if (s.t === 'qaguard') { f.sheet = { t: 'qa' }; renderFrame(f, null); return true; }
  return false;
};

/* ---------- sheets ---------- */
function infoBody(t) {
  var T = {
    silver: ['Silver', 'Pick the silver type, for example 92.5% plain. It sets the purity and the finish. Shoppers see it on the product page, so it must be right.'],
    price: ['Price', '"I type the price" uses the number you enter. "Work it out from the weight" suggests a price from the weight and today\'s rate. You still check it and save it.'],
    pieces: ['Are the pieces different?', 'If every piece is the same, you keep one count per size. If each piece is different, each gets its own code and weight. This is locked once there is stock or a price, because changing it later would mix up counts.'],
    code: ['Code', 'The code is filled in for you from the category, like ANK-0144. You can change it. Two products cannot share a code.']
  }[t] || ['', ''];
  return T;
}
R3.sheet = function (f) {
  var s = f.sheet; if (!s) return null; var p = f.screen.n === 'product' ? P(f.screen.code) : null, comp = f.k === 'computer';
  if (s.t === 'qa') return qaSheet(f);
  if (s.t === 'qaguard') return { title: 'Keep this as a draft?', body: '<p>You started a product. Nothing is lost unless you choose Discard.</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="qaguard-keep">Keep draft</button><button class="btn danger" type="button" data-act="qaguard-discard">Discard</button><button class="btn" type="button" data-act="closesheet">Keep editing</button></div>' };
  if (s.t === 'guide') {
    return { title: 'How to take a good photo', body: '<div class="gpanels"><div class="gp"><div class="gdraw g1" aria-hidden="true"><i></i></div><strong>Plain background</strong><span>White paper or cloth</span></div><div class="gp"><div class="gdraw g2" aria-hidden="true"><b></b><i></i></div><strong>Daylight</strong><span>By a window, no flash</span></div><div class="gp"><div class="gdraw g3" aria-hidden="true"><i></i><u></u></div><strong>Something for size</strong><span>A coin beside it shows how big it is</span></div></div><label class="chk"><input type="checkbox" data-fid="guide-never" data-guide-never' + (R3S.guideSeen ? ' checked' : '') + '>Do not show again</label>',
      foot: s.from ? '<div class="btn-row"><button class="btn primary" type="button" data-act="guide-go">Open the camera</button><button class="btn" type="button" data-act="closesheet">Close</button></div>' : '<button class="btn primary full" type="button" data-act="closesheet">Close</button>' };
  }
  if (s.t === 'info') { var I2 = infoBody(s.k); return { title: I2[0], body: '<p>' + I2[1] + '</p>', foot: '<button class="btn primary full" type="button" data-act="closesheet">Got it</button>' }; }
  if (s.t === 'modeswitch') return { title: s.to === 'each' ? 'Each one is different?' : 'All the same?', body: '<p>This locks once there is stock or a price. ' + (s.to === 'each' ? 'Every piece will get its own code and weight.' : 'You keep one count and one price per size.') + '</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="modeswitch-go">Switch</button><button class="btn" type="button" data-act="closesheet">Cancel</button></div>' };
  if (s.t === 'unsaved') { var n = p ? dirtyCount(p) : 0; return { title: n + (n === 1 ? ' price or table not saved' : ' prices or tables not saved').replace('prices or tables', 'items'), body: '<p>These never save by themselves, because they change what customers pay or can buy.</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="unsaved-save">Save them</button><button class="btn danger" type="button" data-act="unsaved-leave">Leave without saving</button><button class="btn" type="button" data-act="closesheet">Stay</button></div>' }; }
  if (s.t === 'copy') {
    var busy = s.busy, off = R3S.catOff;
    return { title: 'Copy ' + shortName(p) + '?', body: off ? '<p class="err">Copy is not possible while the category ' + esc(p.cat) + ' is switched off. Switch it on in Categories and charges.</p>' : '<p><strong>Copied:</strong> details, silver, sizes and weights, charge changes.</p><p style="padding-top:8px"><strong>Not copied:</strong> photos, prices, how many, pieces.</p><p class="sub" style="padding-top:8px">The copy is a draft with a new code.</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="copy-go"' + (busy || off ? ' aria-disabled="true"' : '') + '>' + (busy ? 'Copying…' : 'Make a copy') + '</button><button class="btn" type="button" data-act="closesheet">Cancel</button></div>' };
  }
  if (s.t === 'pmore') {
    var items = []; var ed = isEd();
    if (R3S.opt === 2) items.push(['preview', 'Preview', p.code]);
    items.push(['copy', 'Copy product']);
    if (!ed && p.status === 'live') items.push(['unpublish', 'Unpublish']);
    if (!ed && p.status !== 'archived') items.push(['archive', 'Archive']);
    if (!ed && p.status === 'archived') items.push(['restore', 'Bring back as a draft']);
    return { title: 'This product', body: items.map(function (x) { return '<button class="menu-item" type="button" data-act="' + x[0] + '"' + (x[2] ? ' data-arg="' + x[2] + '"' : '') + '>' + x[1] + '</button>'; }).join('') + '<button class="menu-item" type="button" data-future="scan" data-act="toast" data-arg="Count stock by scanning: later">Count stock by scanning</button>' };
  }
  if (s.t === 'photo') {
    var ph = p.photos[s.i]; if (!ph) return { title: 'Photo', body: '' };
    return { title: 'Photo ' + (s.i + 1), body: '<div class="form"><label>Description for screen readers<input class="field" data-fid="photo-alt" data-photoalt="' + s.i + '" maxlength="120" value="' + esc(ph.alt) + '"></label><button class="btn" type="button" data-act="photo-replace" data-arg="' + s.i + '">Replace</button><button class="btn danger" type="button" data-act="photo-remove" data-arg="' + s.i + '">Remove</button></div>', foot: '<button class="btn primary full" type="button" data-act="closesheet">Done</button>' };
  }
  if (s.t === 'conflict') {
    if (s.kind === 'archived') return { title: 'Asha archived this at 10:41', body: '<p>Asha archived this product at 10:41. Your 2 changes are kept on this page.</p><p class="sub" style="padding-top:8px">There is nothing to merge.</p>', foot: '<div class="btn-row"><button class="btn" type="button" data-act="conf-copy">Copy my changes</button><button class="btn primary" type="button" data-act="closesheet">Close</button></div>' };
    var lab = s.kind === 'price' ? 'Price' : LAB[s.key] || 'Field', dm = diffWords(s.mine, s.theirs);
    var keep = 'Keep mine';
    return { title: s.who + ' changed this 2 min ago', body: '<p class="fl">' + lab + '</p><div class="cmp"><div class="cb"><span class="cl">Yours</span><p>' + dm.a + '</p></div><div class="cb"><span class="cl">Theirs (' + s.who + ', ' + s.at + ')</span><p>' + dm.b + '</p></div></div>' + (s.kind === 'price' ? '<p class="sub" style="padding-top:8px">Prices never merge quietly. Keep mine ' + (isMgr() ? 'sends your price for approval' : 'saves your price as usual') + '.</p>' : '<p class="sub" style="padding-top:8px">Underlined words differ.</p>'), foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="conf-mine">' + keep + '</button><button class="btn" type="button" data-act="conf-theirs">Use theirs</button><button class="btn" type="button" data-act="conf-copy">Copy mine</button></div>' };
  }
  if (s.t === 'signedout') { var n2 = s.n || Math.max(R3S.queue.length, 1); return { title: 'Sign in to save your work', body: '<p>Your sign-in ended. Your ' + n2 + (n2 === 1 ? ' change is' : ' changes are') + ' kept.</p><p class="sub" style="padding-top:8px">Only ' + (isMgr() ? 'Ravi' : isEd() ? 'Meena' : 'Asha') + ' can get ' + (n2 === 1 ? 'it' : 'them') + ' back. Signing out removes ' + (n2 === 1 ? 'it' : 'them') + '.</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="signin-open">Sign in again</button><button class="btn" type="button" data-act="closesheet">Stay on this page</button></div>' }; }
  if (s.t === 'signin') return { title: 'Sign in again', body: '<div class="form"><label>Email<input class="field" value="asha@example.com" readonly></label><label>Password<input class="field" type="password" data-fid="signin-pw" value="password"></label></div><p class="sub" style="padding-top:8px">This page stays where it is.</p>', foot: '<button class="btn primary full" type="button" data-act="signin-go">Sign in</button>' };
  return null;
};
/* B4: the sample "Theirs" is a one-word edit of "Yours" (soft or clean), so the underline shows the idea */
function oneWord(t) {
  if (/\bsoft\b/.test(t)) return t.replace(/\bsoft\b/, 'clean');
  if (/\bclean\b/.test(t)) return t.replace(/\bclean\b/, 'soft');
  var w = t.split(/\s+/); if (w.length < 2) return t + ' only';
  w[w.length - 1] = /^tomorrow\W*$/.test(w[w.length - 1]) ? 'today' : 'tomorrow'; return w.join(' ');
}
function diffWords(a, b) {
  var wa = String(a).split(/\s+/), wb = String(b).split(/\s+/), sa = {}, sb = {};
  wa.forEach(function (w) { sa[w] = 1; }); wb.forEach(function (w) { sb[w] = 1; });
  return { a: wa.map(function (w) { return sb[w] ? esc(w) : '<u>' + esc(w) + '</u>'; }).join(' '), b: wb.map(function (w) { return sa[w] ? esc(w) : '<u>' + esc(w) + '</u>'; }).join(' ') };
}

/* ---------- guard for unsaved prices and tables ---------- */
function guarded(f, act, arg) {
  if (R3S.bypass || f.screen.n !== 'product') return false;
  if (['back', 'nav', 'go', 'menu', 'found', 'product', 'opensearch', 'o2step'].indexOf(act) < 0) return false;
  var p = P(f.screen.code); if (!p || !dirtyCount(p)) return false;
  R3S.stash = { f: f, act: act, arg: arg }; f.sheet = { t: R3S.opt === 2 && f.screen.step ? 'o2guard' : 'unsaved' }; f.opener = currentKey(f); renderFrame(f, null);
  var b = f.el.querySelector('.sheet .btn'); if (b) b.focus(); return true;
}
function replay(st) {
  R3S.bypass = true; var b = document.createElement('button'); b.dataset.act = st.act; if (st.arg != null) b.dataset.arg = st.arg; st.f.el.appendChild(b); b.click(); b.remove(); R3S.bypass = false;
}
window.addEventListener('beforeunload', function (e) { var dirty = S.products.some(function (p) { return p.r3 && dirtyCount(p) > 0; }) || R3S.queue.length; if (dirty) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- actions ---------- */
function doPublish(f, p) {
  var m = miss(p); if (m.length || p.status === 'live') return;
  p.status = 'live'; p.liveSince = S.now; S.counts.live++; S.counts.drafts--; plog5(p, 'published'); renderAll();
  toast(f, pfx() + 'Published ' + shortName(p) + '. ', function () { p.status = 'draft'; S.counts.live--; S.counts.drafts++; plog5(p, 'unpublished'); renderAll(); });
}
function newDraft() {
  var p = { code: nextCode('Rings'), name: 'Hallmarked kada, 80% silver', cat: 'Bangles and Bracelets', silver: '80% plain', desc: 'A plain kada.', care: CARE0, status: 'draft', price: null, stock: 0, photo: false, added: true, photos: [], sizes: [{ n: 'One size', on: true, qty: 0, wt: '', price: null, pend: null, locked: false }] };
  p.code = nextCode('Bangles and Bracelets'); ensure(p); S.products.unshift(p); S.counts.drafts++; return p;
}
R3.act = function (f, act, arg, b, ev) {
  if (guarded(f, act, arg)) return true;
  var p = f.screen.n === 'product' ? P(f.screen.code) : null, a;
  switch (act) {
    case 'add': if (R3S.opt === 2) { R3.openQA(f); return true; } return false;
    case 'copylast': { var lp = P(S.recent[0]) || S.products[0]; ensure(lp); R3.openQA(f, { name: 'Copy of ' + shortName(lp), cat: lp.cat, silver: lp.silver, silverSet: true, desc: lp.desc, care: lp.care, careEdited: true, price: lp.price ? String(lp.price) : '', qty: String(lp.stock || 1) }); return true; }
    case 'qa-qty': { var q = f.qa; q.qty = String(Math.max(0, (Number(q.qty) || 0) + Number(arg))); q.dirty = true; renderFrame(f, { act: 'qa-qty', arg: arg }); return true; }
    case 'qasave': qaSave(f, arg); return true;
    case 'qamore': { var q2 = f.qa; if (!q2.name.trim()) { q2.err = true; renderFrame(f, { fid: 'qa-name' }); return true; } qaSave(f, 'draft'); return true; }
    case 'qaguard-keep': { var q3 = f.qa; if (!q3.name.trim()) q3.name = 'Untitled product'; qaSave(f, 'draft'); return true; }
    case 'qaguard-discard': f.qa = null; f.sheet = null; renderFrame(f, null); if (f.opener) restore(f, f.opener); return true;
    case 'qa-photo-remove': f.qa.photos.splice(+arg, 1); f.qa.dirty = true; renderFrame(f, { act: 'takephoto', arg: 'qa' }); return true;
    case 'sizelist': {
      var pr = arg.split('|'), ring = pr[1] === 'ring';
      if (pr[0] === 'qa') { f.qa.sizesOpen = ring; f.qa.dirty = true; if (ring) qaRows(f.qa); renderFrame(f, { act: 'sizelist', arg: arg }); }
      else if (p) { p.sizes = ring ? RING_SIZES.map(function (n) { return { n: n, on: false, qty: 0, wt: '', price: null, pend: null, locked: false }; }) : [{ n: 'One size', on: true, qty: 0, wt: '', price: null, pend: null, locked: false }]; p.tbl = null; setFs(p, 'sizes', 'saved'); renderAll(); }
      return true;
    }
    case 'sz-tick': { var c = arg.split('|'), i = +c[1], rows = c[0] === 'qa' ? qaRows(f.qa) : getTbl(p); rows[i].on = !rows[i].on; if (rows[i].on && c[0] === 'qa' && !rows[i].price) rows[i].price = f.qa.same || f.qa.price || ''; if (rows[i].on && c[0] === 'pg' && !rows[i].price && p.same) rows[i].price = p.same; if (c[0] === 'qa') f.qa.dirty = true; renderFrame(f, { act: 'sz-tick', arg: arg }); if (p) patchPage(p); return true; }
    case 'sz-open': { var o = arg.split('|'), j = +o[1]; if (o[0] === 'qa') f.qa.open = f.qa.open === j ? -1 : j; else p.openRow = p.openRow === j ? -1 : j; renderFrame(f, { act: 'sz-open', arg: arg }); return true; }
    case 'sz-save': szSave(f, p); return true;
    case 'saveprice': savePrice(f, p); return true;
    case 'clearprice': { if (p.status === 'live') { toast(f, 'A live product needs a price.'); return true; } var snap = JSON.stringify(p.sizes), pp = p; p.sizes.forEach(function (r) { r.price = null; r.locked = r.locked; }); p.status = 'needs'; syncAgg(p); plog5(p, 'cleared the price of', 'prices'); renderAll(); toast(f, pfx() + 'Price cleared. ', function () { pp.sizes = JSON.parse(snap); pp.status = 'draft'; syncAgg(pp); plog5(pp, 'put back the price of', 'prices'); renderAll(); }); return true; }
    case 'priceretry': R3S.priceErr = false; renderAll(); return true;
    case 'usesug': { p.pd = p.pd || {}; p.sizes.forEach(function (r, i) { if (r.on) p.pd[String(i)] = '1240'; }); renderAll(); patchPage(p); return true; }
    case 'calc': { p.calc = arg === '1'; setFs(p, 'd_calc', 'saved'); renderAll(); return true; }
    case 'goto': { var el = f.el.querySelector('[data-sect="' + arg + '"]'); if (el) { el.scrollIntoView({ block: 'start' }); var hh = el.querySelector('h2'); if (hh) hh.focus({ preventScroll: true }); } return true; }
    case 'jump': jumpTo(f, arg); return true;
    case 'publish': doPublish(f, P(arg)); return true;
    case 'unpublish': { f.sheet = null; var up = p; up.status = 'draft'; S.counts.live--; plog5(up, 'unpublished'); renderAll(); toast(f, pfx() + 'Unpublished ' + shortName(up) + '. It is a draft now.', function () { up.status = 'live'; S.counts.live++; plog5(up, 'published'); renderAll(); }); return true; }
    case 'pmore': openSheet(f, 'pmore'); return true;
    case 'copy': f.sheet = { t: 'copy', token: 'tok' + (++uid) }; renderFrame(f, null); return true;
    case 'copy-go': {
      var s = f.sheet; if (!s || s.busy || R3S.catOff) return true; s.busy = true; renderFrame(f, { act: 'copy-go' });
      run5(function () {
        R3S.copies = R3S.copies || {}; var np = R3S.copies[s.token];
        if (!np) {
          np = { code: nextCode(p.cat), name: p.name, cat: p.cat, silver: p.silver, desc: p.desc, care: p.care, status: 'draft', price: null, stock: 0, photo: false, added: true, photos: [], det: JSON.parse(JSON.stringify(p.det)), sizes: p.sizes.map(function (r) { return { n: r.n, on: r.on, qty: 0, wt: r.wt, price: null, pend: null, locked: false }; }) };
          ensure(np); S.products.unshift(np); S.counts.drafts++; R3S.copies[s.token] = np; plog5(np, 'added');
        }
        f.sheet = null; f.stack.push(f.screen); f.screen = { n: 'product', code: np.code }; f.seenP = f.seenP || {}; f.seenP[np.code] = 1; renderAll(); focusMain(f); toast(f, pfx() + 'Copied as ' + np.code);
      }, 700);
      return true;
    }
    case 'archive': {
      f.sheet = null; var ap = p, prevSt = ap.status, pend2 = pendingFor(ap), setAside = pend2.length + ap.sizes.filter(function (r) { return r.pend != null && !pend2.length; }).length, saved = JSON.stringify(pend2.map(function (x) { return x.id; }));
      pend2.forEach(function (x) { x.st = 'sent'; }); ap.sizes.concat(ap.pieces).forEach(function (r) { r.pend = null; }); ap.archivedAt = S.now; ap.archivedFrom = prevSt; ap.status = 'archived'; S.counts.archived++; if (prevSt === 'live') S.counts.live--; else S.counts.drafts--; plog5(ap, 'archived');
      f.stack = []; f.screen = { n: 'products' }; renderAll();
      toast(f, pfx() + 'Archived ' + shortName(ap) + '. ' + (setAside ? setAside + (setAside === 1 ? ' waiting price' : ' waiting prices') + ' set aside. ' : ''), function () { ap.status = ap.archivedFrom === 'live' && !miss(ap).length ? 'live' : 'draft'; S.counts.archived--; if (ap.status === 'live') S.counts.live++; else S.counts.drafts++; plog5(ap, 'brought back'); renderAll(); });
      return true;
    }
    case 'restore': { f.sheet = null; p.status = 'draft'; S.counts.archived--; S.counts.drafts++; plog5(p, 'brought back'); renderAll(); toast(f, pfx() + 'Brought back as a draft.'); return true; }
    case 'info': { f.opener = currentKey(f); if (f.sheet && f.sheet.t === 'qa') f.under = f.sheet; f.sheet = { t: 'info', k: arg }; renderFrame(f, null); var xb = f.el.querySelector('.sheet .icon-btn'); if (xb) xb.focus(); return true; }
    case 'modeswitch': { if ((p.mode === 'each') === (arg === 'each')) return true; f.opener = currentKey(f); f.sheet = { t: 'modeswitch', to: arg }; renderFrame(f, null); return true; }
    case 'modeswitch-go': { p.mode = f.sheet.to; f.sheet = null; setFs(p, 'sizes', 'saved'); syncAgg(p); renderAll(); return true; }
    case 'addpieces': {
      var pf = p.pf, lst = pieceParse(pf); if (!lst.n || lst.err) return true;
      var start = p.pieces.length, items = lst.w.length ? lst.w : new Array(lst.n).fill('');
      items.forEach(function (w, k) { p.pieces.push({ code: p.code + '-' + String(start + k + 1).padStart(2, '0'), wt: w, price: null, st: 'ok', size: pf.size }); });
      p.pf = { size: pf.size, wts: '', cnt: '' }; p.ver++; plog5(p, 'changed the sizes and stock of'); setFs(p, 'sizes', 'saved'); syncAgg(p); renderAll(); toast(f, pfx() + 'Added ' + lst.n + (lst.n === 1 ? ' piece.' : ' pieces.')); return true;
    }
    case 'sold': { var pc = p.pieces[+arg]; pc.st = 'sold'; plog5(p, 'changed the sizes and stock of'); syncAgg(p); renderAll(); toast(f, pfx() + pc.code + ' marked sold. ', function () { pc.st = 'ok'; plog5(p, 'changed the sizes and stock of'); syncAgg(p); renderAll(); }); return true; }
    case 'retry': { var key = arg; f.toasts = []; renderFrame(f); if (R3S.net === 'offline') return true; commit(f, p, key, getv(p, key)); return true; }
    case 'noteshow': { var th = p.theirs; p[th.key] = th.val; p.theirsShown = true; p.theirsDone = true; p.theirs = null; renderAll(); return true; }
    case 'notedismiss': R3S.restored = 0; renderAll(); return true;
    case 'takephoto': {
      if (!R3S.guideSeen && !R3S.guideShownOnce) { R3S.guideShownOnce = true; f.opener = currentKey(f); if (f.sheet && f.sheet.t === 'qa') f.under = f.sheet; f.sheet = { t: 'guide', from: arg }; f.guideCtx = arg; renderFrame(f, null); var gb = f.el.querySelector('.sheet .btn'); if (gb) gb.focus(); return true; }
      startPicker(f, arg, true); return true;
    }
    case 'guide': f.opener = currentKey(f); if (f.sheet && f.sheet.t === 'qa') f.under = f.sheet; f.sheet = { t: 'guide' }; renderFrame(f, null); { var g2 = f.el.querySelector('.sheet .icon-btn'); if (g2) g2.focus(); } return true;
    case 'guide-go': { var ctx = f.sheet.from; f.sheet = f.under || null; f.under = null; renderFrame(f, null); startPicker(f, ctx, true); return true; }
    case 'choosephoto': startPicker(f, arg, false); return true;
    case 'samplephoto': { var big = { name: 'sample.jpg', type: 'image/jpeg', size: 200000 }; addPhoto({ f: f, ctx: arg }, big); return true; }
    case 'photo-left': case 'photo-right': { var i2 = +arg, j2 = act === 'photo-left' ? i2 - 1 : i2 + 1; if (j2 < 0 || j2 >= p.photos.length) return true; var tmp = p.photos[i2]; p.photos[i2] = p.photos[j2]; p.photos[j2] = tmp; photosSaved(p); renderFrame(f, { act: act, arg: String(j2) }); { var nb = f.el.querySelector('[data-act="' + act + '"][data-arg="' + j2 + '"]'); if (nb && nb.getAttribute('aria-disabled') !== 'true') nb.focus(); } patchPage(p); return true; }
    case 'photo-more': f.opener = currentKey(f); f.sheet = { t: 'photo', i: +arg }; renderFrame(f, null); { var pb = f.el.querySelector('.sheet input'); if (pb) pb.focus(); } return true;
    case 'photo-remove': { var rem = p.photos.splice(+arg, 1)[0]; f.sheet = null; photosSaved(p); renderAll(); patchPage(p); toast(f, pfx() + 'Photo removed. ', function () { p.photos.splice(+arg, 0, rem); photosSaved(p); renderAll(); }); return true; }
    case 'photo-replace': { var ri = +arg; f.sheet = null; renderFrame(f, null); startPicker(f, 'pg', false, ri); return true; }
    case 'photo-retry': { var ph = p.photos[+arg]; if (R3S.net === 'offline') return true; ph.st = 'uploading'; ph.pct = 5; renderAll(); stepUpload(f, p, ph); return true; }
    case 'conf-mine': {
      var cs = f.sheet; if (cs.kind === 'price') { f.sheet = null; renderAll(); toast(f, pfx() + (isMgr() ? 'Sent for approval.' : 'Saved the price.')); return true; }
      p[cs.key] = cs.mine; p.theirs = null; p.theirsDone = true; f.sheet = null; p.ver++; plog5(p, 'edited'); renderAll(); setFs(p, cs.key, 'saved'); setTimeout(function () { var s2 = fsGet(p, cs.key); if (s2 && s2.s === 'saved') setFs(p, cs.key, 'savedq'); }, 2000); return true;
    }
    case 'conf-theirs': { var cs2 = f.sheet; if (cs2.kind === 'text') { setv(p, cs2.key, cs2.theirs); p.theirs = null; p.theirsDone = true; setFs(p, cs2.key, 'saved'); } f.sheet = null; renderAll(); patchPage(p); return true; }
    case 'conf-copy': { try { navigator.clipboard.writeText(f.sheet.mine || 'My changes'); } catch (x) { } toast(f, 'Copied your text. Nothing is lost.'); return true; }
    case 'signin-open': f.sheet = { t: 'signin' }; renderFrame(f, null); return true;
    case 'signin-go': { var n3 = Math.max(R3S.queue.length + o2Count(), 1); R3S.signedOut = false; R3S.signShown = false; R3S.restored = n3; R3S.restoredCode = f.screen.code; f.sheet = null; renderAll(); flush(); return true; }
    case 'unsaved-save': { var st = R3S.stash; f.sheet = null; if (p) { if (p.pd && Object.keys(p.pd).length && Object.keys(p.pd).some(function (k) { return pdChanged(p, k); })) savePrice(f, p); if (tblChanged(p)) szSave(f, p); } renderFrame(f, null); if (st) replay(st); return true; }
    case 'unsaved-leave': { var st2 = R3S.stash; if (p) { p.pd = null; p.tbl = null; p.perr = {}; } f.sheet = null; renderFrame(f, null); if (st2) replay(st2); return true; }
  }
  return false;
};
function jumpTo(f, key) {
  var p = P(f.screen.code), el = f.el.querySelector('[data-jump="' + key + '"]') || f.el.querySelector('[data-sec="' + key + '"]');
  if (!el) return;
  var det = el.closest('details'); if (det && !det.open) { det.open = true; if (p) p.moreOpen = true; }
  el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true });
  var sc = el.closest('.sect'); if (sc) { sc.classList.add('flash'); setTimeout(function () { sc.classList.remove('flash'); }, 600); }
}

/* ---------- events (own listeners; the old Quick add ones in app.js no longer match anything) ---------- */
document.addEventListener('input', function (e) {
  var t = e.target, fe = t.closest && t.closest('.frame'); if (!fe || !t.dataset) return; var f = F[fe.dataset.frame];
  if (t.dataset.q) {
    var q = f.qa, k = t.dataset.q; q.dirty = true;
    if (k === 'price') { var v = t.value.replace(/[^\d.]/g, ''); if (v !== t.value) t.value = v; q.price = v; if (q.rows) q.rows.forEach(function (r) { if (r.on && !r.price) r.price = v; }); }
    else if (k === 'qty') { q.qty = t.value.replace(/[^\d]/g, ''); if (q.qty !== t.value) t.value = q.qty; }
    else if (k === 'code') { q.code = t.value.toUpperCase(); q.codeEdited = true; if (t.value !== q.code) t.value = q.code; }
    else if (k === 'care') { q.care = t.value; q.careEdited = true; var cn = f.el.querySelector('[data-carenote]'); if (cn) cn.textContent = ''; q.careNote = ''; }
    else if (k === 'desc') q.desc = t.value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    else if (k === 'name') { q.name = t.value; if (t.value) q.err = false; }
    if (t.tagName !== 'SELECT') qaRefresh(f);
  } else if (t.dataset.fk && t.type !== 'checkbox' && t.tagName !== 'SELECT') fieldInput(f, t, false);
  else if (t.dataset.sz) szInput(f, t);
  else if (t.dataset.pf) priceInput(f, t);
  else if (t.dataset.pcf) pcInput(f, t);
  else if (t.dataset.photoalt != null) { var p = P(f.screen.code); p.photos[+t.dataset.photoalt].alt = t.value; }
  else if (t.dataset.guideNever != null) { R3S.guideSeen = t.checked; }
});
document.addEventListener('change', function (e) {
  var t = e.target, fe = t.closest && t.closest('.frame'); if (!fe || !t.dataset) return; var f = F[fe.dataset.frame];
  if (t.dataset.q === 'cat') { qaCat(f.qa, t.value); f.qa.dirty = true; renderFrame(f, { fid: 'qa-cat' }); }
  else if (t.dataset.q === 'silver') { f.qa.silver = t.value; f.qa.silverSet = true; f.qa.dirty = true; qaRefresh(f); }
  else if (t.dataset.fk) { var pp = P(f.screen.code), st = pp && fsGet(pp, t.dataset.fk); if (t.type === 'checkbox' || t.tagName === 'SELECT' || (st && st.s === 'editing')) fieldInput(f, t, true); }
  else if (t.dataset.pcf === 'size') pcInput(f, t);
  else if (t.dataset.photoalt != null) { var p = P(f.screen.code); setFs(p, 'photos', 'saved'); }
  else if (t.dataset.guideNever != null) R3S.guideSeen = t.checked;
});
document.addEventListener('toggle', function (e) { var d = e.target; if (d.matches && d.matches('details.mored')) { var fe = d.closest('.frame'); if (!fe) return; var f = F[fe.dataset.frame], p = P(f.screen.code); if (p) p.moreOpen = d.open; } }, true);
document.addEventListener('dragstart', function (e) { var t = e.target.closest && e.target.closest('[data-pi]'); if (!t) return; R3S.drag = +t.dataset.pi; try { e.dataTransfer.setData('text/plain', String(R3S.drag)); e.dataTransfer.effectAllowed = 'move'; } catch (x) { } });
document.addEventListener('dragover', function (e) { if (R3S.drag != null && e.target.closest && e.target.closest('[data-pi]')) e.preventDefault(); });
document.addEventListener('drop', function (e) {
  var t = e.target.closest && e.target.closest('[data-pi]'), fe = t && t.closest('.frame'); if (!t || R3S.drag == null) return; e.preventDefault();
  var f = F[fe.dataset.frame], p = P(f.screen.code), from = R3S.drag, to = +t.dataset.pi; R3S.drag = null; if (from === to) return;
  p.photos.splice(to, 0, p.photos.splice(from, 1)[0]); photosSaved(p); renderAll(); patchPage(p);
});

/* ---------- control strip: Add flow, Network, States ---------- */
function frontProduct() {
  var vf = visibleFrames(), pf = vf.filter(function (k) { return F[k].screen.n === 'product' && P(F[k].screen.code); });
  if (pf.length) return P(F[pf[0]].screen.code);
  vf.forEach(function (k) { F[k].stack.push(F[k].screen); F[k].screen = { n: 'product', code: 'RNG-0012' }; F[k].sheet = null; });
  renderAll(); return P('RNG-0012');
}
var STATE_FN = {
  fail: function () { R3S.failNext = true; note('The next autosave will fail. Edit a field to see it.'); },
  signout: function () { R3S.signedOut = true; R3S.signShown = false; note('Sign-in ended. Change a field to see the sheet.'); },
  ravi: function () { var p = frontProduct(); p.theirs = { key: 'care', val: THEIR_CARE, who: 'Ravi', at: '10:40' }; p.theirsDone = false; p.theirsShown = false; renderAll(); note('Ravi changed Care. Edit Care to see the conflict sheet.'); },
  'conf-text': function () { var p = frontProduct(); openOn(function (f) { f.sheet = { t: 'conflict', kind: 'text', key: 'care', mine: p.care, theirs: oneWord(p.care), who: 'Ravi', at: '10:40' }; }); },
  'conf-price': function () { frontProduct(); openOn(function (f) { f.sheet = { t: 'conflict', kind: 'price', key: 'price', mine: '₹450', theirs: '₹480', who: 'Ravi', at: '10:40' }; }); },
  'conf-arch': function () { frontProduct(); openOn(function (f) { f.sheet = { t: 'conflict', kind: 'archived', key: 'care', mine: 'My changes' }; }); },
  photos: function () { var p = frontProduct(); p.photos = [{ id: 'a', st: 'ok', pct: 100, alt: 'Toe ring pair, photo 1' }, { id: 'b', st: 'uploading', pct: 40, alt: 'x', keep: true }, { id: 'c', st: 'uploading', pct: 70, alt: 'x', keep: true }, { id: 'd', st: 'refused', msg: 'Too big: 14 MB. The limit is 10 MB', alt: 'x' }, { id: 'e', st: 'waiting', alt: 'x' }]; p.photo = true; renderAll(); },
  pieces: function () { var p = frontProduct(); p.mode = 'each'; p.sizes = [{ n: 'One size', on: true, qty: 0, wt: '', price: null, pend: null, locked: false }]; p.pieces = [{ code: p.code + '-01', wt: '4.2', price: 450, st: 'ok' }, { code: p.code + '-02', wt: '4.5', price: null, st: 'ok' }, { code: p.code + '-03', wt: '3.9', price: 450, st: 'sold' }]; p.pf = { size: 'One size', wts: '4.2, 4.5, 3.9', cnt: '' }; p.tbl = null; syncAgg(p); renderAll(); },
  newdraft: function () { var p = newDraft(); vfDo(function (f) { f.stack.push(f.screen); f.screen = { n: 'product', code: p.code }; f.seenP = f.seenP || {}; f.seenP[p.code] = 1; f.sheet = null; }); renderAll(); },
  priceerr: function () { frontProduct(); R3S.priceErr = !R3S.priceErr; renderAll(); },
  notfound: function () { vfDo(function (f) { f.stack.push(f.screen); f.screen = { n: 'product', code: 'ZZZ-0000' }; f.sheet = null; }); renderAll(); },
  nocats: function () { R3S.noCats = !R3S.noCats; renderAll(); },
  nosilver: function () { R3S.noSilver = !R3S.noSilver; renderAll(); },
  nolists: function () { R3S.noLists = !R3S.noLists; renderAll(); },
  catoff: function () { R3S.catOff = !R3S.catOff; renderAll(); },
  noph: function () { var p = frontProduct(); p.photos = []; p.photo = false; renderAll(); },
  clear: function () { R3.reset(); renderAll(); }
};
function vfDo(fn) { visibleFrames().forEach(function (k) { fn(F[k]); }); }
function openOn(fn) { vfDo(function (f) { f.opener = null; fn(f); renderFrame(f, null); }); }
function note(t) { var n = document.getElementById('state-note'); if (n) n.textContent = t; }
R3.reset = function () {
  Object.assign(R3S, { o2q: [], cmpDone: {}, net: 'online', showLoading: false, failNext: false, signedOut: false, signShown: false, queue: [], held: null, restored: 0, noCats: false, noSilver: false, noLists: false, catOff: false, priceErr: false, copies: {} }); TYPING = {};
  S.products.forEach(function (p) { p.theirs = null; });
  ['phone', 'computer'].forEach(function (k) { F[k].seenP = {}; F[k].qa = null; });
  var e = document.getElementById('n-online'); if (e) e.checked = true; var l = document.getElementById('t-load'); if (l) l.checked = false; note('');
};
/* changes kept while offline or signed out belong to the shop they were typed in: Practice never saves or drops them. Practice does not sign anyone in either. */
R3.practiceChanged = function (v) {
  var held = null;
  if (v && !S.practice) R3S.held = { q: R3S.queue, o2: R3S.o2q }; else if (!v && S.practice) { held = R3S.held; R3S.held = null; }
  R3S.queue = held ? held.q : []; R3S.o2q = held ? held.o2 : []; R3S.restored = 0; R3S.signShown = false; S.products.forEach(function (p) { if (p.fs) p.fs = {}; });
  R3S.queue.forEach(function (e) { var p = P(e.code); if (p) { p.fs = p.fs || {}; p.fs[e.key] = { s: 'queued', msg: '' }; } });
  if (held) setTimeout(function () { if (!S.practice) flush(); }, 0);
};
R3.wire = function () {
  fileTargets();
  var on = function (id, fn) { var e = document.getElementById(id); if (e) e.addEventListener('change', fn); };
  on('o-1', function () { R3S.opt = 1; }); on('o-2', function () { R3S.opt = 2; });
  ['online', 'slow', 'offline'].forEach(function (n) { on('n-' + n, function () { var was = R3S.net; R3S.net = n; renderAll(); if (n !== 'offline') flush(); S.products.forEach(function (p) { if (p.r3) patchPage(p); }); }); });
  on('t-load', function (e) { R3S.showLoading = e.target.checked; renderAll(); });
  [].forEach.call(document.querySelectorAll('[data-state]'), function (b) { b.addEventListener('click', function () { var fn = STATE_FN[b.dataset.state]; if (fn) fn(); var d = document.querySelector('.statesmenu'); }); });
};
var rowOf = function (p, a) { if (a.piece) return p.pieces.filter(function (x) { return x.code === a.piece; })[0]; return p.sizes.filter(function (x) { return a.size ? x.n === a.size : x.on; })[0]; };
R3.rowOf = rowOf;
R3.approved = function (p, a) { var r = rowOf(p, a); if (r) { r.price = a.price; r.pend = null; r.rv = (r.rv || 0) + 1; } if (p.status === 'waiting' || p.status === 'needs') p.status = 'draft'; syncAgg(p); };
R3.cleared = function (p, a) { if (a.piece) { var c = rowOf(p, a); if (c) c.pend = null; } else p.sizes.forEach(function (r) { if (!a.size || r.n === a.size) r.pend = null; }); if (a.size || a.piece) syncAgg(p); if (p.status === 'waiting' && p.price == null && !p.sizes.concat(p.pieces).some(function (r) { return r.pend != null; })) p.status = 'draft'; }; /* other sizes keep waiting */

/* B2: the jump strip hides when scrolling down and shows again when scrolling up (phone only).
   The scroll position is nudged by the strip's height so the content does not jump. */
document.addEventListener('scroll', function (e) {
  var c = e.target; if (!c || !c.classList || !c.classList.contains('content')) return;
  var fr = c.closest('[data-frame]'); if (!fr || fr.dataset.frame !== 'phone') return;
  var f = F.phone;
  var h = fr.querySelector('.pgh'); if (!h || !h.querySelector('.jump') && !f._jh) return;
  var y = c.scrollTop, last = f._jy == null ? 0 : f._jy, d = y - last;
  if (Math.abs(d) < 12 && y > 8) return;
  f._jy = y;
  var want = f._jh;
  if (d > 0 && y > 90) want = true; else if (d < 0 || y <= 8) want = false;
  if (want === !!f._jh) return;
  var jl = h.querySelector('.jump'), jh = jl ? jl.offsetHeight + 6 : 0;
  f._jh = want; h.classList.toggle('jhide', want);
  c.scrollTop = y + (want ? -jh : jh); f._jy = c.scrollTop;
}, true);
