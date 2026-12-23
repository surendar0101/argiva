/* ============================== Round 6: Preview as customer ==============================
   Spec: ../../round-6/spec.md. Same function scope as app.js and r3 to r5: every top-level name here ends in 6.
   The preview only reads. It writes nothing, and it shows saved values only. The mock stays in the frame; the real admin opens a new tab.
   Part B reuses data6(), tile6() and priceHtml6() for the shop tile in the price sheets, and the band pieces for the look preview. */
var R6S = { size: 'computer', saving: {}, next: {}, noLive: false };

/* ---------- the last saved text, while a newer one is not saved yet ---------- */
var _setv6 = setv;
setv = function (p, k, v) { p.prev6 = p.prev6 || {}; if (!(k in p.prev6)) p.prev6[k] = getv(p, k); _setv6(p, k, v); };
var _setFs6 = setFs;
setFs = function (p, k, s, msg) {
  var had = (s === 'saved' || s === 'savedq') && p.prev6 && k in p.prev6; if (had) delete p.prev6[k];
  _setFs6(p, k, s, msg);
  if (had) open6s().forEach(function (f) { if (P(f.screen.code) === p) renderFrame(f); }); /* saved after signing in from the preview: show the new words */
};
function val6(p, k) { return p.prev6 && k in p.prev6 ? p.prev6[k] : getv(p, k); }
function fs6(p, list) { return Object.keys(p.fs || {}).some(function (k) { return p.fs[k] && list.indexOf(p.fs[k].s) > -1; }); }

/* ---------- what the shop page would hold ---------- */
/* Waiting prices and offers. Never read for an Editor: nothing about them may reach the page. */
function wait6(p) {
  if (isEd()) return null;
  var rows = p.mode === 'each' ? p.pieces.filter(function (x) { return x.st !== 'sold'; }) : p.sizes.filter(function (r) { return r.on; });
  var prices = rows.filter(function (r) { return r.pend != null; }).map(function (r) { return r.pend; });
  var offer = R4S.batches.filter(function (b) { return b.st === 'pending' && b.kind === 'offer' && b.codes.indexOf(p.code) > -1; })[0] || null;
  return prices.length || offer ? { prices: prices, offer: offer } : null;
}
/* what was waiting when last drawn, and what became of it. Looks at the same size, piece or offer, so another price that happens to match is never called approved. */
function rows6(p) { return p.mode === 'each' ? p.pieces.filter(function (x) { return x.st !== 'sold'; }) : p.sizes.filter(function (r) { return r.on; }); }
function had6(p, wt) { return { rows: rows6(p).filter(function (r) { return r.pend != null; }).map(function (r) { return { k: r.code || r.n, v: r.pend, old: r.price }; }), offer: wt.offer ? wt.offer.id : null }; }
function gone6(p, had) {
  var res = had.rows.map(function (h) { var r = rows6(p).filter(function (x) { return (x.code || x.n) === h.k; })[0]; return !r ? '?' : r.price === h.v ? 'yes' : r.price === h.old ? 'no' : '?'; });
  if (had.offer != null) res.push(R4S.batches.some(function (b) { return b.id === had.offer && b.st === 'approved'; }) ? 'yes' : 'no');
  var all = function (v) { return res.every(function (x) { return x === v; }); }, only = !had.rows.length;
  return all('yes') ? (only ? 'Asha approved the offer.' : 'Asha approved the price. This is the price now.') : all('no') ? (only ? 'The waiting offer was sent back.' : 'The waiting price was sent back.') : 'Nothing is waiting now.';
}
/* one product as the shop shows it. w: show what is waiting (Owner and Manager only). */
/* try6: numbers from a price sheet that are not published yet: { set: Map of size or piece to its new price, offer: { pct } } */
function data6(p, w, try6) {
  var wt = w ? wait6(p) : null, running = p.offer && offerSt(p) === 'running' ? p.offer : null;
  var offer = try6 && try6.offer ? try6.offer : wt && wt.offer ? { pct: wt.offer.pct } : running;
  var disc = function (x) { return offer && x != null ? offP({ calc: p.calc, offer: offer }, x) : x; };
  var pick = function (r) { return try6 && try6.set && try6.set.has(r) ? try6.set.get(r) : wt && r.pend != null ? r.pend : r.price; };
  var each = p.mode === 'each';
  var rows = (each ? p.pieces.filter(function (x) { return x.st !== 'sold'; }) : p.sizes.filter(function (r) { return r.on; })).map(function (r) {
    var was = pick(r);
    return { label: each ? (r.wt ? r.wt + ' g' : r.code) : r.n, was: was, now: disc(was), out: !each && !(Number(r.qty) > 0) };
  });
  var priced = rows.filter(function (r) { return r.now != null; }), can = priced.filter(function (r) { return !r.out; });
  if (can.length) priced = can; /* as shopPrice() in packages/domain: a sold-out size sets the price only when nothing can be bought */
  var nows = priced.map(function (r) { return r.now; });
  var min = nows.length ? Math.min.apply(null, nows) : null, low = priced.filter(function (r) { return r.now === min; })[0];
  var sil = String(val6(p, 'silver') || (META[p.code] || {}).silver || '').split(' ');
  var all = (p.photos || []).filter(okPh);
  return { code: p.code, name: String(val6(p, 'name') || '').trim(), desc: String(val6(p, 'desc') || ''), care: String(val6(p, 'care') || ''),
    silver: sil[0] ? sil[0] + ' silver' : '', finish: sil.slice(1).join(' '), photos: all.filter(function (x) { return !x.sample; }), sample: all.some(function (x) { return x.sample; }),
    rows: rows, single: !each && rows.length === 1 && rows[0].label === 'One size', min: min, minWas: low && low.was !== low.now ? low.was : null,
    from: can.length > 1 && Math.max.apply(null, nows) !== min };
}
function priceHtml6(d, row) {
  var now = row ? row.now : d.min, was = row ? (row.was !== row.now ? row.was : null) : d.minWas;
  if (now == null) return '<span class="r6noprice">Price unavailable</span>';
  return (was != null ? '<s>' + money(was) + '</s> ' : '') + '<strong class="price">' + (!row && d.from ? 'From ' : '') + money(now) + '</strong>';
}
/* the shop's tile. o.live: a tile on a page (tap and + are off); without it, a plain picture (part B: the price sheets). */
function tile6(d, o) {
  o = o || {};
  var pic = d.photos.length ? '<span class="r6img">PHOTO 1</span>' : '<span class="r6img r6soon">Photograph coming soon</span>';
  var name = d.name ? esc(d.name) : '<span class="sub">Name missing</span>';
  var body = pic + '<span class="r6tname">' + name + '</span><span class="r6tprice">' + priceHtml6(d) + (d.silver ? ' <span class="sub">· ' + esc(d.silver) + '</span>' : '') + '</span>';
  if (!o.live) return '<div class="r6tile">' + body + '</div>';
  return '<div class="r6tile"><button type="button" class="r6tlink" data-act="r6-link">' + body + '</button><button type="button" class="r6plus" data-act="r6-add" aria-label="Add ' + esc(d.name || d.code) + ' to bag">+</button></div>';
}
/* live products only, approved prices, never drafts. same: from the same category only */
function near6(p, same) {
  if (R6S.noLive) return [];
  var live = visible().filter(function (x) { return x.code !== p.code && x.status === 'live'; }); live.forEach(ensure);
  var mine = live.filter(function (x) { return catOf5(x) === catOf5(p); });
  return (same ? mine : mine.concat(live.filter(function (x) { return mine.indexOf(x) < 0; }))).slice(0, 3);
}
function missing6(p, d) {
  var m = [];
  if (!d.photos.length) m.push('photo');
  if (!d.name) m.push('name');
  miss(p).forEach(function (x) { if (x[0] !== 'photo' && x[0] !== 'name') m.push(x[0]); });
  return m;
}

/* ---------- the shop page ---------- */
var lk6 = function (label, cls) { return '<button type="button" class="' + (cls || 'r6lk') + '" data-act="r6-link">' + label + '</button>'; };
function shopHead6() { return '<header class="r6hd">' + lk6('Menu') + lk6('ARGIVA', 'r6lk r6logo') + lk6('Search') + lk6('Bag') + '</header>'; }
function shopFoot6() { return '<footer class="r6ft"><strong>ARGIVA</strong>' + lk6('Shipping and returns') + lk6('Care') + lk6('Contact us') + '</footer>'; }
function fold6(sc, k, title, inner) {
  var open = !!(sc.open && sc.open[k]);
  return '<div class="r6fold"><button type="button" data-act="r6-fold" data-arg="' + k + '" aria-expanded="' + open + '">' + title + '<span aria-hidden="true">' + (open ? '−' : '+') + '</span></button>' + (open ? '<div class="r6foldb">' + inner + '</div>' : '') + '</div>';
}
function page6(sc, p, w) {
  var d = data6(p, w), ph = Math.min(sc.ph || 0, Math.max(0, d.photos.length - 1));
  var sel = sc.sel != null && d.rows[sc.sel] && !d.rows[sc.sel].out && d.rows[sc.sel].now != null ? d.rows[sc.sel] : null;
  var gal = d.photos.length ? '<button type="button" class="r6img r6main' + (sc.zoom ? ' is-zoom' : '') + '" data-act="r6-zoom" aria-pressed="' + !!sc.zoom + '">PHOTO ' + (ph + 1) + '<span class="r6cap">' + (sc.zoom ? 'Zoomed. Tap to zoom out' : 'Tap to zoom') + '</span></button>' +
    (d.photos.length > 1 ? '<div class="r6thumbs">' + d.photos.map(function (x, i) { return '<button type="button" class="r6img" data-act="r6-photo" data-arg="' + i + '" aria-pressed="' + (i === ph) + '" aria-label="Photo ' + (i + 1) + '">' + (i + 1) + '</button>'; }).join('') + '</div>' : '')
    : '<div class="r6img r6main r6soon">Photograph coming soon</div>';
  var inStock = d.rows.filter(function (r) { return !r.out; }), can = inStock.filter(function (r) { return r.now != null; });
  var why = !d.rows.length ? 'No sizes are available right now.' : !inStock.length ? 'Sold out' : !can.length ? 'Price unavailable' : '';
  var sizes = d.single || !d.rows.length ? '' : '<div class="r6sizes" role="group" aria-label="Size"><span class="r6fl">Size</span>' + d.rows.map(function (r, i) {
    var off = r.out || r.now == null;
    return '<button type="button" data-act="r6-size" data-arg="' + i + '" aria-pressed="' + (sel === r) + '"' + (off ? ' aria-disabled="true"' : '') + '>' + esc(r.label) + (r.out ? '<small>Sold out</small>' : r.now == null ? '<small>No price</small>' : '') + '</button>';
  }).join('') + '</div>';
  var buy = '<div class="r6buy"><button type="button" class="r6add" data-act="r6-add"' + (why ? ' aria-disabled="true"' : '') + '>' + (why === 'Sold out' ? 'Sold out' : 'Add to bag') + '</button>' + (why && why !== 'Sold out' && !(why === 'Price unavailable' && d.min == null) /* the price line says it already */ ? '<p class="r6why">' + why + '</p>' : '') + lk6('Ask on WhatsApp', 'r6ask') + '</div>';
  var rel = near6(p);
  return shopHead6() + '<div class="r6pd"><div class="r6gal">' + gal + '</div><div class="r6info"><h1 class="r6name">' + (d.name ? esc(d.name) : '<span class="sub">Name missing</span>') + '</h1><p class="r6price">' + priceHtml6(d, sel) + '</p>' +
    (d.silver ? '<p class="sub">' + esc(d.silver) + (d.finish ? ', ' + esc(d.finish) + ' finish' : '') + '</p>' : '') + sizes + buy +
    fold6(sc, 'in', "What's in it", '<p>' + (d.silver ? esc(d.silver) : 'Silver not given.') + (d.finish ? ', ' + esc(d.finish) + ' finish' : '') + '</p>') +
    fold6(sc, 'det', 'Details', '<p>' + esc(d.desc) + '</p><p class="sub">Code ' + esc(d.code) + '</p>') +
    fold6(sc, 'care', 'Care', '<p>' + esc(d.care) + '</p>') + '</div></div>' +
    (rel.length ? '<section class="r6rel"><h2>Goes well with this</h2><div class="r6grid">' + rel.map(function (x) { return tile6(data6(x), { live: true }); }).join('') + '</div></section>' : '') + shopFoot6();
}
function list6(p, w) {
  var rel = near6(p, true), head = catOf5(p) || 'Shop';
  return shopHead6() + '<section class="r6rel"><h2>' + esc(head) + '</h2><div class="r6grid">' + tile6(data6(p, w), { live: true }) + rel.map(function (x) { return tile6(data6(x), { live: true }); }).join('') + '</div></section>' + shopFoot6();
}
var skel6 = function () { return '<div class="r6skel" aria-busy="true" aria-label="Loading"><span></span><span></span><span></span><span></span></div>'; };

/* ---------- the band and the whole preview ---------- */
var tool6 = function (label, act, arg, on, off) { return '<button type="button" data-act="' + act + '"' + (arg ? ' data-arg="' + arg + '"' : '') + ' aria-pressed="' + on + '"' + (off ? ' aria-disabled="true" title="Needs a connection"' : '') + '>' + label + '</button>'; };
function band6(msg, tools, status) {
  return '<div class="r6band"><div class="pband" role="note"><span>' + msg + '</span><button class="btn" type="button" data-act="back">' + ic('close') + 'Close preview</button></div>' + (tools ? '<div class="r6tools">' + tools + '</div>' : '') + '<p class="r6status" role="status">' + (status || '') + '</p></div>';
}
/* the shop wears the look in use; a look preview wears the one being looked at */
var wrap6 = function (band, page, cls, look) { var lk = ' data-shoplook="' + (look || R5S.look) + '"'; return { raw: band + '<div class="r6stage" role="region" aria-label="Shop page preview"' + lk + '><div class="shop r6shop ' + (cls || '') + '"' + lk + '>' + page + '</div></div>' }; };
function preview6(f) {
  var sc = f.screen, p = P(sc.code), note = function (t) { return '<div class="r6msg">' + t + '</div>'; };
  var size = f.k === 'computer' && R6S.size === 'computer' ? 'r6wide' : 'r6narrow';
  var prac = 'Preview. Practice only. Customers never see this.';
  if (sc.ended) return wrap6(band6(prac, ''), note('<p>Practice has ended.</p><button type="button" class="r6add" data-act="back">Close preview</button>'), size);
  if (R3S.signedOut) return wrap6(band6('Preview.', ''), note('<p>You are signed out. ' + '<button type="button" class="r6add" data-act="r6-signin">Sign in</button> to see this preview.</p>'), size);
  if (sc.look) return look6(f, size, prac);
  if (!p || sc.nf) return wrap6(band6('Preview.', ''), note('<p>This product can\'t be found.</p><button type="button" class="r6add" data-act="back">Close preview</button>'), size);
  ensure(p);
  var off = R3S.net === 'offline', wt = wait6(p);
  /* decided while the preview was open */
  if (isEd()) { sc.w = false; sc.had = null; sc.gone = null; }
  else if (sc.had && !wt) {
    sc.gone = gone6(p, sc.had); sc.w = false; sc.had = null;
  }
  if (wt) sc.had = had6(p, wt);
  var w = !!(wt && sc.w), d = data6(p, w), m = missing6(p, d);
  var msg = w ? 'Preview with waiting prices. Customers do not see these.' : S.practice ? prac : p.status === 'archived' ? 'Preview. This product is archived. Customers cannot see it.' :
    p.status === 'live' ? 'Preview. This product is live: customers see this page now.' : 'Preview. Customers cannot see this yet.' + (m.length ? ' Missing: ' + m.join(', ') + '.' : '');
  var list = sc.view === 'list';
  var tools = '<div class="r6seg" role="group" aria-label="View">' + tool6('Page', 'r6-view', 'page', !list) + tool6('In a list', 'r6-view', 'list', list, off) + '</div>' +
    (f.k === 'computer' ? '<div class="r6seg" role="group" aria-label="Size">' + tool6('Phone', 'r6-dev', 'phone', R6S.size === 'phone') + tool6('Computer', 'r6-dev', 'computer', R6S.size === 'computer') + '</div>' : '') +
    (wt ? tool6('Waiting prices', 'r6-wait', '', w, off) : '');
  var status = sc.msg || (off ? 'Offline. This is from ' + sc.at + '.' : sc.gone || (sc.upd ? 'Updated ' + sc.upd + '.' : d.sample ? 'Sample photos are not shown to customers.' : ''));
  var band = band6(msg, tools, status);
  if (sc.load) return wrap6(band, skel6() + (sc.load === 2 ? '<p class="r6msg">Still loading…</p>' : ''), size);
  if (sc.err) return wrap6(band, note('<p>Could not load the preview.</p><button type="button" class="r6add" data-act="r6-retry"' + (off ? ' aria-disabled="true" title="Needs a connection"' : '') + '>Try again</button>'), size);
  return wrap6(band, list ? list6(p, w) : page6(sc, p, w), size);
}
R6.preview = preview6;

/* ---------- the Shop look preview (Owner only): home, the lead collection, its newest product. Live products, saved words. It changes no look. ---------- */
var look6has = function (k) { return LOOKS5.some(function (x) { return x[0] === k; }); };
function live6() { if (R6S.noLive) return []; var a = visible().filter(function (x) { return x.status === 'live'; }); a.forEach(ensure); return a; }
function home6(list, head) {
  return shopHead6() + '<div class="r6hero"><span class="r6img">PHOTO</span>' + lk6('Shop ' + esc(head), 'r6add') + '</div><section class="r6rel"><h2>New</h2><div class="r6grid">' + list.slice(0, 4).map(function (x) { return tile6(data6(x), { live: true }); }).join('') + '</div></section>' + shopFoot6();
}
function look6(f, size, prac) {
  var sc = f.screen, note = function (t) { return '<div class="r6msg">' + t + '</div>'; }, close = '<button type="button" class="r6add" data-act="back">Close preview</button>';
  if (S.role !== 'owner') return wrap6(band6('Preview.', ''), note('<p>This is for the Owner. Ask Asha.</p>' + close), size);
  if (!look6has(sc.look)) return wrap6(band6('Preview.', ''), note('<p>This look can\'t be found.</p>' + close), size);
  var off = R3S.net === 'offline', page = sc.page || 'home';
  var msg = S.practice ? prac : sc.look === R5S.look ? 'Preview. Customers see this look now.' : 'Preview of a look: ' + lookName5(sc.look) + '. Customers still see ' + lookName5(R5S.look) + '.';
  var tools = '<div class="r6seg" role="group" aria-label="Page">' + tool6('Home', 'r6-page', 'home', page === 'home') + tool6('Collection', 'r6-page', 'collection', page === 'collection') + tool6('Product', 'r6-page', 'product', page === 'product') + '</div>' +
    (f.k === 'computer' ? '<div class="r6seg" role="group" aria-label="Size">' + tool6('Phone', 'r6-dev', 'phone', R6S.size === 'phone') + tool6('Computer', 'r6-dev', 'computer', R6S.size === 'computer') + '</div>' : '');
  var band = band6(msg, tools, sc.msg || (off ? 'Offline. This is from ' + sc.at + '.' : sc.upd ? 'Updated ' + sc.upd + '.' : ''));
  if (sc.load) return wrap6(band, skel6() + (sc.load === 2 ? '<p class="r6msg">Still loading…</p>' : ''), size, sc.look);
  if (sc.err) return wrap6(band, note('<p>Could not load the preview.</p><button type="button" class="r6add" data-act="r6-retry"' + (off ? ' aria-disabled="true" title="Needs a connection"' : '') + '>Try again</button>'), size, sc.look);
  var live = live6();
  if (!live.length) return wrap6(band, shopHead6() + note('<p>Publish a product to see this page.</p>') + shopFoot6(), size, sc.look);
  var lead = live.filter(function (x) { return catOf5(x) === 'Anklets'; });
  if (!lead.length) lead = live.filter(function (x) { return catOf5(x) === catOf5(live[0]); }); /* no live anklets: the newest product's collection */
  var head = catOf5(lead[0]) || 'Shop';
  var body = page === 'home' ? home6(live, head) : page === 'product' ? page6(sc, lead[0], false)
    : shopHead6() + '<section class="r6rel"><h2>' + esc(head) + '</h2><div class="r6grid">' + lead.slice(0, 8).map(function (x) { return tile6(data6(x), { live: true }); }).join('') + '</div></section>' + shopFoot6();
  return wrap6(band, body, size, sc.look);
}
function look6open(f, k) {
  if (R3S.net === 'offline') { toast(f, 'Needs a connection'); return; }
  var c = f.el.querySelector('.content'); f.screen.sy = c ? c.scrollTop : 0;
  var nx = R6S.next; R6S.next = {};
  go(f, 'preview', { look: k, page: 'home', at: S.now, err: !!nx.fail });
  if (nx.slow) slow6(f);
}

/* ---------- the shop tile in the price sheets (spec 3.3): drawn from the numbers on the sheet; nothing is saved, no page, no link ---------- */
function tileBlock6(p, try6, lines) {
  var d = data6(p, false, try6);
  if (d.min == null) return ''; /* can't work out: no tile, the sheet says why */
  return '<div class="r6how"><h3>How customers will see it</h3><div class="shop r6shop r6stile" data-shoplook="' + R5S.look + '">' + tile6(d) + '</div>' + lines.map(function (l) { return '<p class="sub">' + l + '</p>'; }).join('') + '</div>';
}
/* every new price the same change gives this product, so "From" is right for a product with sizes */
function whyTile6(f, s) {
  var row = s.row, p = row.p, set = new Map();
  if (s.kind !== 'worked' && s.kind !== 'typed') return '';
  var eff = row.hand && (row.k || 'keep') === 'keep' ? keepNew(row) : row.neu;
  ensure(p);
  if (eff == null || rows6(p).indexOf(row.r) < 0) return '';
  if (s.kind === 'worked') { var rc = rcOf(f); reviewRows(ratesFor(f)).forEach(function (r) { if (r.p === p && !r.cant && isTicked(rc, r)) set.set(r.r, rowNew(rc, r)); }); }
  else { var mn = mnOf(f); typedRows().forEach(function (x) { if (x.p !== p) return; var c = manyCalc(mn, x); if (c.neu != null && !c.err) set.set(x.r, c.neu); }); }
  set.set(row.r, eff);
  return tileBlock6(p, { set: set }, ['Not published yet.']);
}
function askTile6(s) {
  var w = apById5(s.id), p = w && P(w.code); if (!p) return '';
  ensure(p);
  var r = R3.rowOf(p, w); if (!r || rows6(p).indexOf(r) < 0 || bad5(w) || stale5(w)) return ''; /* can only be sent back: customers will not see it */
  return tileBlock6(p, { set: new Map([[r, w.price]]) }, ['Not published yet.']);
}
function offerTile6(s) {
  var ps = s.codes.map(P).filter(Boolean), pv = Number(s.pct);
  if (!ps.length || !(pv >= 0.01 && pv <= 99.99) || (s.end != null && s.end < s.start)) return '';
  ensure(ps[0]);
  return tileBlock6(ps[0], { offer: { pct: pv } }, ['1 of ' + plural(ps.length, 'product', 'products'), s.start > R4S.today ? 'From ' + dl(s.start) + '.' : 'Not published yet.']);
}

/* ---------- opening ---------- */
function open6(f, code) {
  var cur = f.screen.n === 'preview', c = f.el.querySelector('.content');
  if (cur) return;
  if (R3S.net === 'offline') { f.sheet = null; toast(f, 'Needs a connection'); return; } /* went offline while it was saving */
  f.screen.sy = c ? c.scrollTop : 0;
  var nx = R6S.next; R6S.next = {};
  go(f, 'preview', { code: code, view: 'page', at: S.now, nf: !!nx.nf, err: !!nx.fail });
  if (nx.slow) slow6(f);
}
function slow6(f) {
  var sc = f.screen; sc.load = 1; renderFrame(f);
  setTimeout(function () { if (f.screen === sc && sc.load) { sc.load = 2; renderFrame(f); } }, 8000);
  setTimeout(function () { if (f.screen === sc && sc.load) { sc.load = 0; renderFrame(f); } }, 12000);
}
/* text still saving: wait for it, then open with the saved words. A failed save does not open. */
function start6(f, code) {
  var p = P(code); if (!p) return open6(f, code);
  Object.keys(TYPING).forEach(function (k) { if (k.indexOf(code + '|') === 0) { var fn = TYPING[k]; delete TYPING[k]; clearTimeout(p._t[k.split('|')[1]]); fn(); } });
  var done = function () {
    if (f.sheet && f.sheet.t === 'conflict') return; /* Ravi changed the same words: that question comes first */
    if (fs6(p, ['failed', 'refused'])) { f.opener = { act: 'preview' }; f.sheet = { t: 'r6fail', code: p.code }; f.toasts = []; renderFrame(f, null); var b = f.el.querySelector('.sheet .btn'); if (b) b.focus(); return; }
    open6(f, p.code); /* the code itself may have just been saved */
  };
  var busy = function () { return fs6(p, ['saving', 'slow']) || (fs6(p, ['queued']) && busy5()); }; /* queued: back online a moment ago, still being sent */
  if (!busy()) return done();
  var from = f.screen; R6S.saving[f.k] = code; renderFrame(f);
  var tick = function () {
    if (f.screen !== from) { delete R6S.saving[f.k]; return; }
    if (busy()) { after6(f); return setTimeout(tick, 100); }
    delete R6S.saving[f.k]; renderFrame(f); done();
  };
  setTimeout(tick, 100);
}
function ask6(f, code) {
  var p = P(code);
  if (p && dirtyCount(p)) { f.opener = { act: 'preview' }; f.sheet = { t: 'r6guard', code: code }; renderFrame(f, null); var b = f.el.querySelector('.sheet .btn'); if (b) b.focus(); return; }
  f.sheet = null; start6(f, code);
}
function close6(f) {
  var sc = f.screen, prev = f.stack.pop() || (sc.look ? { n: 'settings' } : P(sc.code) ? { n: 'product', code: sc.code } : { n: 'today' });
  if (sc.look && S.role !== 'owner') { prev = { n: 'today' }; f.stack = []; }
  f.screen = prev; f.sheet = null; if (prev.n === 'today') visitToday(f); renderFrame(f, null);
  var c = f.el.querySelector('.content'); if (c && prev.sy) c.scrollTop = prev.sy;
  var btn = f.el.querySelector(sc.look ? '[data-act="r5-look"][data-arg="' + sc.look + '"]' : '[data-act="preview"]'); if (btn) btn.focus({ preventScroll: true }); else focusMain(f);
}
var _sheet6 = R3.sheet;
R3.sheet = function (f) {
  var s = f.sheet;
  if (s.t === 'r6guard') {
    var p = P(s.code), sizes = !(p.pd && Object.keys(p.pd).some(function (k) { return pdChanged(p, k); })) && tblChanged(p), other = o2Changed(p) && !(p.pd && Object.keys(p.pd).length);
    var what = other ? 'Changes' : sizes ? 'Sizes' : 'Price';
    return { title: what + ' not saved', body: '<p>' + what + ' not saved. The preview shows saved ' + (other ? 'changes' : sizes ? 'sizes' : 'prices') + ' only.</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="r6-anyway">Preview anyway</button><button class="btn" type="button" data-act="closesheet">Stay</button></div>' };
  }
  if (s.t === 'r6fail') { /* a refused field (no name, code taken) says why; trying again cannot help it */
    var pf = P(s.code), refused = Object.keys(pf.fs || {}).map(function (k) { return pf.fs[k]; }).filter(function (x) { return x && x.s === 'refused'; }), again = fs6(pf, ['failed']);
    return { title: 'Could not save', body: (again ? '<p>Could not save. Your typing is kept.</p>' : '') + refused.map(function (x) { return '<p>' + esc(x.msg) + '</p>'; }).join(''), foot: '<div class="btn-row">' + (again ? '<button class="btn primary" type="button" data-act="r6-again">Try again</button>' : '<button class="btn primary" type="button" data-act="closesheet">Go back</button>') + '<button class="btn" type="button" data-act="r6-last">Preview the last saved version</button></div>' };
  }
  var res = _sheet6(f);
  if (res && (s.t === 'r4why' || s.t === 'r4offer' || s.t === 'r5why')) res.body += s.t === 'r4why' ? whyTile6(f, s) : s.t === 'r4offer' ? offerTile6(s) : askTile6(s);
  return res;
};

/* ---------- actions ---------- */
function say6(f, text) {
  var sc = f.screen; sc.msg = text; var el = f.el.querySelector('.r6status'); if (el) el.textContent = text;
  clearTimeout(sc.tm); sc.tm = setTimeout(function () { sc.msg = ''; if (f.screen === sc) renderFrame(f); }, 4000);
}
function act6(f, act, arg) {
  var sc = f.screen, s = f.sheet;
  switch (act) {
    case 'r6-link': say6(f, 'Links are off in a preview.'); return true;
    case 'r6-add': say6(f, 'Preview only. Nothing is added to a bag.'); return true;
    case 'r6-view': sc.view = arg; renderFrame(f); [].forEach.call(f.el.querySelectorAll('.content, .r6shop'), function (e) { e.scrollTop = 0; }); return true; /* the list starts at this product */
    case 'r6-page': sc.page = arg; sc.sel = null; sc.ph = 0; sc.zoom = false; sc.open = {}; renderFrame(f); [].forEach.call(f.el.querySelectorAll('.content, .r6shop'), function (e) { e.scrollTop = 0; }); return true;
    case 'r6-dev': R6S.size = arg; renderFrame(f); return true;
    case 'r6-wait': sc.w = !sc.w; sc.gone = null; renderFrame(f); return true;
    case 'r6-size': sc.sel = +arg; renderFrame(f); return true;
    case 'r6-photo': sc.ph = +arg; renderFrame(f); return true;
    case 'r6-zoom': sc.zoom = !sc.zoom; renderFrame(f); return true;
    case 'r6-fold': sc.open = sc.open || {}; sc.open[arg] = !sc.open[arg]; renderFrame(f); return true;
    case 'r6-retry': sc.err = false; renderFrame(f); return true;
    case 'r6-signin': R3S.signedOut = false; R3S.signShown = false; renderAll(); flush(); return true;
    case 'r6-anyway': if (s) { f.sheet = null; renderFrame(f); start6(f, s.code); } return true;
    case 'r6-again': if (s) { var p = P(s.code); f.sheet = null; renderFrame(f); Object.keys(p.fs || {}).forEach(function (k) { if (p.fs[k] && p.fs[k].s === 'failed') saveField(f, p, k); }); start6(f, s.code); } return true;
    case 'r6-last': if (s) { f.sheet = null; open6(f, s.code); } return true;
  }
  return false;
}
var _act6 = R3.act;
R3.act = function (f, act, arg, b, ev) {
  if (isEd() && /^(r5-(why|approve|back|open)|r4-(blook|bok|bback))$/.test(act)) return true; /* requests: no button for an Editor, and no other way in */
  if (act === 'preview') { if (R3S.net !== 'offline') ask6(f, arg || f.screen.code); else { f.sheet = null; toast(f, 'Needs a connection'); } return true; }
  if (act === 'back' && f.screen.n === 'preview') { close6(f); return true; }
  if (act.indexOf('r6-') === 0) return act6(f, act, arg);
  if (act === 'samplephoto') { var res = _act6(f, act, arg, b, ev), sp = P(f.screen.code), list = sp ? sp.photos : f.qa && f.qa.photos; if (list && list.length) list[list.length - 1].sample = true; return res; }
  return _act6(f, act, arg, b, ev);
};

/* ---------- after each render ---------- */
var y6 = {};
function after6(f) {
  if (R6S.saving[f.k]) [].forEach.call(f.el.querySelectorAll('[data-act="preview"]'), function (b) { b.textContent = 'Saving…'; b.setAttribute('aria-disabled', 'true'); });
  var wr = f.el.parentNode, n = wr.querySelector('.r6note');
  if (f.screen.n === 'preview') { if (!n) { n = document.createElement('p'); n.className = 'r6note'; n.textContent = 'The real admin opens a new tab.'; wr.appendChild(n); } }
  else if (n) n.remove();
}
var _after6 = R4.after;
R4.after = function (f) { if (_after6) _after6(f); after6(f); };
/* a re-render keeps the place on the page (the phone-size page scrolls on its own) and the focus on the same button: many links share one act */
var _render6 = renderFrame;
renderFrame = function (f, k) {
  var a = f.el && f.el.querySelector('.r6narrow'), top = a ? a.scrollTop : 0;
  var same = f.el && f.screen.n === 'preview' && f._pv6 === f.screen, c = same && f.el.querySelector('.content'), ct = c ? c.scrollTop : 0;
  var e = document.activeElement, act = same && k === undefined && e && f.el.contains(e) && e.dataset.act, sel = act && '[data-act="' + act + '"]' + (e.dataset.arg != null ? '[data-arg="' + e.dataset.arg + '"]' : ''), at = sel ? [].indexOf.call(f.el.querySelectorAll(sel), e) : -1;
  _render6(f, k); f._pv6 = f.screen;
  if (at > -1) { var e2 = f.el.querySelectorAll(sel)[at]; if (e2) e2.focus({ preventScroll: true }); }
  if (same) f.el.querySelector('.content').scrollTop = ct;
  var b = top && f.el.querySelector('.r6narrow'); if (b) b.scrollTop = top;
};

/* ---------- the "Round 6" menu: things that happen while a preview is open ---------- */
var open6s = function () { return ['phone', 'computer'].map(function (k) { return F[k]; }).filter(function (f) { return f.screen.n === 'preview'; }); };
var shown6 = function () { var fs = open6s(); return fs.length ? P(fs[0].screen.code) : frontProduct(); };
var upd6 = function () { open6s().forEach(function (f) { f.screen.upd = S.now; }); renderAll(); };
var later6 = function (flag) { var fs = open6s(); if (!fs.length) { R6S.next[flag] = true; return; } fs.forEach(function (f) { if (flag === 'slow') slow6(f); else { f.screen[flag === 'fail' ? 'err' : 'nf'] = true; renderFrame(f); } }); };
var offers6 = function (p) { return R4S.batches.filter(function (b) { return b.st === 'pending' && b.kind === 'offer' && b.codes.indexOf(p.code) > -1; }); };
var STATE6 = {
  archived: function () { var p = shown6(); if (p) p.status = 'archived'; upd6(); },
  published: function () { var p = shown6(); if (p) p.status = 'live'; upd6(); },
  approve: function () { var p = shown6(); if (!p) return; (p.mode === 'each' ? p.pieces : p.sizes).forEach(function (r) { if (r.pend != null) { r.price = r.pend; r.pend = null; } }); pendingFor(p).forEach(function (a) { a.st = 'approved'; a.gone = true; }); p.pend = null; syncAgg(p); offers6(p).forEach(function (b) { applyOffer(b.codes, b, true); b.st = 'approved'; }); upd6(); },
  sendback: function () { var p = shown6(); if (!p) return; (p.mode === 'each' ? p.pieces : p.sizes).forEach(function (r) { r.pend = null; }); pendingFor(p).forEach(function (a) { a.st = 'sent'; }); p.pend = null; syncAgg(p); offers6(p).forEach(sendBack); upd6(); },
  fail: function () { later6('fail'); }, slow: function () { later6('slow'); }, notfound: function () { later6('nf'); },
  savefail: function () { R3S.failNext = true; },
  signout: function () { R3S.signedOut = true; R3S.signShown = false; renderAll(); },
  nolive: function () { R6S.noLive = !R6S.noLive; renderAll(); },
  sample: function () { var p = shown6(); if (p) { p.photos.forEach(function (x) { x.sample = true; }); } renderAll(); }
};
var _wire6 = R3.wire;
R3.wire = function () {
  _wire6();
  [].forEach.call(document.querySelectorAll('[data-r6state]'), function (b) { b.addEventListener('click', function () { var fn = STATE6[b.dataset.r6state]; if (fn) fn(); }); });
  ['online', 'slow', 'offline'].forEach(function (n) { var e = document.getElementById('n-' + n); if (e) e.addEventListener('change', function () { renderAll(); }); });
};
var _reset6 = R3.reset;
R3.reset = function () { R6S.size = 'computer'; R6S.saving = {}; R6S.next = {}; R6S.noLive = false; _reset6(); };
var _pc6 = R3.practiceChanged;
R3.practiceChanged = function (v) { if (!v && S.practice) open6s().forEach(function (f) { f.screen.ended = true; });
  /* text that did not save stays marked "Not saved" on the way in and out; before, the mark went and the page said "All changes saved" */
  var kept = S.products.map(function (p) { var o = {}; Object.keys(p.fs || {}).forEach(function (k) { var s = p.fs[k]; if (s && (s.s === 'failed' || s.s === 'refused')) o[k] = s; }); return o; });
  _pc6(v);
  S.products.forEach(function (p, i) { Object.keys(kept[i]).forEach(function (k) { p.fs = p.fs || {}; if (!p.fs[k]) p.fs[k] = kept[i][k]; }); });
  ['phone', 'computer'].forEach(function (k) { if (F[k].sheet && /^r6/.test(F[k].sheet.t)) F[k].sheet = null; });
};
