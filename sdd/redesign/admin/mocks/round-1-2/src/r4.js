/* ===== Round 4: the Products list and bulk prices (Rate change, Change many, Offers). Inlined inside the app.js scope by build.mjs, after r3.js and r3b.js.
   Spec: ../../round-4/spec.md (owner decisions D1 to D5 as recommended). All data is made up. Nothing here touches apps/ or packages/. ===== */
var R4S = S.r4 = { today: 14, gst: false, size: 151, big: false, ticks: {}, last: null, rates: null, batches: [], skel: false, countsLoad: false, listFail: false, moreFail: false, reviewFail: false, done: {}, writes: 0, bseq: 0, tseq: 0, _snap: null };
var SILV4 = ['92.5% plain', '92.5% oxidised', '80% plain', '80% oxidised', '60% plain'];
var CH = { 'Anklets': [12, 60], 'Chains and Pendants': [10, 40], 'Earrings': [18, 80], 'Bangles and Bracelets': [9, 30], 'Rings': [15, 60], 'Toe rings': [14, 30], 'Silver Gifting': [8, 20] };
var ROUND = 10, ROUND_T = ROUND, MAXPUB = 200; /* one rounding step, the owner's setting (decisions.pricingRound3.rounding: nearest 1, 10 or 50; real default nearest rupee). The mock shows ₹10 as the owner's chosen setting; typed prices and offers use the same step */
function mkRates() {
  var r = {}, n = { '92.5% plain': 86, '92.5% oxidised': 86, '92.5% rose gold': 86, '80% plain': 71, '80% oxidised': 68, '60% plain': 52 };
  SILV4.forEach(function (s) { r[s] = { now: n[s], prev: n[s], since: '2 Dec', ver: 1, at: '', by: '' }; }); return r;
}
R4S.rates = mkRates();
var rndR = function (x, u) { return (R4S.up ? Math.ceil(x / u - 1e-9) : Math.round(x / u)) * u; }; /* the owner's rounding way (Settings, Round 5) */
var gstR = function () { return R4S.gstRate || 3; };
var rt4 = function (s) { return R4S.rates[s] || { now: 0, prev: 0, ver: 1 }; };
var dl = function (d) { return d >= 1 && d <= 31 ? d + ' Dec' : d <= 0 ? (30 + d) + ' Nov' : (d - 31) + ' Jan'; };
var m2 = function (n) { return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
var plural = function (n, a, b) { return n + ' ' + (n === 1 ? a : b); };
var isOff4 = function () { return R3S.net === 'offline'; };
function worked(w, sil, cat, rate) {
  var ch = CH[cat] || [10, 40], r = rate == null ? rt4(sil).now : rate;
  var silv = Math.round(w * r * 100) / 100, mk = Math.round(w * ch[0] * 100) / 100, des = ch[1], tot = Math.round((silv + mk + des) * 100) / 100;
  var rnd = rndR(tot, ROUND), gst = R4S.gst ? Math.round(rnd * gstR()) / 100 : 0, pays = R4S.gst ? Math.round(rnd + gst) : rnd;
  return { w: w, r: r, mkRate: ch[0], silv: silv, mk: mk, des: des, tot: tot, rnd: rnd, gst: gst, pays: pays };
}
function offerSt(p) { var o = p.offer; if (!o) return ''; if (o.stop || (o.to != null && o.to < R4S.today)) return 'ended'; return o.from > R4S.today ? 'upcoming' : 'running'; }
function offText(p) { var o = p.offer, st = offerSt(p); if (!o) return ''; var pc = o.pct + '% off'; return st === 'ended' ? pc + ', ended ' + dl(o.stop ? o.to : o.to) : st === 'upcoming' ? pc + ' from ' + dl(o.from) : pc + (o.to != null ? ' till ' + dl(o.to) : ', no end date'); }
function pnums(p) { var a = p.mode === 'each' ? p.pieces.filter(function (x) { return x.st !== 'sold'; }).map(function (x) { return x.price; }) : p.sizes.filter(function (r) { return r.on; }).map(function (r) { return r.price; }); return a.filter(function (x) { return x != null; }); }
var offP = function (p, x) { var u = p.calc ? ROUND : ROUND_T; return Math.min(x, Math.max(u, rndR(x * (1 - p.offer.pct / 100), u))); }; /* the one rule for an offer price. Rounding never lifts it above the price without the offer (as offerPrice() in packages/domain) */
var rndW = function (u) { return R4S.up ? 'up to the next ₹' + u : 'to the nearest ₹' + u; };
function priceTxt(p, off) {
  var a = pnums(p); if (!a.length) return 'No price';
  if (off && p.offer) a = a.map(function (x) { return offP(p, x); });
  var lo = Math.min.apply(null, a), hi = Math.max.apply(null, a); return lo === hi ? rupee(lo) : rupee(lo) + ' to ' + rupee(hi);
}
var pt = function (t) { return S.practice ? 'Practice: ' + t.charAt(0).toLowerCase() + t.slice(1) : t; };
var fmtDiff = function (d) { return d === 0 ? 'No change' : '₹' + Math.abs(d).toLocaleString('en-IN') + (d > 0 ? ' more' : ' less'); };

/* ---------- sample data: a generator on top of the Round 3 seed (the 8 seed products stay first) ---------- */
var CHG = { 'RNG-0007': [999, '10:42', 'R'], 'GFT-0004': [998, '09:58', 'R'], 'ANK-0143': [997, '09:40', 'M'], 'EAR-0031': [996, '09:12', 'M'], 'BNG-0019': [995, 'Yesterday', 'A'], 'CHN-0011': [994, 'Yesterday', 'A'], 'RNG-0012': [993, 'Yesterday', 'M'], 'ANK-0142': [992, 'Yesterday', 'M'] };
var ADJ = ['Classic', 'Slim', 'Floral', 'Leaf', 'Mayil', 'Lotus', 'Temple', 'Twist', 'Plain', 'Bead', 'Wave', 'Petal', 'Kolam', 'Peacock'];
var NOUN = { 'Anklets': ['anklet pair', 'chain anklet pair', 'ghungroo anklet pair', 'single anklet'], 'Rings': ['ring', 'band ring', 'stone ring', 'adjustable ring'], 'Toe rings': ['toe ring pair'], 'Earrings': ['jhumka earrings', 'stud earrings', 'hoop earrings', 'drop earrings'], 'Chains and Pendants': ['box chain', 'rope chain', 'coin pendant', 'chain with pendant'], 'Bangles and Bracelets': ['bangle pair', 'kada bangle', 'link bracelet', 'cuff bracelet'], 'Silver Gifting': ['gift coin', 'gift box set', 'pooja item', 'gift plate'] };
var PFX4 = { 'Anklets': ['ANK', 144], 'Rings': ['RNG', 13], 'Toe rings': ['TOE', 1], 'Earrings': ['EAR', 32], 'Chains and Pendants': ['CHN', 12], 'Bangles and Bracelets': ['BNG', 20], 'Silver Gifting': ['GFT', 5] };
var SHAPES = [['Rings', ['7', '8', '9', '10']], ['Anklets', ['One size']], ['Earrings', ['One size']], ['Chains and Pendants', ['One size']], ['Rings', ['8', '9', '10']], ['Bangles and Bracelets', ['One size']], ['Silver Gifting', ['One size']], ['Rings', ['7', '8']], ['Anklets', ['One size']]];
var WT = { 'Rings': [3, 6], 'Anklets': [18, 40], 'Earrings': [4, 12], 'Chains and Pendants': [10, 30], 'Bangles and Bracelets': [30, 60], 'Silver Gifting': [6, 20], 'Toe rings': [2, 4] };
function gen4(d, total) {
  total = Math.max(8, total || R4S.size);
  var counters = {}, specs = [], k = 0, seen = {}, baseR = mkRates();
  Object.keys(PFX4).forEach(function (c) { counters[c] = PFX4[c][1]; });
  var seeds = d.products;
  seeds.forEach(function (p) { var c = CHG[p.code]; if (c) { p.chg = c[0]; p.chgAt = c[1]; p.chgBy = c[2]; } });
  var nc = {}; /* B8: walk each category's adjective and noun together so no two names in a category repeat */
  var nameFor = function (cat, i, sil) { var ns = NOUN[cat], idx = nc[cat] = (nc[cat] == null ? 0 : nc[cat] + 1), a = ADJ[(idx * 3 + Math.floor(idx / ns.length)) % ADJ.length], n = ns[idx % ns.length], nm = a + ' ' + n + ', ' + sil.split(' ')[0]; if (seen[nm]) nm = a + ' ' + n + ' ' + (idx + 2) + ', ' + sil.split(' ')[0]; seen[nm] = 1; return nm; };
  var weight = function (cat, j) { var r = WT[cat] || [5, 20]; return Math.round((r[0] + ((j * 37) % 100) / 100 * (r[1] - r[0])) * 10) / 10; };
  var quota = { '92.5% plain': 41, '92.5% oxidised': 21, '80% plain': 9 };
  var sh = 0;
  Object.keys(quota).forEach(function (sil) {
    var left = quota[sil], j = 0;
    while (left > 0) {
      var shp = SHAPES[sh++ % SHAPES.length], sizes = shp[1].slice(0, left), cat = shp[0];
      specs.push({ w: true, cat: cat, sil: sil, sizes: sizes, wts: sizes.map(function (_, z) { return (specs.length === 0 && z === 0) ? '5.2' : String(weight(cat, ++j + z)); }) });
      left -= sizes.length;
    }
  });
  // typed products (I type the price): toe rings first (12 prices), the Kada with pieces, then single-size ones
  [450, 450, 480, 520].forEach(function (b, i) { var sz = i === 3 ? ['6', '7'] : ['6', '7', '8']; specs.push({ w: false, cat: 'Toe rings', sil: '92.5% plain', sizes: sz, prices: [b, b + 20, b + 40].slice(0, sz.length), qty: [3, 4, 3].slice(0, sz.length) }); });
  specs.push({ w: false, kada: true, cat: 'Bangles and Bracelets', sil: '92.5% plain', sizes: ['One size'] });
  var cats = ['Anklets', 'Earrings', 'Chains and Pendants', 'Bangles and Bracelets', 'Silver Gifting', 'Rings'];
  var have = function () { return specs.length; };
  var want = total - seeds.length;
  var ti = 0; while (have() < want) { var c2 = cats[ti % cats.length]; specs.push({ w: false, cat: c2, sil: ti % 4 === 0 ? '80% plain' : '92.5% plain', sizes: ['One size'], price: Math.round((380 + ((ti * 173) % 5400)) / 10) * 10 }); ti++; }
  specs = specs.slice(0, want);
  if (R4S.big) for (var b = 0; b < 197; b++) specs.push({ w: true, cat: cats[b % cats.length], sil: '92.5% plain', sizes: ['One size'], wts: [String(weight(cats[b % cats.length], b + 3))], big: true });
  // a fixed shuffle so the list order looks real
  var order = specs.map(function (s, i) { return [(i * 61) % (specs.length + 7), i]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return specs[x[1]]; });
  var typedSingles = [], wPlain = [];
  order.forEach(function (s, i) {
    var cat = s.cat, pf = PFX4[cat], num = counters[cat]++, code = pf[0] + '-' + String(num).padStart(4, '0');
    if (s.kada) code = 'KADA';
    var name = s.kada ? 'Handmade kada, each one different, 92.5%' : nameFor(cat, i, s.sil);
    var p = { code: code, name: name, cat: cat, silver: s.sil, status: 'live', stock: 0, photo: true, added: false, calc: !!s.w, chg: 900 - i, desc: 'A made-up description for ' + name.split(',')[0] + '.', care: 'Wipe with a soft dry cloth. Keep away from water and perfume.' };
    var bt = 30 + (i * 7) % 600; p.chgAt = i < 22 ? 'Yesterday' : dl(Math.max(-28, 12 - Math.floor((i - 22) / 10))); p.chgBy = ['A', 'R', 'M'][i % 3];
    if (p.chgAt === 'Yesterday' || /Dec/.test(p.chgAt)) { /* date only */ }
    p.sizes = s.sizes.map(function (n, z) {
      var r = { n: n, on: true, qty: s.qty ? s.qty[z] : 3 + ((i + z) % 5), wt: s.wts ? s.wts[z] : '', price: null, pend: null, locked: true, rv: 0 };
      if (s.w) { var w = worked(+r.wt, s.sil, cat, baseR[s.sil].now); r.price = w.pays; r.pubRate = baseR[s.sil].now; } else r.price = s.prices ? s.prices[z] : s.price;
      return r;
    });
    if (s.kada) { p.mode = 'each'; p.pieces = [['KADA-1', '41.2', 5200], ['KADA-2', '44.6', 5600], ['KADA-3', '39.8', 4950], ['KADA-4', '47.0', 5900]].map(function (x) { return { code: x[0], wt: x[1], price: x[2], st: 'ok' }; }); }
    if (s.w && s.sil === '92.5% plain' && !s.big) wPlain.push(p); else if (!s.w && !s.kada && cat !== 'Toe rings') typedSingles.push(p);
    p._spec = s; d.products.push(p);
  });
  // hand-set prices and a size with no weight, on 92.5% plain
  var plainRows = []; wPlain.forEach(function (p) { p.sizes.forEach(function (r, z) { plainRows.push([p, r]); }); });
  [[5, 130], [19, 80]].forEach(function (x, j) { var pr = plainRows[x[0]]; if (pr) { var w = worked(+pr[1].wt, pr[0].silver, pr[0].cat, baseR[pr[0].silver].now); pr[1].price = w.pays + x[1]; pr[1].hand = { price: pr[1].price, on: j ? '28 Nov' : '3 Dec', by: j ? 'Ravi' : 'Asha' }; } });
  if (plainRows[30]) { plainRows[30][1].wt = ''; plainRows[30][1].noWt = true; }
  // offers: 5 running, 1 upcoming, 1 ended
  var offs = [[wPlain[0], { pct: 10, from: 10, to: 31 }], [wPlain[2], { pct: 15, from: 12, to: 31 }], [wPlain[3], { pct: 5, from: 8, to: null }], [wPlain[5], { pct: 20, from: 1, to: 20 }], [typedSingles[1], { pct: 10, from: 14, to: 28 }], [typedSingles[3], { pct: 10, from: 25, to: 31 }], [typedSingles[5], { pct: 10, from: -6, to: 1 }]];
  offs.forEach(function (x) { if (x[0]) { x[1].by = 'Asha'; x[0].offer = x[1]; } });
  // drafts (6, 3 of them with no price), low stock (3), archived (3 extra, not counted in the total)
  var tail = typedSingles.slice(6);
  tail.slice(0, 3).forEach(function (p) { p.status = 'needs'; p.sizes[0].price = null; p.sizes[0].locked = false; if (p === tail[0]) p.photo = false; });
  tail.slice(3, 6).forEach(function (p) { p.status = 'draft'; });
  tail.slice(6, 9).forEach(function (p) { p.sizes[0].qty = 1 + (tail.indexOf(p) % 2); });
  var arch = 0;
  [['Anklets', 'Old pattern anklet pair, 92.5%'], ['Earrings', 'Sample stud earrings, 92.5%'], ['Rings', 'Retired band ring, 92.5%']].forEach(function (a, i) {
    var cat = a[0], pf = PFX4[cat], code = pf[0] + '-' + String(counters[cat]++).padStart(4, '0');
    d.products.push({ code: code, name: a[1], cat: cat, silver: '92.5% plain', status: 'archived', stock: 0, photo: true, added: false, calc: false, chg: 100 - i, chgAt: dl(2 + i), chgBy: 'A', archAt: dl(5 + i), sizes: [{ n: 'One size', on: true, qty: 0, wt: '', price: 600 + i * 100, pend: null, locked: false, rv: 0 }], desc: 'Archived.', care: 'Wipe with a soft dry cloth.' });
  });
  d.products.forEach(function (p) { if (p.chg == null && p.added) p.chg = 5000; ensure(p); if (p.r3 && p._spec) { syncAgg(p); } });
  d.products.forEach(function (p) { if (p._spec) { delete p._spec; } if (p.status === 'live' || p.status === 'draft') { if (pnums(p).length === 0 && p.mode !== 'each') p.status = 'needs'; } });
  seeds.forEach(function (p) { p.sizes.forEach(function (r) { if (r.rv == null) r.rv = 0; }); });
}
var _seed4 = seed; seed = function () { var d = _seed4(); gen4(d); return d; };
gen4(S);

/* ---------- queries ---------- */
function base4() { return S.brandNew ? S.products.filter(function (p) { return p.added; }) : S.products; }
var CHIPS = [['all', 'All'], ['drafts', 'Drafts'], ['needs', 'Needs price'], ['waiting', 'Waiting'], ['low', 'Low stock'], ['offer', 'On offer'], ['live', 'Live'], ['archived', 'Archived']];
function inChip(p, c) {
  var arch = p.status === 'archived';
  switch (c) {
    case 'all': return !arch; case 'drafts': return p.status === 'draft' || p.status === 'needs' || (p.status === 'waiting' && S.role === 'editor'); case 'needs': return p.status === 'needs' || (p.status === 'waiting' && S.role === 'editor');
    case 'waiting': return !arch && (p.pend != null || p.status === 'waiting'); case 'low': return !arch && p.stock <= (R4S.low == null ? 2 : R4S.low);
    case 'offer': return !arch && !!p.offer && offerSt(p) !== 'ended'; case 'live': return p.status === 'live'; case 'archived': return arch;
  } return true;
}
function counts4() { var c = {}; CHIPS.forEach(function (x) { c[x[0]] = 0; }); base4().forEach(function (p) { CHIPS.forEach(function (x) { if (inChip(p, x[0])) c[x[0]]++; }); }); return c; }
var chipOf = function (f) { var s = f.screen; if (!s.chip) s.chip = { draft: 'drafts', low: 'low', needs: 'needs', live: 'live', archived: 'archived' }[s.f] || 'all'; return s.chip === 'waiting' && S.role === 'editor' ? 'all' : s.chip; };
var fl4 = function (f) { return f.screen.flt || (f.screen.flt = { cats: [], sil: [], how: 'both', nophoto: false }); };
function cleanQ(v) { return String(v || '').replace(/[\u0000-\u001F\u007F]/g, '').slice(0, 80).trim(); }
function rank(p, q) {
  var u = q.toUpperCase(), c = p.code.toUpperCase(), pcs = (p.pieces || []).map(function (x) { return String(x.code).toUpperCase(); });
  if (c === u || pcs.indexOf(u) > -1) return 0; if (c.indexOf(u) === 0 || pcs.some(function (x) { return x.indexOf(u) === 0; })) return 1;
  if (c.indexOf(u) > -1 || pcs.some(function (x) { return x.indexOf(u) > -1; })) return 2; return p.name.toUpperCase().indexOf(u) > -1 ? 3 : 9;
}
var minP = function (p) { var a = pnums(p); return a.length ? Math.min.apply(null, a) : 1e9; };
function listFor(f, ignoreFilters) {
  var s = f.screen, chip = chipOf(f), q = cleanQ(s.pq), fl = fl4(f), sort = s.sort || R4S.sort || 'recent';
  var out = base4().filter(function (p) {
    if (!inChip(p, chip)) return false;
    if (!ignoreFilters) {
      if (fl.cats.length && fl.cats.indexOf(p.cat) < 0) return false; if (fl.sil.length && fl.sil.indexOf(p.silver) < 0) return false;
      if (fl.how === 'type' && p.calc) return false; if (fl.how === 'work' && !p.calc) return false; if (fl.nophoto && p.photo) return false;
    }
    return !q || rank(p, q) < 9;
  });
  var cmp = { recent: function (a, b) { return (b.chg == null ? 5000 : b.chg) - (a.chg == null ? 5000 : a.chg); }, name: function (a, b) { return a.name.localeCompare(b.name); }, price: function (a, b) { return minP(a) - minP(b); }, stock: function (a, b) { return a.stock - b.stock; } }[sort];
  return out.map(function (p, i) { return [q ? rank(p, q) : 0, i, p]; }).sort(function (a, b) { return a[0] - b[0] || cmp(a[2], b[2]) || a[1] - b[1]; }).map(function (x) { return x[2]; });
}
var SORTS = [['recent', 'Recently changed'], ['name', 'Name A–Z'], ['price', 'Price low to high'], ['stock', 'Stock low first']];
var sortName = function (f) { return (SORTS.filter(function (x) { return x[0] === (f.screen.sort || R4S.sort); })[0] || SORTS[0])[1]; };
function codeFind(q) {
  var u = cleanQ(q).toUpperCase(), hit = null, piece = null; if (!u) return null;
  S.products.forEach(function (p) { if (hit) return; if (p.code.toUpperCase() === u) hit = p; else if ((p.pieces || []).some(function (x) { return String(x.code).toUpperCase() === u; })) { hit = p; piece = u; } });
  return hit ? { p: hit, piece: piece } : null;
}
R4.fp = function (code) {
  var q = String(code || '').trim().toUpperCase(); if (!q) return { byCode: [], byName: [], all: [], exact: null, piece: null };
  var hit = codeFind(q), r = S.products.map(function (p) { return [rank(p, q), p]; }).filter(function (x) { return x[0] < 9; }).sort(function (a, b) { return a[0] - b[0]; });
  var byCode = r.filter(function (x) { return x[0] < 3; }).map(function (x) { return x[1]; }), byName = r.filter(function (x) { return x[0] === 3; }).map(function (x) { return x[1]; });
  return { byCode: byCode, byName: byName, all: byCode.concat(byName), exact: hit ? hit.p : null, piece: hit ? hit.piece : null };
};

/* ---------- ticks (kept per person; Practice has its own) ---------- */
var tickN = function () { return Object.keys(R4S.ticks).length; };
var canSelect = function () { return S.role !== 'editor'; };
var rowsOfP = function (p) { return p.sizes.map(function (r, i) { return { p: p, r: r, i: i, key: p.code + '#' + i }; }).filter(function (x) { return x.r.on; }); };

/* ---------- Products list ---------- */
function chipRow(f, c) {
  var cur = chipOf(f), ed = S.role === 'editor';
  var h = CHIPS.filter(function (x) { return !(ed && x[0] === 'waiting') && (x[0] === 'all' || c[x[0]] > 0 || x[0] === cur); }).map(function (x) {
    var n = R4S.countsLoad ? '–' : c[x[0]];
    return '<button class="chip" type="button" data-act="r4-chip" data-arg="' + x[0] + '" aria-pressed="' + (cur === x[0]) + '">' + x[1] + ' <span class="r4n">' + n + '</span></button>';
  }).join('');
  if (f.k === 'phone') h += '<button class="chip" type="button" data-act="r4-filters">More ▾</button>';
  return '<div class="chips" role="group" aria-label="Filter">' + h + '</div>';
}
function activeChips(f) {
  var fl = fl4(f), a = [];
  fl.cats.forEach(function (c) { a.push(['cat:' + c, c]); }); fl.sil.forEach(function (c) { a.push(['sil:' + c, c]); });
  if (fl.how !== 'both') a.push(['how', fl.how === 'type' ? 'I type the price' : 'Worked out from the weight']); if (fl.nophoto) a.push(['nophoto', 'Has no photo']);
  return a.length ? '<div class="r4act" role="group" aria-label="Active filters">' + a.map(function (x) { return '<button class="chip r4rm" type="button" data-act="r4-rmflt" data-arg="' + esc(x[0]) + '" aria-label="Remove filter ' + esc(x[1]) + '">' + esc(x[1]) + ' ' + ic('close') + '</button>'; }).join('') + '</div>' : '';
}
var photoTile = function (p) { return p.photo ? thumb(p) : '<span class="thumb nophoto" aria-hidden="true">No photo</span>'; };
function detail4(p) {
  var st = ds(p), out = [];
  if (p.status === 'archived') return '<span class="r4d">Archived ' + (p.archAt || '12 Dec') + ' by Asha</span>';
  if (p.pend != null && S.role !== 'editor') out.push('<span class="pend" data-pend="price"><span class="price">' + money(p.pend) + '</span> waiting for Asha</span>');
  if (p.status === 'draft') { var m = miss(p).map(function (x) { return x[0]; }); out.push('<span class="r4d">' + (m.length ? 'Missing: ' + m.slice(0, 2).join(', ') : 'Ready to publish') + '</span>'); }
  if (p.status === 'problem' || (st === 'problem' && p.code === 'GFT-0004')) out.push('<span class="r4d">Sent back</span>');
  return out.join('');
}
function priceCell(p, phone) {
  var n = priceTxt(p, false), os = offerSt(p), a = pnums(p), isRange = a.length > 1 && Math.min.apply(null, a) !== Math.max.apply(null, a);
  if (os === 'running') return '<span class="price r4now">' + priceTxt(p, true) + '</span>' + (isRange || priceTxt(p, true) === n ? '' : ' <s class="was">' + n + '</s>') + (phone ? '' : '<span class="r4off">' + (isRange ? 'On offer, ' + esc(offText(p)) : esc(offText(p))) + '</span>');
  return '<span class="price">' + n + '</span>' + (os === 'upcoming' && !phone ? '<span class="r4off">' + esc(offText(p)) + '</span>' : '');
}
var stockTxt = function (p, phone) { return p.mode === 'each' ? plural(p.stock, 'piece', 'pieces') : p.stock <= 2 ? '<span class="low' + (phone ? '' : ' low-n') + '">' + p.stock + (phone ? ' left' : ' low') + '</span>' : (phone ? p.stock + ' pcs' : String(p.stock)); };
function tickBox(on) { return '<span class="r4box' + (on ? ' on' : '') + '" aria-hidden="true">' + (on ? ic('check') : '') + '</span>'; }
function prow4(f, p) {
  var sel = f.screen.selMode, on = !!R4S.ticks[p.code], os = p.status === 'archived' ? '' : offerSt(p), line = detail4(p);
  var offLine = os && (!p.pend || S.role === 'editor') ? '<span class="r4d">' + esc(offText(p)) + '</span>' : '';
  var inner = (sel ? tickBox(on) : '') + photoTile(p) + '<span class="mid"><span class="nm">' + esc(p.name) + '</span><span class="meta"><span class="mono">' + esc(p.code) + '</span>' + (p.status === 'archived' ? '' : stamp(ds(p))) + '</span>' + line + offLine + '</span><span class="end">' + priceCell(p, true) + '<span>' + stockTxt(p, true) + '</span></span>';
  var cls = 'prow' + (p.status === 'archived' ? ' arch' : '') + (f.screen.hl === p.code ? ' is-sel' : '');
  return sel ? '<button class="' + cls + '" type="button" role="checkbox" aria-checked="' + on + '" aria-label="Tick ' + esc(shortName(p)) + ', ' + esc(p.code) + '" data-act="r4-tick" data-arg="' + esc(p.code) + '">' + inner + '</button>'
    : '<button class="' + cls + '" type="button" data-act="product" data-arg="' + esc(p.code) + '">' + inner + '</button>';
}
function trow4(f, p) {
  var sel = f.screen.selMode, on = !!R4S.ticks[p.code], os = p.status === 'archived' ? '' : offerSt(p);
  return '<tr class="' + (f.screen.hl === p.code ? 'is-sel' : '') + (p.status === 'archived' ? ' arch' : '') + '">' + (sel ? '<td class="tk"><button class="r4tkb" type="button" role="checkbox" aria-checked="' + on + '" aria-label="Tick ' + esc(shortName(p)) + ', ' + esc(p.code) + '" data-act="r4-tick" data-arg="' + esc(p.code) + '">' + tickBox(on) + '</button></td>' : '') +
    '<td class="ph">' + photoTile(p) + '</td><td class="pn"><button class="cell r4name" type="button" data-act="product" data-arg="' + esc(p.code) + '"><span class="nmc"><span class="nm">' + esc(p.name) + '</span><span class="sub2"><span class="mono">' + esc(p.code) + '</span> · ' + esc(p.cat) + '</span></span></button></td>' +
    '<td>' + (p.status === 'archived' ? detail4(p) : stamp(ds(p)) + detail4(p)) + '</td><td class="num-r">' + priceCell(p, false) + '</td><td class="num-r">' + stockTxt(p, false) + '</td><td class="chg">' + esc(p.chgAt || '') + ' ' + (p.chgBy ? '<span class="r4by">' + p.chgBy + '</span>' : '') + '</td></tr>';
}
function emptyList(f, q, c) {
  if (S.brandNew) return '<p class="empty">No products yet.</p><button class="btn primary" type="button" data-act="add">' + ic('plus') + 'Add product</button>';
  if (q) {
    var arch = S.products.filter(function (p) { return p.status === 'archived' && rank(p, q) < 9; }), codey = /^[A-Za-z]{2,5}-\d{1,6}$/.test(q), out = '';
    out += '<p class="empty" data-empty="nomatch">' + (codey ? 'No product with code ' + esc(q.toUpperCase()) + '.' : 'Nothing matches “' + esc(q) + '”.') + '</p><div class="btn-row">';
    if (arch.length && chipOf(f) !== 'archived') out += '<p class="r4arch">' + plural(arch.length, 'archived product matches.', 'archived products match.') + ' <button class="link" type="button" data-act="r4-showarch">Show ' + (arch.length === 1 ? 'it' : 'them') + '.</button></p>';
    out += '<button class="btn" type="button" data-act="r4-clearq">Clear search</button>' + (codey ? '<button class="btn primary" type="button" data-act="r4-addit" data-arg="' + esc(q.toUpperCase()) + '">Add it</button>' : '') + '</div>';
    return out;
  }
  return '<p class="empty" data-empty="nomatch">Nothing matches.</p><button class="btn" type="button" data-act="r4-fclear">Clear filters</button>';
}
R4.list = function (f) {
  var s = f.screen, comp = f.k === 'computer', c = counts4(), phone = !comp, sel = !!s.selMode && canSelect(), q = cleanQ(s.pq);
  s.shown = s.shown || 50; if (!canSelect()) s.selMode = false;
  var head = pageH('Products');
  if (f.loading || R3S.showLoading || R4S.skel) return { body: head + skeleton() + '<p class="reason r4still" hidden>Still loading…</p>' };
  if (R4S.listFail) return { body: head + '<div class="r4err" role="alert"><p>Could not load products.</p><button class="btn" type="button" data-act="r4-retry">Try again</button></div>' };
  var all = listFor(f), n = all.length, shown = all.slice(0, s.shown), body;
  var scanBtn = '<button class="btn" type="button" data-future="scan" data-act="scan">' + ic('scan') + 'Scan</button>';
  var net = isOff4() ? '<div class="netband">Offline. Showing the list from 10:42.' + (q ? ' Search filters only the loaded rows.' : '') + '</div>' : '';
  var cnt = (R4S.countsLoad ? '–' : n) + ' ' + (chipOf(f) === 'live' ? 'live' : chipOf(f) === 'archived' ? 'archived' : n === 1 ? 'product' : 'products') + ' · ' + esc(sortName(f));
  var sum = '<div class="r4sum">' + (phone ? '<button class="r4line r4linebtn" type="button" data-act="r4-sortopen" data-r4count aria-label="Sort. ' + cnt + '">' + cnt + ' ▾</button>' + (canSelect() ? '<button class="btn" type="button" data-act="r4-select"' + (isOff4() ? ' aria-disabled="true"' : '') + '>' + (sel ? 'Done' : 'Select') + '</button>' : '') : '<span class="r4line" data-r4count>' + cnt + '</span>') + '</div>';
  var top;
  if (phone) top = '<div class="sticky r4top"><div class="r4find"><label class="sr" for="pq-phone">Search name or code</label><input id="pq-phone" class="field" data-keep="pq" placeholder="Search name or code" autocomplete="off" value="' + esc(s.pq || '') + '">' + scanBtn + '</div>' + chipRow(f, c) + sum + '</div>';
  else top = '<div class="r4top">' + chipRow(f, c) + '<div class="r4tools"><button class="btn" type="button" data-act="r4-filters">Filters' + (activeN(f) ? ' (' + activeN(f) + ')' : '') + '</button><button class="btn" type="button" data-act="r4-sortopen">Sort: ' + esc(sortName(f)) + ' ▾</button>' + (canSelect() ? '<button class="btn" type="button" data-act="r4-select"' + (isOff4() ? ' aria-disabled="true"' : '') + '>' + (sel ? 'Done' : 'Select') + '</button>' : '') + '<span class="grow"></span>' + sum + '</div></div>';
  var selbar = '';
  if (sel) {
    var hidden = Object.keys(R4S.ticks).filter(function (k) { return all.every(function (p) { return p.code !== k; }); }).length;
    var allShown = shown.length && shown.every(function (p) { return R4S.ticks[p.code]; });
    selbar = '<div class="r4selbar" role="status"><span><strong>' + tickN() + ' ticked</strong>' + (hidden ? ' · ' + hidden + ' ticked ' + (hidden === 1 ? 'is' : 'are') + ' hidden by the filters' : '') + '</span>' +
      (phone ? '<button class="btn" type="button" data-act="r4-tickall">Tick all shown</button>' : '') +
      (allShown && n > shown.length ? '<span class="r4tm">All ' + shown.length + ' shown are ticked. <button class="link" type="button" data-act="r4-tickmatch">Tick all ' + n + ' that match</button></span>' : '') + '</div>';
  }
  if (!n) body = emptyList(f, q, c);
  else if (phone) body = '<div class="list" id="plist-phone">' + shown.map(function (p) { return prow4(f, p); }).join('') + '</div>';
  else {
    var allOn = shown.length && shown.every(function (p) { return R4S.ticks[p.code]; });
    body = '<table id="plist-computer"><thead><tr>' + (sel ? '<th scope="col" class="tk"><button class="r4tkb" type="button" role="checkbox" aria-checked="' + !!allOn + '" aria-label="Tick all shown" data-act="r4-tickall">' + tickBox(allOn) + '</button></th>' : '') + '<th scope="col" class="ph"><span class="sr">Photo</span></th><th scope="col">Product</th><th scope="col">State</th><th scope="col" class="num-r">Price</th><th scope="col" class="num-r">Stock</th><th scope="col">Changed</th></tr></thead><tbody>' + shown.map(function (p) { return trow4(f, p); }).join('') + '</tbody></table>';
  }
  var pager = '';
  if (n > shown.length) pager = '<div class="r4pager"><span class="reason">' + shown.length + ' of ' + n + ' shown</span><button class="btn" type="button" data-act="r4-more50">Show 50 more</button>' + (s.moreFailed ? '<p class="err" role="alert">Could not load more. <button class="link" type="button" data-act="r4-more50">Try again</button></p>' : '') + '</div>';
  else if (n > 50) pager = '<div class="r4pager"><span class="reason">All ' + n + ' shown</span></div>';
  var bar = '';
  if (sel) {
    var off = isOff4(), nt = tickN();
    bar = '<div class="actionbar r4bulk" role="group" aria-label="Ticked products"><span class="r4cnt"><strong>' + nt + ' ticked</strong>' + (off ? '<span class="reason"> Needs a connection</span>' : '') + '</span><button class="btn primary" type="button" data-act="r4-bulkprice"' + (!nt || off ? ' aria-disabled="true"' : '') + '>Change prices</button><button class="btn" type="button" data-act="r4-bulkoffer"' + (!nt || off ? ' aria-disabled="true"' : '') + '>Put on offer</button><button class="icon-btn" type="button" data-act="r4-bulkmore" aria-label="More for ticked products">' + ic('more') + '</button></div>';
  }
  var ro = S.role === 'editor' ? '' : '';
  return { body: head + net + top + activeChips(f) + selbar + body + pager + ro, bar: bar };
};
function activeN(f) { var fl = fl4(f); return fl.cats.length + fl.sil.length + (fl.how !== 'both' ? 1 : 0) + (fl.nophoto ? 1 : 0); }

/* ---------- Prices: shared row helpers ---------- */
var BIG = 0.15;
function rcOf(f) { var s = f.screen; if (!s.rc) { s.rc = { step: 1, in: {}, prop: {}, t: {}, k: {}, cap: {}, chip: 'all', cat: '', q: '', skipped: null, ready: false }; } return s.rc; }
function mnOf(f) { var s = f.screen; if (!s.mn) s.mn = { cat: '', q: '', dir: 'raise', unit: 'pct', amt: '', typed: {}, tick: {}, from: null, cap: {} }; return s.mn; }
function ratesFor(f) { var rc = rcOf(f), o = {}; SILV4.forEach(function (s) { o[s] = S.role === 'manager' && rc.prop[s] != null ? rc.prop[s] : rt4(s).now; }); return o; }
function workedRows() { var out = []; S.products.forEach(function (p) { if (!p.calc || p.status === 'archived' || (S.brandNew && !p.added)) return; rowsOfP(p).forEach(function (x) { out.push(x); }); }); return out; }
function typedRows() { var out = []; S.products.forEach(function (p) { if (p.calc || p.status === 'archived' || (S.brandNew && !p.added) || p.mode === 'each') return; rowsOfP(p).forEach(function (x) { if (x.r.price != null) out.push(x); }); }); return out; }
function reviewRows(rates) {
  var all = workedRows(), changed = {}, rows = [];
  all.forEach(function (x) {
    var r = x.r, sil = x.p.silver; if (r.noWt || r.wt === '' || !(+r.wt > 0)) return;
    var w = worked(+r.wt, sil, x.p.cat, rates[sil]); if (!r.hand && w.pays !== r.price) changed[sil] = 1;
  });
  all.forEach(function (x) {
    var r = x.r, sil = x.p.silver, row = { key: x.key, p: x.p, i: x.i, r: r, silver: sil, name: shortName(x.p), size: x.p.sizes.length > 1 || r.n !== 'One size' ? 'size ' + r.n : '', now: r.price, hand: r.hand || null, pendv: r.pend, cant: null, neu: null, w: null };
    if (r.noWt || r.wt === '' || !(+r.wt > 0)) { row.cant = 'No weight'; if (changed[sil]) rows.push(row); return; }
    row.w = worked(+r.wt, sil, x.p.cat, rates[sil]); row.neu = row.w.pays;
    if (row.hand || row.pendv != null) { if (changed[sil]) rows.push(row); return; }
    if (row.neu !== row.now) rows.push(row);
  });
  return rows;
}
var outOfDate = function () { return reviewRows(ratesFor({ screen: { rc: { prop: {} } } })).filter(function (r) { return !r.hand && !r.cant && r.pendv == null; }).length; };
var tickDefault = function (row) { return !row.hand && !row.cant && row.pendv == null; };
var isTicked = function (rc, row) { return row.cant ? false : rc.t[row.key] != null ? rc.t[row.key] : tickDefault(row); };
function keepNew(row) { var rnd = rndR(row.hand.price, ROUND); return R4S.gst ? Math.round(rnd + Math.round(rnd * gstR()) / 100) : rnd; }
function rowNew(rc, row) { return row.hand && (rc.k[row.key] || 'keep') === 'keep' ? keepNew(row) : row.neu; }
function capture(rc, rows) { rc.cap = {}; rows.forEach(function (r) { rc.cap[r.key] = { ver: r.r.rv || 0, seen: r.now }; }); }
function pickRows(f) {
  var rc = rcOf(f), rows = reviewRows(ratesFor(f));
  if (rc.cat) rows = rows.filter(function (r) { return r.p.cat === rc.cat; }); if (rc.q) { var u = rc.q.toUpperCase(); rows = rows.filter(function (r) { return r.p.name.toUpperCase().indexOf(u) > -1 || r.p.code.indexOf(u) > -1; }); }
  return rows;
}
function rowName(row) { return esc(row.name) + (row.size ? ', ' + esc(row.size) : ''); }
var pcOf = function (row, nv) { return Math.abs(nv - row.now) / (row.now || 1); };

/* ---------- Prices screen ---------- */
var PARTS = [['rate', 'Rate change'], ['many', 'Change many'], ['offers', 'Offers']];
function stepBar4(cur) {
  var names = ['Rate', 'Check', S.role === 'manager' ? 'Send' : 'Publish'];
  return '<nav class="stepbar s3" aria-label="Steps"><ol>' + names.map(function (nm, i) { var d = cur > i + 1;
    return '<li><button class="stp' + (cur === i + 1 ? ' is-cur' : '') + (d ? ' is-done' : '') + '" type="button" data-act="r4-step" data-arg="' + (i + 1) + '"' + (cur === i + 1 ? ' aria-current="step"' : '') + '><span class="sn">' + (d ? ic('check') : i + 1) + '</span><span class="sl">' + nm + '</span>' + (d ? '<span class="sr">, done</span>' : '') + '</button></li>'; }).join('') + '</ol></nav>';
}
R4.prices = function (f) {
  var s = f.screen, part = s.part || (s.part = 'rate'), head = pageH('Prices'), mgr = S.role === 'manager';
  if (S.role === 'editor') return { body: head + '<div class="r4err"><p><strong>Refused.</strong> You cannot open Prices. Ask Asha or Ravi.</p><button class="btn" type="button" data-act="nav" data-arg="products">Go to Products</button></div>' };
  var seg = '<div class="seg4" role="group" aria-label="Prices">' + PARTS.map(function (x) { return '<button class="chip" type="button" data-act="r4-part" data-arg="' + x[0] + '" aria-pressed="' + (part === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
  var net = isOff4() ? '<div class="netband"><strong>Offline.</strong> Your rows are kept on this device.</div>' : '';
  var r;
  if (R3S.showLoading) r = { body: skeleton() };
  else if (part === 'rate') r = rateHTML(f); else if (part === 'many') r = manyHTML(f); else r = offersHTML(f);
  return { body: head + seg + net + r.body, bar: r.bar };
};
function rateHTML(f) {
  var rc = rcOf(f), mgr = S.role === 'manager', comp = f.k === 'computer';
  if (R3S.noSilver) return { body: '<p class="empty">No silver types yet.</p><p>Add one in <button class="link" type="button" data-act="go" data-arg="cats|">Categories and charges</button>.</p>' };
  if (!rc.ready) { rc.ready = true; var od = outOfDate(); if (od) { rc.step = 2; rc.auto = od; capture(rc, reviewRows(ratesFor(f))); } }
  var step = rc.step;
  var bar = stepBar4(step);
  if (step === 1) {
    var used = {}; workedRows().forEach(function (x) { if (!x.r.hand && !x.r.noWt) used[x.p.silver] = (used[x.p.silver] || 0) + 1; });
    var typed = 0, aff = 0;
    var rows = SILV4.map(function (sl, i) {
      var cur = rt4(sl), n = used[sl] || 0, v = rc.in[sl], num = v === '' || v == null ? null : Number(v), rb = '', big = '';
      if (num != null && !isNaN(num) && num > 0 && n) { typed++; aff += n; var d = num - cur.now, pc = Math.round(Math.abs(d) / cur.now * 100); rb = d === 0 ? 'No change' : (d > 0 ? '+' : '−') + '₹' + Math.abs(d) + ', ' + pc + '% ' + (d > 0 ? 'more' : 'less'); if (Math.abs(d) / cur.now > BIG) big = 'Big change. Check it.'; }
      if (!n) return '<div class="r4rate off"><div class="rs"><strong>' + sl + '</strong><span class="reason">Not used yet</span></div></div>';
      return '<div class="r4rate"><div class="rs"><strong>' + sl + '</strong><span class="reason">Rate now <span class="price">' + money(cur.now) + '</span> (since ' + cur.since + ')</span></div><label class="rn">New rate, ₹ per gram<span class="pre"><span>₹</span><input class="field price" inputmode="decimal" data-fid="r4-rate-' + i + '" data-r4="rate" data-arg="' + sl + '" value="' + esc(v == null ? '' : v) + '"' + (isOff4() ? '' : '') + '></span></label><div class="ru"><span class="reason">Uses ' + plural(n, 'price', 'prices') + '</span><span class="r4rb" data-rb="' + i + '">' + rb + '</span>' + (big ? '<span class="err r4big">' + big + '</span>' : '') + '</div></div>';
    }).join('');
    var intro = '<p class="sub r4intro">Type only the rates that changed. No price changes until step 3.</p>';
    var nextL = aff ? 'Next: check ' + plural(aff, 'price', 'prices') : 'Next: check prices', why = typed ? plural(typed, 'rate', 'rates') + ' typed · ' + plural(aff, 'price', 'prices') + ' to check' : 'Type a new rate to go on.';
    return { body: bar + intro + '<div class="r4rates">' + rows + '</div>' + (mgr ? '<p class="sub">Your rate is not saved. It goes to Asha together with the prices it changes, as one request.</p>' : ''), bar: '<div class="actionbar"><span class="reason" role="status">' + esc(why) + '</span><button class="btn primary" type="button" data-act="r4-next1"' + (typed ? '' : ' aria-disabled="true"') + '>' + nextL + '</button></div>' };
  }
  var rates = ratesFor(f), rowsAll = pickRows(f), full = reviewRows(rates);
  if (R4S.reviewFail) return { body: bar + '<div class="r4err" role="alert"><p>Could not load the review.</p><button class="btn" type="button" data-act="r4-reviewretry">Try again</button></div><p class="sub">Change many and Offers still work.</p>' };
  if (step === 2 || step === 3) {
    var chip = rc.chip, up = full.filter(function (r) { return !r.hand && !r.cant && r.pendv == null && r.neu > r.now; }).length, dn = full.filter(function (r) { return !r.hand && !r.cant && r.pendv == null && r.neu < r.now; }).length, hd = full.filter(function (r) { return r.hand; }).length, ct = full.filter(function (r) { return r.cant; }).length, wt = full.filter(function (r) { return r.pendv != null; }).length;
    var chips = [['all', 'All', full.length], ['up', 'Going up', up], ['down', 'Going down', dn], ['hand', 'Typed by hand', hd], ['wait', 'Waiting', wt], ['cant', 'Can\'t work out', ct]].filter(function (x) { return x[0] === 'all' || x[2] > 0 || chip === x[0]; });
    if (rc.skipped) chips.push(['stale', 'Changed meanwhile', rc.skipped.length]);
    var list = rowsAll.filter(function (r) { if (chip === 'up') return !r.hand && !r.cant && r.pendv == null && r.neu > r.now; if (chip === 'down') return !r.hand && !r.cant && r.pendv == null && r.neu < r.now; if (chip === 'hand') return !!r.hand; if (chip === 'wait') return r.pendv != null; if (chip === 'cant') return !!r.cant; if (chip === 'stale') return rc.skipped && rc.skipped.indexOf(r.key) > -1; if (chip === 'big') return !r.hand && !r.cant && pcOf(r, r.neu) > BIG; return true; });
    var cats = []; full.forEach(function (r) { if (cats.indexOf(r.p.cat) < 0) cats.push(r.p.cat); });
    var tools = '<div class="r4filt"><label class="sr" for="r4-cat-' + f.k + '">Category</label><select class="field" id="r4-cat-' + f.k + '" data-r4="rcat"><option value="">All categories</option>' + cats.map(function (c) { return '<option' + (c === rc.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select><label class="sr" for="r4-q-' + f.k + '">Search</label><input class="field" id="r4-q-' + f.k + '" data-fid="r4-rq" data-r4="rq" placeholder="Search name or code" value="' + esc(rc.q) + '"></div>';
    var chipH = '<div class="chips" role="group" aria-label="Show">' + chips.map(function (x) { return '<button class="chip" type="button" data-act="r4-rchip" data-arg="' + x[0] + '" aria-pressed="' + (chip === x[0]) + '">' + x[1] + ' <span class="r4n">' + x[2] + '</span></button>'; }).join('') + '</div>';
    var auto = rc.auto ? '<p class="r4auto">' + plural(rc.auto, 'price no longer matches', 'prices no longer match') + ' your settings.</p>' : '';
    var ticked = full.filter(function (r) { return isTicked(rc, r); }), nu = ticked.map(function (r) { return rowNew(rc, r) - r.now; }), nz = nu.filter(function (x) { return x !== 0; }).map(Math.abs), lo = nz.length ? Math.min.apply(null, nz) : 0, hi = Math.max.apply(null, nu.map(Math.abs).concat([0]));
    var rowsH = list.length ? list.map(function (r) { return rrow4(f, rc, r, comp); }).join('') : '<p class="empty">' + (full.length ? 'Nothing here.' : 'Every price matches. Nothing to check.') + '</p>';
    var head = comp ? '<div class="r4row r4hd" aria-hidden="true"><span></span><span>Product</span><span class="num-r">Now</span><span class="num-r">New</span><span>Difference</span><span></span></div>' : '';
    var foot = '<div class="actionbar r4foot"><span class="reason" role="status" data-r4tickline>' + ticked.length + ' ticked' + (ticked.length && hi ? ' · ' + fmtRange(lo, hi, nu) : '') + '</span><button class="btn primary" type="button" data-act="r4-pubopen"' + (ticked.length && !isOff4() ? '' : ' aria-disabled="true"') + '>' + (S.role === 'manager' ? 'Next: send for approval' : 'Next: publish') + '</button></div>';
    return { body: bar + auto + tools + chipH + '<div class="r4list" id="r4list">' + head + rowsH + '</div>', bar: foot };
  }
  return { body: bar };
}
function fmtRange(lo, hi, nu) { var up = nu.some(function (x) { return x > 0; }), dn = nu.some(function (x) { return x < 0; }); return '₹' + lo + ' to ₹' + hi + (up && dn ? ' change' : up ? ' more' : ' less'); }
function rrow4(f, rc, r, comp) {
  var on = isTicked(rc, r), nv = r.cant ? null : rowNew(rc, r), diff = nv == null ? null : nv - r.now, lab = 'Tick ' + shortName(r.p) + (r.size ? ', ' + r.size : '');
  var note = '', ctl = '';
  if (r.cant) note = '<span class="r4d">' + r.cant + '. The price stays ' + money(r.now) + '.</span>';
  if (r.hand) { var k = rc.k[r.key] || 'keep'; note = '<span class="r4flag">Typed by hand</span>'; ctl = '<span class="r4kseg" role="group" aria-label="Typed by hand: choose"><button class="chip" type="button" data-act="r4-hand" data-arg="' + r.key + '|keep" aria-pressed="' + (k === 'keep') + '">Keep my price</button><button class="chip" type="button" data-act="r4-hand" data-arg="' + r.key + '|use" aria-pressed="' + (k === 'use') + '">Use worked-out price</button></span>'; }
  if (r.pendv != null) note += '<span class="pend"><span class="price">' + money(r.pendv) + '</span> waiting for Asha</span>';
  var stale = rc.skipped && rc.skipped.indexOf(r.key) > -1 ? '<span class="r4flag">Changed meanwhile</span>' : '';
  var mv = r.cant ? '<span class="num-r price r4c-now" data-now="' + r.now + '">' + money(r.now) + '</span><span class="num-r r4c-new">–</span><span class="r4c-d"></span>' : '<span class="num-r price r4c-now" data-now="' + r.now + '">' + money(r.now) + '</span><span class="num-r price r4c-new" data-new="' + nv + '">' + money(nv) + '</span><span class="r4c-d r4diff" data-diff="' + diff + '">' + fmtDiff(diff) + '</span>';
  var tickB = r.cant ? '<span class="r4tkb off" aria-hidden="true">' + tickBox(false) + '</span>' : '<button class="r4tkb" type="button" role="checkbox" aria-checked="' + on + '" aria-label="' + esc(lab) + '" data-act="r4-rt" data-arg="' + r.key + '">' + tickBox(on) + '</button>';
  if (!comp) return '<div class="r4row" data-key="' + r.key + '">' + tickB + '<div class="mid"><span class="nm">' + rowName(r) + '</span><span class="r4mv">' + (r.cant ? '<span class="price">' + money(r.now) + '</span>' : '<span class="price">' + money(r.now) + '</span> → <span class="price" data-new="' + nv + '">' + money(nv) + '</span> <span class="r4diff">' + fmtDiff(diff) + '</span>') + '</span>' + note + stale + ctl + '</div><button class="link r4why" type="button" data-act="r4-why" data-arg="' + r.key + '" aria-label="Why? ' + esc(shortName(r.p)) + (r.size ? ', ' + r.size : '') + '">why?</button></div>';
  return '<div class="r4row" data-key="' + r.key + '">' + tickB + '<div class="mid"><span class="nm">' + rowName(r) + '</span><span class="sub2"><span class="mono">' + esc(r.p.code) + '</span></span>' + note + stale + ctl + '</div>' + mv + '<button class="link r4why" type="button" data-act="r4-why" data-arg="' + r.key + '" aria-label="Why? ' + esc(shortName(r.p)) + (r.size ? ', ' + r.size : '') + '">why?</button></div>';
}

/* ----- Change many ("I type the price" products) ----- */
function manyCalc(mn, x) {
  var t = mn.typed[x.key], base = x.r.price, amt = Number(mn.amt), out = { key: x.key, x: x, now: base, neu: null, typed: false, err: '' };
  if (t != null && t !== '') { out.neu = Number(String(t).replace(/[^\d]/g, '')); out.typed = true; }
  else if (mn.tick[x.key] && amt > 0) { var v = mn.unit === 'pct' ? base * (1 + (mn.dir === 'raise' ? 1 : -1) * amt / 100) : base + (mn.dir === 'raise' ? 1 : -1) * amt; out.neu = mn.unit === 'pct' ? rndR(v, ROUND_T) : Math.round(v); }
  if (out.neu != null) { if (out.neu <= 0) out.err = 'price would be ₹0 or less'; else if (out.neu > 1000000) out.err = 'price is over the limit'; else if (out.neu === base) out.neu = null; }
  return out;
}
function manyRows(f) {
  var mn = mnOf(f), rows = typedRows();
  if (mn.cat) rows = rows.filter(function (x) { return x.p.cat === mn.cat; }); if (mn.q) { var u = mn.q.toUpperCase(); rows = rows.filter(function (x) { return x.p.name.toUpperCase().indexOf(u) > -1 || x.p.code.indexOf(u) > -1; }); }
  return rows;
}
function manyHTML(f) {
  var mn = mnOf(f), comp = f.k === 'computer', all = typedRows(), rows = manyRows(f), calc = rows.map(function (x) { return manyCalc(mn, x); });
  var cats = []; all.forEach(function (x) { if (cats.indexOf(x.p.cat) < 0) cats.push(x.p.cat); });
  var tickedAll = Object.keys(mn.tick).filter(function (k) { return mn.tick[k]; }), calcAll = all.map(function (x) { return manyCalc(mn, x); });
  var good = calcAll.filter(function (c) { return c.neu != null && !c.err; }), bad = calcAll.filter(function (c) { return c.err; }), nt = calcAll.filter(function (c) { return c.typed; }).length;
  var first = good.filter(function (c) { return !c.typed; })[0], amt = Number(mn.amt), nTick = tickedAll.length;
  var rb = amt > 0 && first ? (mn.dir === 'raise' ? 'Raise ' : 'Lower ') + plural(nTick, 'price', 'prices') + ' by ' + (mn.unit === 'pct' ? amt + '%' : '₹' + amt) + ': ' + money(first.now) + ' → ' + money(first.neu) + (mn.unit === 'pct' ? (R4S.up ? ' (rounded up to the next ₹' : ' (rounded to nearest ₹') + ROUND_T + ')' : '') : amt > 0 ? 'Tick the prices to change.' : '';
  var from = mn.from ? '<p class="r4from">From Products: ' + plural(mn.from.products, 'product', 'products') + ', ' + plural(mn.from.rows, 'price', 'prices') + '.' + (mn.from.skipped ? ' ' + plural(mn.from.skipped, 'works out its price from the weight.', 'work out their price from the weight.') + ' Change ' + (mn.from.skipped === 1 ? 'its rate' : 'their rate') + ' in Rate change.' : '') + '</p>' : '';
  var ctl = '<div class="r4amt"><div class="r4seg" role="group" aria-label="Raise or lower"><button class="chip" type="button" data-act="r4-dir" data-arg="raise" aria-pressed="' + (mn.dir === 'raise') + '">Raise</button><button class="chip" type="button" data-act="r4-dir" data-arg="lower" aria-pressed="' + (mn.dir === 'lower') + '">Lower</button></div><label class="sr" for="r4-amt-' + f.k + '">Amount</label><input class="field price r4amtf" id="r4-amt-' + f.k + '" inputmode="decimal" data-fid="r4-amt" data-r4="amt" placeholder="Amount" value="' + esc(mn.amt) + '"><div class="r4seg" role="group" aria-label="Rupees or percent"><button class="chip" type="button" data-act="r4-unit" data-arg="rs" aria-pressed="' + (mn.unit === 'rs') + '">₹</button><button class="chip" type="button" data-act="r4-unit" data-arg="pct" aria-pressed="' + (mn.unit === 'pct') + '">%</button></div></div><p class="r4rb2" role="status" data-readback>' + esc(rb) + '</p>';
  var tools = '<div class="r4filt"><label class="sr" for="r4-mcat-' + f.k + '">Category</label><select class="field" id="r4-mcat-' + f.k + '" data-r4="mcat"><option value="">All categories</option>' + cats.map(function (c) { return '<option' + (c === mn.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select><label class="sr" for="r4-mq-' + f.k + '">Search</label><input class="field" id="r4-mq-' + f.k + '" data-fid="r4-mq" data-r4="mq" placeholder="Search name or code" value="' + esc(mn.q) + '"><button class="btn" type="button" data-act="r4-mtall">Tick all shown</button></div>';
  var head = comp ? '<div class="r4row r4hd" aria-hidden="true"><span></span><span>Product</span><span class="num-r">Now</span><span class="num-r">New</span><span>Difference</span><span></span></div>' : '';
  var list = rows.length ? calc.map(function (c) { return mrow4(f, mn, c, comp); }).join('') : '<p class="empty">No "I type the price" products here.</p>';
  var skipTxt = bad.length ? '<p class="err r4left">' + plural(bad.length, 'is', 'are') + ' left out: ' + bad[0].err + '.</p>' : '';
  var n = good.length, off = isOff4();
  var foot = '<div class="actionbar r4foot"><span class="reason" data-r4tickline>' + nTick + ' ticked' + (nt ? ' · ' + nt + ' typed' : '') + (off ? ' · Needs a connection' : '') + '</span><button class="btn primary" type="button" data-act="r4-review"' + (n && !off ? '' : ' aria-disabled="true"') + '>Review ' + plural(n, 'price', 'prices') + '</button></div>';
  return { body: '<p class="sub r4intro">Only "I type the price" products are here. The silver rate never changes them.</p>' + from + ctl + tools + skipTxt + '<div class="r4list" id="r4list">' + head + list + '</div>', bar: foot };
}
function mrow4(f, mn, c, comp) {
  var x = c.x, on = !!mn.tick[c.key], lab = 'Tick ' + shortName(x.p) + (x.p.sizes.length > 1 || x.r.n !== 'One size' ? ', size ' + x.r.n : '');
  var tk = '<button class="r4tkb" type="button" role="checkbox" aria-checked="' + on + '" aria-label="' + esc(lab) + '" data-act="r4-mt" data-arg="' + c.key + '">' + tickBox(on) + '</button>';
  var nm = esc(shortName(x.p)) + (x.p.sizes.length > 1 || x.r.n !== 'One size' ? ', size ' + esc(x.r.n) : '');
  var ty = '<label class="sr" for="r4-ty-' + f.k + '-' + c.key + '">New price for ' + esc(nm) + '</label><input class="field price r4ty" id="r4-ty-' + f.k + '-' + c.key + '" inputmode="numeric" data-fid="r4-ty-' + c.key + '" data-r4="typed" data-arg="' + c.key + '" placeholder="Type" value="' + esc(mn.typed[c.key] == null ? '' : mn.typed[c.key]) + '">';
  var nw = c.err ? '<span class="err">' + c.err + '</span>' : c.neu != null ? '<span class="price" data-new="' + c.neu + '">' + money(c.neu) + '</span>' + (c.typed ? ' <span class="r4flag">Typed</span>' : '') : '<span class="reason">–</span>';
  var df = c.neu != null && !c.err ? '<span class="r4diff">' + fmtDiff(c.neu - c.now) + '</span>' : '';
  if (!comp) return '<div class="r4row" data-key="' + c.key + '">' + tk + '<div class="mid"><span class="nm">' + nm + '</span><span class="r4mv"><span class="price">' + money(c.now) + '</span> → ' + nw + ' ' + df + '</span>' + ty + '</div><button class="link r4why" type="button" data-act="r4-mwhy" data-arg="' + c.key + '" aria-label="Why? ' + esc(nm) + '">why?</button></div>';
  return '<div class="r4row" data-key="' + c.key + '">' + tk + '<div class="mid"><span class="nm">' + nm + '</span><span class="sub2"><span class="mono">' + esc(x.p.code) + '</span></span></div><span class="num-r price">' + money(c.now) + '</span><span class="num-r">' + nw + '</span><span class="r4c-d">' + df + ty + '</span><button class="link r4why" type="button" data-act="r4-mwhy" data-arg="' + c.key + '" aria-label="Why? ' + esc(nm) + '">why?</button></div>';
}

/* ----- Offers part ----- */
function offerList() { return base4().filter(function (p) { return p.offer && p.status !== 'archived'; }); }
function offersHTML(f) {
  var s = f.screen, chip = s.ochip || 'running', all = offerList(), by = { running: [], upcoming: [], ended: [] };
  all.forEach(function (p) { var st = offerSt(p); if (st) by[st].push(p); });
  var chips = [['running', 'Running'], ['upcoming', 'Upcoming'], ['ended', 'Ended']];
  var h = '<div class="chips" role="group" aria-label="Offers">' + chips.map(function (x) { return '<button class="chip" type="button" data-act="r4-ochip" data-arg="' + x[0] + '" aria-pressed="' + (chip === x[0]) + '">' + x[1] + ' <span class="r4n">' + by[x[0]].length + '</span></button>'; }).join('') + '</div>';
  var rows = by[chip].map(function (p) {
    var o = p.offer, st = offerSt(p), word = st === 'running' ? 'Running' : st === 'upcoming' ? 'Starts ' + dl(o.from) : 'Ended ' + dl(o.to);
    return '<div class="r4orow"><div class="mid"><span class="nm">' + esc(p.name) + '</span><span class="sub2"><span class="mono">' + esc(p.code) + '</span> · ' + o.pct + '% off · ' + (o.to != null ? dl(o.from) + ' to ' + dl(o.to) : 'from ' + dl(o.from) + ', no end date') + '</span></div><span class="r4ost" data-st="' + st + '">' + word + '</span>' + (st === 'ended' ? '' : '<button class="btn" type="button" data-act="r4-endopen" data-arg="' + esc(p.code) + '" aria-label="End offer on ' + esc(shortName(p)) + '">End offer</button>') + '<button class="link r4why" type="button" data-act="r4-owhy" data-arg="' + esc(p.code) + '" aria-label="Why? ' + esc(shortName(p)) + '">why?</button></div>';
  }).join('');
  var body = '<p class="sub r4intro">Offers are a percent off every size and piece. Put products on offer from the Products list: tick them, then Put on offer.</p>' + h + (rows ? '<div class="list r4olist">' + rows + '</div>' : '<p class="empty">No ' + chip + ' offers.</p>') + (chip === 'ended' ? '<p class="reason">Ended offers leave this list after 30 days. They stay in History.</p>' : '');
  return { body: body, bar: '<div class="actionbar"><span class="reason">' + all.length + ' ' + (all.length === 1 ? 'offer' : 'offers') + '</span><button class="btn primary" type="button" data-act="go" data-arg="products|all">Pick products</button></div>' };
}

/* ---------- Approvals: one row for a whole batch ---------- */
function bLabel(b) {
  if (b.kind === 'offer') return b.who + ': offer on ' + plural(b.codes.length, 'product', 'products') + ', ' + b.pct + '% off';
  if (b.kind === 'end') return b.who + ': end the offer on ' + plural(b.codes.length, 'product', 'products');
  var up = b.rows.reduce(function (s, r) { return s + (r.neu - r.old); }, 0), base = b.rows.reduce(function (s, r) { return s + r.old; }, 0) || 1, pc = Math.round(Math.abs(up) / base * 100);
  return b.who + ': ' + plural(b.rows.length, 'price', 'prices') + ', ' + pc + '% ' + (up >= 0 ? 'more' : 'less');
}
R4.batchCount = function () { return S.brandNew || S.clear ? 0 : R4S.batches.filter(function (b) { return b.st === 'pending'; }).length; };
R4.batchToday = function () { var bs = R4S.batches.filter(function (b) { return b.st === 'pending'; }); return bs.length ? '<div class="list r4bt">' + bs.map(function (b) { return '<button class="req r4batch-link" type="button" data-act="nav" data-arg="approvals"><span class="nm">' + esc(bLabel(b)) + '</span><span class="who">' + b.who + ' · ' + b.at + '</span></button>'; }).join('') + '</div>' : ''; };
R4.batchHTML = function (role, only) {
  var bs = only ? R4S.batches.filter(only) : R4S.batches; if (!bs.length || S.brandNew) return '';
  if (role === 'manager') return '<div class="list r4bl">' + bs.map(function (b) { return '<div class="req"><div class="req-top"><span class="mid"><span class="nm">' + esc(bLabel(b).replace('Ravi: ', '')) + '</span>' + (b.rate ? '<span class="meta">' + esc(b.rate) + '</span>' : '') + '</span></div><span class="decided" data-d="' + (b.st === 'pending' ? 'wait' : b.st === 'approved' ? 'ok' : 'back') + '">' + ic(b.st === 'pending' ? 'wait' : b.st === 'approved' ? 'check' : 'ret') + (b.st === 'pending' ? 'Sent for approval · waiting for Asha' : b.st === 'approved' ? 'Approved' : 'Sent back') + '</span>' + (b.st === 'sent' ? '<p class="r5flag">Sent back: ' + esc(b.why || 'no reason given') + '</p>' : '') + '</div>'; }).join('') + '</div>';
  return '<div class="list r4bl">' + bs.map(function (b) {
    var n = b.rows ? b.rows.length : b.codes.length;
    return '<div class="req r4batch" data-batch="' + b.id + '"><div class="req-top"><span class="mid"><span class="nm">' + esc(bLabel(b)) + '</span>' + (b.rate ? '<span class="meta">' + esc(b.rate) + '</span>' : '') + '</span></div><span class="who">' + b.who + ' · ' + b.at + '</span>' +
      (b.st === 'pending' ? '<div class="btn-row"><button class="btn primary" type="button" data-act="r4-bok" data-arg="' + b.id + '">Approve all ' + n + '</button><button class="btn" type="button" data-act="r4-blook" data-arg="' + b.id + '">Look at each</button><button class="btn" type="button" data-act="r4-bback" data-arg="' + b.id + '"' + (isOff4() ? ' aria-disabled="true"' : '') + '>Send back</button></div>' : '<span class="decided" data-d="' + (b.st === 'approved' ? 'ok' : 'back') + '">' + ic(b.st === 'approved' ? 'check' : 'ret') + (b.st === 'approved' ? 'Approved by you · ' : 'Sent back · ') + S.now + (b.note ? '. ' + esc(b.note) : '') + '</span>') + '</div>';
  }).join('') + '</div>';
};

/* ---------- sheets ---------- */
function whyBody(row, kind, mn) {
  var p = row.p, r = row.r, h = '', w = row.w, o = p.offer && offerSt(p) !== 'ended' ? p.offer : null;
  var L = function (a, b, cls) { return '<div class="r4sr' + (cls ? ' ' + cls : '') + '"><span>' + a + '</span><span class="num-r price">' + b + '</span></div>'; };
  if (kind === 'cant') return '<p>There is no weight for ' + esc(row.size || 'this size') + '. Add it on the product page.</p><p class="sub">The price stays ' + money(row.now) + '.</p>';
  if (kind === 'offer') { var ofp = pnums(p), o2 = p.offer; return '<p>' + (p.calc ? 'Worked out from the weight: ' : 'You typed ') + money(row.now) + (ofp.length > 1 ? ' (lowest size)' : '') + '.</p><p>' + esc(offText(p)) + ', so customers ' + ({ upcoming: 'will pay ', ended: 'paid ' }[offerSt(p)] || 'pay ') + money(offP(p, row.now)) + '.</p><p class="sub">The offer is taken off every size and piece.</p>'; }
  if (kind === 'typed') { var cm = row.cm; return '<p>You typed ' + money(row.now) + (r.typedOn ? ' on ' + r.typedOn : ' on 3 Dec') + ' (Asha).</p>' + (cm ? '<p>' + cm + '</p>' : '') + (cm ? '<p class="sub">Rounded ' + rndW(ROUND_T) + '.</p>' : ''); }
  var fin = row.neu, eff = row.hand && (row.k || 'keep') === 'keep' ? keepNew(row) : fin;
  h += L('Silver&nbsp;&nbsp;' + w.w + ' g × ' + money(w.r) + ' a gram', m2(w.silv)) + L('Making&nbsp;&nbsp;' + money(w.mkRate) + ' a gram', m2(w.mk)) + L('Design', m2(w.des)) + L('Total', m2(w.tot), 'tot');
  h += L((R4S.up ? 'Rounded&nbsp;&nbsp;up to the next ₹' : 'Rounded&nbsp;&nbsp;to the nearest ₹') + ROUND, money(w.rnd), R4S.gst ? '' : 'fin" data-final="' + w.rnd);
  if (R4S.gst) h += L('GST ' + gstR() + '%', m2(w.gst)) + L('Customer pays', money(w.pays), 'fin" data-final="' + w.pays);
  h += '<p class="r4was">Was ' + money(row.now) + ' when silver was ' + money(r.pubRate || rt4(p.silver).prev) + ' a gram.</p>';
  if (row.hand) h += '<p class="r4hand">You typed ' + money(row.hand.price) + ' on ' + row.hand.on + ' (' + row.hand.by + '). Worked out now: ' + money(fin) + '. ' + ((row.k || 'keep') === 'keep' ? (keepNew(row) === row.hand.price ? 'Keep my price leaves ' + money(row.hand.price) + '.' : 'Keep my price is rounded ' + rndW(ROUND) + (R4S.gst ? ' with GST added' : '') + ', so it becomes ' + money(keepNew(row)) + '.') : 'Use worked-out price sets ' + money(fin) + '.') + '</p>';
  if (o) h += '<p class="r4off2">' + o.pct + '% off is taken from the new price, so the offer price becomes ' + money(offP(p, eff)) + '.</p>';
  return h;
}
function pubInfo(f, s) {
  var rc = rcOf(f), mn = mnOf(f), rows = [], hand = 0, wait = 0, offs = 0, up = 0, dn = 0, big = [];
  if (s.mode === 'rate') {
    var full = reviewRows(ratesFor(f));
    full.forEach(function (r) { var keep = r.hand && (rc.k[r.key] || 'keep') === 'keep'; if (!isTicked(rc, r)) { if (r.hand) hand++; return; } var nv = rowNew(rc, r); if (r.pendv != null) wait++; if (keep && nv === r.now) { hand++; return; } if (nv > r.now) up++; else if (nv < r.now) dn++; if (r.p.offer && offerSt(r.p) !== 'ended') offs++; if (pcOf(r, nv) > BIG) big.push(r.key); rows.push({ key: r.key, code: r.p.code, i: r.i, old: r.now, neu: nv, ver: (rc.cap[r.key] || { ver: r.r.rv || 0 }).ver, hand: !!r.hand, keep: !!keep, name: r.name + (r.size ? ', ' + r.size : '') }); });
  } else {
    typedRows().forEach(function (x) { var c = manyCalc(mn, x); if (c.neu == null || c.err) return; if (c.neu > c.now) up++; else dn++; if (x.p.offer && offerSt(x.p) !== 'ended') offs++; if (Math.abs(c.neu - c.now) / c.now > BIG) big.push(c.key); rows.push({ key: c.key, code: x.p.code, i: x.i, old: c.now, neu: c.neu, ver: (mn.cap[c.key] || { ver: x.r.rv || 0 }).ver, name: shortName(x.p) + (x.p.sizes.length > 1 ? ', ' + x.r.n : '') }); });
  }
  return { rows: rows, hand: hand, wait: wait, offs: offs, up: up, dn: dn, big: big };
}
R4.sheet = function (f) {
  var s = f.sheet; if (!s || s.t.indexOf('r4') !== 0) return null; var comp = f.k === 'computer', mgr = S.role === 'manager';
  if (s.t === 'r4filters') {
    var fl = fl4(f), cats = CATS.slice(), n = listFor(f).length;
    var tk = function (act, arg, on, label) { return '<button class="r4opt" type="button" role="checkbox" aria-checked="' + on + '" data-act="' + act + '" data-arg="' + esc(arg) + '">' + tickBox(on) + '<span>' + esc(label) + '</span></button>'; };
    var rd = function (arg, label) { return '<button class="r4opt" type="button" role="radio" aria-checked="' + (fl.how === arg) + '" data-act="r4-fhow" data-arg="' + arg + '"><span class="r4radio' + (fl.how === arg ? ' on' : '') + '" aria-hidden="true"></span><span>' + label + '</span></button>'; };
    return { title: 'Filters', cls: comp ? 'sheet dialog right narrow' : 'sheet', body: '<div class="menu-group">Category</div>' + cats.map(function (c) { return tk('r4-fcat', c, fl.cats.indexOf(c) > -1, c); }).join('') + '<div class="menu-group">Silver</div>' + SILV4.map(function (c) { return tk('r4-fsil', c, fl.sil.indexOf(c) > -1, c + (c.indexOf('plain') < 0 && c.indexOf('oxid') < 0 ? '' : '')); }).join('') + '<div class="menu-group">Price</div>' + rd('type', 'I type the price') + rd('work', 'Work it out from the weight') + rd('both', 'Both') + '<div class="menu-group">Photo</div>' + tk('r4-fnoph', 'x', fl.nophoto, 'Has no photo'), foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="closesheet" data-r4show>Show ' + n + '</button><button class="btn" type="button" data-act="r4-fclear">Clear</button></div>' };
  }
  if (s.t === 'r4sort') return { title: 'Sort', body: SORTS.map(function (x) { return '<button class="menu-item r4opt" type="button" role="radio" aria-checked="' + ((f.screen.sort || R4S.sort) === x[0]) + '" data-act="r4-sort" data-arg="' + x[0] + '"><span class="r4radio' + ((f.screen.sort || R4S.sort) === x[0] ? ' on' : '') + '" aria-hidden="true"></span><span>' + x[1] + '</span></button>'; }).join('') };
  if (s.t === 'r4why') {
    var row = s.row; return { title: s.kind === 'offer' ? 'Why this offer price?' : row.hand ? 'Worked out: ' + money(row.neu) : 'Why ' + (row.neu != null ? money(row.neu) : money(row.now)) + '?', body: '<p class="r4wh"><strong>' + rowName(row) + '</strong></p>' + whyBody(row, s.kind), foot: s.kind === 'cant' ? '<div class="btn-row"><button class="btn primary" type="button" data-act="r4-openp" data-arg="' + esc(row.p.code) + '">Open product</button><button class="btn" type="button" data-act="closesheet">Close</button></div>' : '<button class="btn primary full" type="button" data-act="closesheet">Close</button>' };
  }
  if (s.t === 'r4pub') {
    var info = pubInfo(f, s), n = info.rows.length, parts = [], batches = Math.ceil(n / MAXPUB), off = isOff4();
    var dirw = info.up && info.dn ? info.up + ' go up and ' + info.dn + ' go down.' : info.up ? plural(info.up, 'price goes', 'prices go') + ' up.' : plural(info.dn, 'price goes', 'prices go') + ' down.';
    parts.push('<p>' + (mgr ? 'Nothing changes until Asha approves ' + (n === 1 ? 'it' : 'them') + '.' : dirw + ' Customers see ' + (n === 1 ? 'it' : 'them') + ' at once.') + '</p>');
    if (mgr && info.up + info.dn) parts.push('<p>' + dirw.replace('price goes', 'price goes').replace(/^/, '') + '</p>');
    if (s.mode === 'rate' && mgr) { var rates = ratesFor(f), ch = SILV4.filter(function (x) { return rates[x] !== rt4(x).now; }).map(function (x) { return x + ' to ' + money(rates[x]); }); if (ch.length) parts.push('<p>Your new rate goes with them: ' + esc(ch.join(', ')) + '.</p>'); }
    if (info.hand) parts.push('<p data-hand>' + plural(info.hand, 'typed by hand is', 'typed by hand are') + ' left as ' + (info.hand === 1 ? 'it is' : 'they are') + '.</p>');
    if (info.wait) parts.push('<p data-wait>' + plural(info.wait, 'waiting request will', 'waiting requests will') + ' be replaced.</p>');
    if (info.offs) parts.push('<p data-offs>' + plural(info.offs, 'is', 'are') + ' on offer. Their offer price moves too.</p>');
    if (info.big.length) parts.push('<p class="r4bigl" data-big>' + plural(info.big.length, 'price changes', 'prices change') + ' by more than 15%. <button class="link" type="button" data-act="r4-showbig">Show</button></p>');
    if (n > MAXPUB) parts.push(mgr ? '<p data-batches>' + plural(n, 'price', 'prices') + ' go as one request. Asha approves them in ' + batches + ' batches of ' + MAXPUB + ' at most.</p>' : '<p data-batches>' + plural(n, 'price', 'prices') + ' go in ' + batches + ' batches of ' + MAXPUB + ' at most.</p>');
    if (off) parts.push('<p class="reason">Needs a connection.</p>');
    var label = mgr ? 'Send ' + n + ' for approval' : 'Publish ' + plural(n, 'price', 'prices');
    var title = mgr ? 'Send ' + plural(n, 'price', 'prices') + ' for approval?' : 'Publish ' + plural(n, 'price', 'prices') + '?';
    var busy = s.busy; if (busy) label = s.prog ? 'Publishing ' + s.prog + '…' : (mgr ? 'Sending…' : 'Publishing…');
    return { title: title, body: parts.join(''), foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="r4-pub"' + (busy || off || !n ? ' aria-disabled="true"' : '') + '>' + label + '</button><button class="btn" type="button" data-act="r4-pubback"' + (busy ? ' aria-disabled="true"' : '') + '>Go back</button></div>' };
  }
  if (s.t === 'r4bapp') {
    var ba = R4S.batches.filter(function (x) { return x.id === s.id; })[0];
    if (!ba || (ba.st !== 'pending' && !s.busy)) return { title: 'Already done', body: '<p>This request was approved or sent back already.</p>', foot: '<button class="btn primary full" type="button" data-act="r4-pubback">Close</button>' };
    var nb = ba.rows ? ba.rows.length : ba.codes.length, offl = isOff4(), pb = [], ttl, lab2;
    if (ba.kind === 'offer') { ttl = 'Approve the offer on ' + plural(nb, 'product', 'products') + '?'; pb.push('<p>Customers see ' + ba.pct + '% off ' + (ba.from > R4S.today ? 'from ' + dl(ba.from) : 'at once') + (ba.to != null ? ', until ' + dl(ba.to) : ', with no end date') + '.</p>'); }
    else if (ba.kind === 'end') { ttl = 'Approve ending the offer on ' + plural(nb, 'product', 'products') + '?'; pb.push('<p>Customers see the full price at once.</p>'); }
    else {
      var rch = ba.rates ? SILV4.filter(function (x) { return ba.rates[x] !== rt4(x).now; }).map(function (x) { return 'the rate ' + money(ba.rates[x]) + ' for ' + x; }) : [];
      ttl = 'Approve ' + plural(nb, 'price', 'prices') + (rch.length ? ' and ' + rch.join(', ') : '') + '?'; pb.push('<p>Customers see ' + (nb === 1 ? 'it' : 'them') + ' at once.</p>');
      if (ba.pv) SILV4.forEach(function (x) { if (ba.pv[x] != null && rt4(x).ver !== ba.pv[x] && ba.rates[x] !== rt4(x).now) pb.push('<p class="r4late" data-late>The rate for ' + x + ' changed to ' + money(rt4(x).now) + (rt4(x).at ? ' at ' + rt4(x).at + ' (' + rt4(x).by + ')' : '') + ' after ' + ba.who + ' sent this. Approving sets it to ' + money(ba.rates[x]) + '.</p>'); });
      if (nb > MAXPUB) pb.push('<p data-batches>' + plural(nb, 'price', 'prices') + ' go in ' + Math.ceil(nb / MAXPUB) + ' batches of ' + MAXPUB + ' at most.</p>');
      pb.push('<p class="sub">Any price that changed meanwhile is left out and stays waiting.</p>');
    }
    if (R5S.raviOff) pb.push('<p class="r5flag">Ravi is switched off.</p>');
    if (offl) pb.push('<p class="reason">Needs a connection.</p>');
    lab2 = s.busy ? (s.prog ? 'Approving ' + s.prog + '…' : 'Approving…') : 'Approve ' + nb;
    return { title: ttl, body: pb.join(''), foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="r4-bapp"' + (s.busy || offl ? ' aria-disabled="true"' : '') + '>' + lab2 + '</button><button class="btn" type="button" data-act="r4-pubback"' + (s.busy ? ' aria-disabled="true"' : '') + '>Go back</button></div>' };
  }
  if (s.t === 'r4offer') {
    var codes = s.codes, ps = codes.map(P).filter(Boolean), pct = s.pct, st = s.start, en = s.end;
    var pv = Number(pct), perr = !(pv >= 0.01 && pv <= 99.99) ? 'Percent off must be 0.01 to 99.99.' : '', derr = en != null && en < st ? 'Ends before it starts.' : '', repl = ps.filter(function (p) { return p.offer && offerSt(p) !== 'ended'; }).length;
    var prev = ps.slice(0, 6).map(function (p) { ensure(p); var d = data6(p, false, { offer: { pct: perr ? 0 : pv } }); /* the same numbers as the shop tile below */ return '<div class="r4sr"><span>' + esc(shortName(p)) + '</span><span>' + (d.min == null ? 'No price' : (d.minWas == null ? '' : '<s class="was">' + money(d.minWas) + '</s> ') + '<span class="price">' + (d.from ? 'From ' : '') + money(d.min) + '</span>') + '</span></div>'; }).join('');
    var dopt = function (cur, list) { return list.map(function (x) { return '<option value="' + (x[0] == null ? '' : x[0]) + '"' + (x[0] === cur ? ' selected' : '') + '>' + x[1] + '</option>'; }).join(''); };
    var ok = !perr && !derr && ps.length && !isOff4(), lab = mgr ? 'Send offer for approval' : st > R4S.today ? 'Schedule offer for ' + dl(st) : 'Start offer on ' + plural(ps.length, 'product', 'products');
    if (s.busy) lab = mgr ? 'Sending…' : 'Starting…';
    return { title: 'Offer on ' + plural(ps.length, 'product', 'products'), body: '<div class="form"><label>Percent off<span class="pre r4pct"><input class="field price" inputmode="decimal" data-fid="r4-pct" data-r4="pct" value="' + esc(pct) + '"' + (perr ? ' aria-invalid="true"' : '') + '><span>%</span></span></label>' + (perr ? '<p class="err">' + perr + '</p>' : '') +
      '<label>Starts<select class="field" data-r4="ostart">' + dopt(st, [[R4S.today, 'Today'], [25, '25 Dec'], [33, '2 Jan']]) + '</select></label><label>Ends (optional)<select class="field" data-r4="oend">' + dopt(en, [[null, 'No end date'], [31, '31 Dec'], [36, '5 Jan']]) + '</select></label>' + (derr ? '<p class="err">' + derr + '</p>' : '') + '</div><div class="menu-group">Preview</div><div class="r4prev" data-prev>' + prev + (ps.length > 6 ? '<p class="reason">and ' + (ps.length - 6) + ' more</p>' : '') + '</div>' + (repl ? '<p class="r4repl">' + (repl === 1 ? '1 already has an offer. Its offer is replaced.' : repl + ' already have an offer. Their offers are replaced.') + '</p>' : ''), foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="r4-offgo"' + (ok && !s.busy ? '' : ' aria-disabled="true"') + '>' + lab + '</button><button class="btn" type="button" data-act="closesheet">Cancel</button></div>' + (isOff4() ? '<span class="reason">Needs a connection</span>' : '') };
  }
  if (s.t === 'r4end') { var ps2 = s.codes.map(P).filter(Boolean); return { title: 'End the offer?', body: '<p>End the offer on ' + plural(ps2.length, 'product', 'products') + ' now? Customers see the full price at once.</p>' + (mgr ? '<p class="sub">This goes to Asha as a request.</p>' : ''), foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="r4-endgo"' + (s.busy || isOff4() ? ' aria-disabled="true"' : '') + '>' + (s.busy ? 'Ending…' : mgr ? 'Send for approval' : 'End offer') + '</button><button class="btn" type="button" data-act="closesheet">Cancel</button></div>' }; }
  if (s.t === 'r4bulkmore') return { title: 'Ticked products', body: '<button class="menu-item" type="button" data-act="r4-endbulk">End offers</button><button class="menu-item" type="button" data-act="r4-clearticks">Clear ticks</button><button class="menu-item" type="button" data-future="scan" data-act="toast" data-arg="Scan to tick: later">Scan to tick</button>' };
  if (s.t === 'r4look') { var b = s.b; return { title: bLabel(b), body: '<div class="sumlist">' + (b.rows ? b.rows.map(function (r) { return '<div class="sumrow"><span class="nm">' + esc(r.name) + '</span><span class="price">' + money(r.old) + ' → ' + money(r.neu) + '</span></div>'; }).join('') : b.codes.map(function (c) { return '<div class="sumrow"><span class="nm">' + esc((P(c) || { name: c }).name) + '</span><span class="price">' + (b.kind === 'offer' ? b.pct + '% off' : 'End') + '</span></div>'; }).join('')) + '</div>', foot: '<button class="btn primary full" type="button" data-act="closesheet">Close</button>' }; }
  if (s.t === 'r4guard') { var n3 = s.n; return { title: plural(n3, 'price', 'prices') + ' not published.', body: '<p>' + (mgr ? 'They have not been sent for approval.' : 'Customers still see the old prices.') + '</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="r4-gpub">' + (mgr ? 'Send now' : 'Publish now') + '</button><button class="btn danger" type="button" data-act="r4-gleave">Leave without publishing</button><button class="btn" type="button" data-act="closesheet">Stay</button></div>' }; }
  if (s.t === 'r4clash') return { title: 'The rate changed', body: '<p>The rate for ' + esc(s.sil) + ' changed to ' + money(rt4(s.sil).now) + ' at ' + rt4(s.sil).at + ' (' + rt4(s.sil).by + '). Look again.</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="r4-cuse">Use ' + money(rt4(s.sil).now) + '</button><button class="btn" type="button" data-act="r4-ckeep">Keep my ' + money(Number(s.mine)) + '</button></div>' };
  if (s.t === 'r4signed') return { title: 'Sign in to publish', body: '<p>Your sign-in ended. Your ' + plural(s.n, 'price is', 'prices are') + ' kept.</p><p class="sub">After you sign in, each row is checked again, and any that changed are named before anything is sent.</p>', foot: '<div class="btn-row"><button class="btn primary" type="button" data-act="r4-signin">Sign in</button><button class="btn" type="button" data-act="closesheet">Not now</button></div>' };
  return null;
};
var _sheet4 = R3.sheet; R3.sheet = function (f) { return R4.sheet(f) || _sheet4(f); };

/* ---------- actions ---------- */
function open4(f, obj) { f.opener = currentKey(f); f.sheet = obj; renderFrame(f, null); var b = f.el.querySelector('.sheet .btn.primary, .sheet input.field, .sheet .icon-btn'); if (b) b.focus(); }
function openProduct(f, p, piece) { if (f.screen.n === 'products') { f.screen.hl = p.code; var cc = f.el.querySelector('.content'); f.screen.sy = cc ? cc.scrollTop : 0; } go(f, 'product', { code: p.code, hlPiece: piece || null }); }
R4.enter = function (f, val) {
  var q = cleanQ(val != null ? val : f.screen.pq); f.screen.pq = q; clearTimeout(f._qt); var h = codeFind(q);
  if (h) { openProduct(f, h.p, h.piece); return; }
  renderFrame(f);
};
R4.search = function (f, v) { f.screen.pq = v; f.screen.shown = 50; clearTimeout(f._qt); f._qt = setTimeout(function () { f._qt = null; renderFrame(f); }, 250); };
function dirty4(f) {
  if (f.screen.n !== 'prices') return 0;
  if (f.screen.part === 'many' && f.screen.mn) { var mn = f.screen.mn, g = 0; typedRows().forEach(function (x) { var c = manyCalc(mn, x); if (c.neu != null && !c.err) g++; }); return g; }
  if (f.screen.part === 'rate' && f.screen.rc && f.screen.rc.step >= 2 && (Object.keys(f.screen.rc.t).length || (S.role === 'manager' && Object.keys(f.screen.rc.prop).length))) return pubInfo(f, { mode: 'rate' }).rows.length;
  return 0;
}
function openPub(f) {
  var mode = f.screen.part === 'many' ? 'many' : 'rate', rc = rcOf(f);
  if (R3S.signedOut) { open4(f, { t: 'r4signed', n: pubInfo(f, { mode: mode }).rows.length }); return; }
  if (mode === 'rate' && S.role === 'manager' && rc.pv) { var late = Object.keys(rc.prop).filter(function (x) { return rt4(x).ver !== rc.pv[x]; })[0]; if (late) { open4(f, { t: 'r4clash', sil: late, mine: rc.prop[late], late: true }); return; } }
  f.screen.rc = rc; open4(f, { t: 'r4pub', mode: mode, tok: 'tk' + (++R4S.tseq), busy: false });
}
function writePrice(x, nv, pubRate) { var r = x.r; r.price = nv; r.pend = null; r.rv = (r.rv || 0) + 1; if (pubRate != null) r.pubRate = pubRate; if (x.hand) { r.hand = null; } x.p.ver = (x.p.ver || 1) + 1; syncAgg(x.p); if (!S.practice) R4S.writes++; }
function applyRows(rows, rates, mode) {
  var ok = 0, skip = [];
  rows.forEach(function (rw) {
    var p = P(rw.code); if (!p) return; var r = p.sizes[rw.i]; if (!r) return;
    if ((r.rv || 0) !== rw.ver) { skip.push(rw.key); return; }
    var pubRate = mode === 'rate' ? rates[p.silver] : null;
    r.price = rw.neu; r.pend = null; r.rv = (r.rv || 0) + 1; if (pubRate != null) r.pubRate = pubRate; if (rw.hand && !(rw.keep && r.hand)) r.hand = null; /* Keep my price: hand.price stays the typed price, so rounding and GST are worked from it again next time and never stack */ p.ver = (p.ver || 1) + 1; syncAgg(p); ok++; if (!S.practice) R4S.writes++;
  });
  return { ok: ok, skip: skip };
}
function afterPublish(f, res, total, mode) {
  var pf = pfx(); S.counts.prices = outOfDate();
  var mn = f.screen.mn, rc = f.screen.rc;
  if (mode === 'many' && mn) { mn.typed = {}; mn.tick = {}; mn.amt = ''; mn.from = null; mn.cap = {}; }
  if (mode === 'rate' && rc) { rc.t = {}; rc.k = {}; rc.in = {}; rc.prop = {}; rc.auto = 0; rc.step = 2; rc.skipped = res.skip.length ? res.skip : null; rc.chip = res.skip.length ? 'stale' : 'all'; if (!res.skip.length) rc.step = 1; capture(rc, reviewRows(ratesFor(f))); }
  if (res.ok) log5('prices', 'published ' + plural(res.ok, 'price', 'prices') + '.');
  f.sheet = null; R4S.last = { ok: res.ok, skip: res.skip.length };
  renderAll();
  if (res.skip.length) toast(f, pt('Published ' + res.ok + '. ' + plural(res.skip.length, 'changed', 'changed') + ' meanwhile and ' + (res.skip.length === 1 ? 'was' : 'were') + ' left out. Check ' + (res.skip.length === 1 ? 'it' : 'them') + '.'), null, { act: 'r4-showstale', arg: 'x', label: 'Show' });
  else toast(f, pt('Published ' + plural(res.ok, 'price', 'prices')));
}
function newBatch(kind, o) { var b = Object.assign({ id: ++R4S.bseq, who: 'Ravi', at: S.now, kind: kind, st: 'pending' }, o); R4S.batches.unshift(b); return b; }
function pubRun4(f, s) {
  if (R4S.done[s.tok]) return; R4S.done[s.tok] = 1; s.busy = true;
  var info = pubInfo(f, s), rows = info.rows, rates = ratesFor(f), mgr = S.role === 'manager', mode = s.mode, pf = pfx(), rc = rcOf(f);
  renderFrame(f, { act: 'r4-pub' });
  if (mgr) {
    run5(function () {
      var rateTxt = mode === 'rate' ? SILV4.filter(function (x) { return rates[x] !== rt4(x).now; }).map(function (x) { return 'Rate for ' + x + ': ' + money(rt4(x).now) + ' → ' + money(rates[x]); }).join('. ') : '';
      newBatch('prices', { rows: rows, rate: rateTxt, rates: mode === 'rate' ? rates : null, pv: mode === 'rate' && rc.pv ? Object.assign({}, rc.pv) : null, practice: S.practice });
      rows.forEach(function (rw) { var p = P(rw.code); if (p) { p.sizes[rw.i].pend = rw.neu; syncAgg(p); } });
      var mn = f.screen.mn; if (mode === 'many' && mn) { mn.typed = {}; mn.tick = {}; mn.amt = ''; mn.from = null; } if (mode === 'rate') { rc.t = {}; rc.in = {}; rc.prop = {}; rc.step = 1; rc.auto = 0; }
      log5('prices', 'asked to change ' + plural(rows.length, 'price', 'prices') + '.'); f.sheet = null; renderAll(); toast(f, pt('Sent ' + rows.length + ' for approval'));
    }, 350); return;
  }
  var chunks = []; for (var i = 0; i < rows.length; i += MAXPUB) chunks.push(rows.slice(i, i + MAXPUB));
  var okAll = 0, skipAll = [], bi = 0;
  var step = function () {
    if (bi >= chunks.length) { if (mode === 'rate') SILV4.forEach(function (sl) { if (rates[sl] !== rt4(sl).now) { var c = rt4(sl); c.prev = c.now; c.now = rates[sl]; } }); afterPublish(f, { ok: okAll, skip: skipAll }, rows.length, mode); return; }
    s.prog = chunks.length > 1 ? 'Publishing ' + Math.min((bi + 1) * MAXPUB, rows.length) + ' of ' + rows.length : null; if (s.prog) s.prog = Math.min((bi + 1) * MAXPUB, rows.length) + ' of ' + rows.length; renderFrame(f, { act: 'r4-pub' });
    var res = applyRows(chunks[bi], rates, mode); okAll += res.ok; skipAll = skipAll.concat(res.skip); bi++; run5(step, 450);
  };
  run5(step, 250);
}
function applyOffer(codes, o, mgrBatch) {
  codes.forEach(function (c) { var p = P(c); if (p) { p.offer = { pct: o.pct, from: o.from, to: o.to, by: mgrBatch ? 'Ravi' : 'Asha' }; if (!S.practice) R4S.writes++; } });
}
function approveRun(f, s) {
  var b = R4S.batches.filter(function (x) { return x.id === s.id; })[0];
  if (!b || b.st !== 'pending' || b.busy || R4S.done[s.tok]) return;
  R4S.done[s.tok] = 1; b.busy = true; s.busy = true; renderFrame(f, { act: 'r4-bapp' });
  var fin = function (msg) { log5('prices', msg.charAt(0).toLowerCase() + msg.slice(1).replace(/\.$/, '') + '.'); b.busy = false; S.counts.prices = outOfDate(); ['phone', 'computer'].forEach(function (k) { if (F[k].sheet && F[k].sheet.t === 'r4bapp' && F[k].sheet.id === b.id) F[k].sheet = null; }); renderAll(); toast(f, pt(msg)); };
  if (b.kind === 'offer') { run5(function () { applyOffer(b.codes, b, true); b.st = 'approved'; fin('Approved the offer on ' + plural(b.codes.length, 'product', 'products')); }, 300); return; }
  if (b.kind === 'end') { run5(function () { b.codes.forEach(function (c) { var p = P(c); if (p && p.offer) { p.offer.stop = true; p.offer.to = R4S.today; } }); b.st = 'approved'; fin('Approved. Offers ended on ' + plural(b.codes.length, 'product', 'products')); }, 300); return; }
  var rows = b.rows.slice(), chunks = [], okAll = 0, skipAll = [], bi = 0;
  for (var i = 0; i < rows.length; i += MAXPUB) chunks.push(rows.slice(i, i + MAXPUB));
  var step = function () {
    if (bi >= chunks.length) {
      if (b.rates) SILV4.forEach(function (sl) { if (b.rates[sl] != null && b.rates[sl] !== rt4(sl).now) { var c = rt4(sl); c.prev = c.now; c.now = b.rates[sl]; c.since = dl(R4S.today); c.at = S.now; c.by = 'Ravi'; c.ver++; } });
      if (skipAll.length) { b.note = plural(skipAll.length, 'changed', 'changed') + ' meanwhile and stay waiting'; b.rows = rows.filter(function (r) { return skipAll.indexOf(r.key) > -1; }); b.st = 'pending'; }
      else b.st = 'approved';
      fin(skipAll.length ? 'Approved ' + okAll + '. ' + plural(skipAll.length, 'changed', 'changed') + ' meanwhile and ' + (skipAll.length === 1 ? 'stays' : 'stay') + ' waiting.' : 'Approved ' + plural(okAll, 'price', 'prices')); return;
    }
    s.prog = chunks.length > 1 ? Math.min((bi + 1) * MAXPUB, rows.length) + ' of ' + rows.length : null; renderFrame(f, { act: 'r4-bapp' });
    var res = applyRows(chunks[bi], b.rates || {}, b.rates ? 'rate' : 'many'); okAll += res.ok; skipAll = skipAll.concat(res.skip); bi++; run5(step, 450);
  };
  run5(step, 250);
}
function sendBack(b) { b.st = 'sent'; (b.rows || []).forEach(function (r) { var p = P(r.code); if (p) { p.sizes[r.i].pend = null; syncAgg(p); } }); }

function filtToggle(arr, v) { var i = arr.indexOf(v); if (i > -1) arr.splice(i, 1); else arr.push(v); }
var curSel = function (f) { return f.screen.n === 'products' ? f.screen : null; };
var _act4 = R3.act;
R3.act = function (f, act, arg, b, ev) {
  if (act.indexOf('r4-') !== 0 && !{ back: 1, nav: 1, go: 1, menu: 1, found: 1, product: 1, opensearch: 1, filter: 1 }[act]) return _act4(f, act, arg, b, ev);
  var s = f.screen;
  // unsaved-work guard on Prices (back, nav, switch)
  if (!R3S.bypass && s.n === 'prices' && ({ back: 1, nav: 1, go: 1, menu: 1, found: 1, product: 1, opensearch: 1 }[act] || (act === 'r4-part' && arg !== s.part)) && !f.sheet) {
    var n = dirty4(f); if (n) { R3S.stash = { f: f, act: act, arg: arg }; open4(f, { t: 'r4guard', n: n }); return true; }
  }
  if (act === 'back') { /* coming back to the list keeps its place (rows loaded, scroll, filters, the row you opened) */
    var top = f.stack[f.stack.length - 1];
    if (top && top.n === 'products' && s.n === 'product') { if (_act4(f, act, arg, b, ev)) return true; f.screen = f.stack.pop(); f.sheet = null; renderFrame(f, null); var cc = f.el.querySelector('.content'); if (cc && f.screen.sy) cc.scrollTop = f.screen.sy; focusMain(f); return true; }
    return _act4(f, act, arg, b, ev);
  }
  if (act === 'product') { if (_act4(f, act, arg, b, ev)) return true; if (s.n === 'products') { s.hl = arg; var c0 = f.el.querySelector('.content'); s.sy = c0 ? c0.scrollTop : 0; } go(f, 'product', { code: arg }); return true; }
  if (act === 'filter' || act.indexOf('r4-') !== 0) return _act4(f, act, arg, b, ev);
  switch (act) {
    case 'r4-chip': s.chip = arg; s.shown = 50; s.moreFailed = false; renderFrame(f); return true;
    case 'r4-more50': if (R4S.moreFail) { R4S.moreFail = false; s.moreFailed = true; renderFrame(f, { act: 'r4-more50' }); return true; } s.moreFailed = false; s.shown = (s.shown || 50) + 50; renderFrame(f, { act: 'r4-more50' }); return true;
    case 'r4-retry': R4S.listFail = false; renderAll(); return true;
    case 'r4-sortopen': open4(f, { t: 'r4sort' }); return true;
    case 'r4-sort': s.sort = arg; R4S.sort = arg; s.shown = 50; f.sheet = null; renderFrame(f, null); return true;
    case 'r4-filters': open4(f, { t: 'r4filters' }); return true;
    case 'r4-fcat': filtToggle(fl4(f).cats, arg); s.shown = 50; renderFrame(f); return true;
    case 'r4-fsil': filtToggle(fl4(f).sil, arg); s.shown = 50; renderFrame(f); return true;
    case 'r4-fhow': fl4(f).how = arg; s.shown = 50; renderFrame(f); return true;
    case 'r4-fnoph': fl4(f).nophoto = !fl4(f).nophoto; s.shown = 50; renderFrame(f); return true;
    case 'r4-fclear': s.flt = { cats: [], sil: [], how: 'both', nophoto: false }; s.shown = 50; renderFrame(f, { act: 'r4-fclear' }); return true;
    case 'r4-rmflt': { var fl = fl4(f), k = arg.split(':'); if (k[0] === 'cat') filtToggle(fl.cats, arg.slice(4)); else if (k[0] === 'sil') filtToggle(fl.sil, arg.slice(4)); else if (arg === 'how') fl.how = 'both'; else fl.nophoto = false; renderFrame(f); return true; }
    case 'r4-select': if (!canSelect() || isOff4()) return true; s.selMode = !s.selMode; renderFrame(f, { act: 'r4-select' }); return true;
    case 'r4-tick': { if (!canSelect()) return true; var on = !R4S.ticks[arg], list = listFor(f).slice(0, s.shown || 50).map(function (p) { return p.code; });
      if (ev && ev.shiftKey && R4S.last && list.indexOf(R4S.last) > -1) { var a = list.indexOf(R4S.last), z = list.indexOf(arg); list.slice(Math.min(a, z), Math.max(a, z) + 1).forEach(function (c) { if (on) R4S.ticks[c] = 1; else delete R4S.ticks[c]; }); }
      else if (on) R4S.ticks[arg] = 1; else delete R4S.ticks[arg]; R4S.last = arg; renderAll(); return true; }
    case 'r4-tickall': { var sh = listFor(f).slice(0, s.shown || 50), allOn = sh.every(function (p) { return R4S.ticks[p.code]; }); sh.forEach(function (p) { if (allOn) delete R4S.ticks[p.code]; else R4S.ticks[p.code] = 1; }); renderAll(); return true; }
    case 'r4-tickmatch': listFor(f).slice(0, 1000).forEach(function (p) { R4S.ticks[p.code] = 1; }); renderAll(); return true;
    case 'r4-clearticks': R4S.ticks = {}; f.sheet = null; renderAll(); return true;
    case 'r4-bulkmore': open4(f, { t: 'r4bulkmore' }); return true;
    case 'r4-endbulk': { var oc = Object.keys(R4S.ticks).filter(function (c) { var p = P(c); return p && p.offer && offerSt(p) !== 'ended'; }); if (!oc.length) { f.sheet = null; renderFrame(f, null); toast(f, pfx() + 'None of the ticked products has an offer.'); return true; } open4(f, { t: 'r4end', codes: oc }); return true; }
    case 'r4-bulkprice': {
      var codes = Object.keys(R4S.ticks), rows = 0, skipped = 0, mn = mnOf(f); mn.tick = {}; mn.typed = {}; mn.amt = ''; mn.cat = ''; mn.q = '';
      codes.forEach(function (c) { var p = P(c); if (!p) return; if (p.calc) { skipped++; return; } rowsOfP(p).forEach(function (x) { if (x.r.price != null) { mn.tick[x.key] = true; rows++; } }); });
      mn.from = { products: codes.length - skipped, rows: rows, skipped: skipped };
      go(f, 'prices', { part: 'many', mn: mn }); return true; }
    case 'r4-bulkoffer': open4(f, { t: 'r4offer', codes: Object.keys(R4S.ticks), pct: '10', start: R4S.today, end: 31, busy: false, tok: 'tk' + (++R4S.tseq) }); return true;
    case 'r4-addit': R3.openQA(f, { code: arg, codeEdited: true }); return true;
    case 'r4-showarch': s.chip = 'archived'; renderFrame(f); return true;
    case 'r4-clearq': s.pq = ''; renderFrame(f); return true;
    case 'r4-openp': f.sheet = null; go(f, 'product', { code: arg }); return true;
    // ----- Prices
    case 'r4-part': s.part = arg; renderFrame(f, null); focusMain(f); return true;
    case 'r4-next1': {
      var rc = rcOf(f), changed = SILV4.filter(function (x) { var v = rc.in[x]; return v !== '' && v != null && Number(v) > 0 && Number(v) !== rt4(x).now; });
      if (!changed.length) return true;
      var clash = changed.filter(function (x) { return rt4(x).ver !== (rc.ver || {})[x]; })[0];
      if (clash && rc.ver) { open4(f, { t: 'r4clash', sil: clash, mine: rc.in[clash] }); return true; }
      if (S.role === 'manager') { rc.prop = {}; rc.pv = {}; changed.forEach(function (x) { rc.prop[x] = Number(rc.in[x]); rc.pv[x] = rt4(x).ver; }); }
      else { changed.forEach(function (x) { var c = rt4(x); c.prev = c.now; c.now = Number(rc.in[x]); c.since = dl(R4S.today); c.ver++; c.at = S.now; c.by = 'Asha'; log5('types', 'changed the rate of ' + x + ' to ' + money(c.now) + '.'); if (!S.practice) R4S.writes++; }); rc.in = {}; rc.ver = {}; toast(f, pt('Rate saved. No price has changed yet.')); }
      rc.step = 2; rc.t = {}; rc.k = {}; rc.chip = 'all'; rc.cat = ''; rc.q = ''; rc.skipped = null; rc.auto = 0; capture(rc, reviewRows(ratesFor(f))); renderFrame(f, null); focusMain(f); return true; }
    case 'r4-cuse': { var cs = f.sheet.sil, late1 = f.sheet.late, rc3 = rcOf(f); rc3.in[cs] = String(rt4(cs).now); rc3.ver = rc3.ver || {}; rc3.ver[cs] = rt4(cs).ver; if (late1) { delete rc3.prop[cs]; rc3.pv = {}; rc3.step = 1; } f.sheet = null; renderFrame(f, null); return true; }
    case 'r4-ckeep': { var cs2 = f.sheet.sil, late2 = f.sheet.late, rc4 = rcOf(f); rc4.ver = rc4.ver || {}; rc4.ver[cs2] = rt4(cs2).ver; if (late2) { rc4.pv[cs2] = rt4(cs2).ver; f.sheet = null; renderFrame(f, null); openPub(f); return true; } f.sheet = null; renderFrame(f, null); return R3.act(f, 'r4-next1', '', b, ev); }
    case 'r4-step': { var rc5 = rcOf(f), to = +arg; if (to === 1) { rc5.step = 1; } else if (to === 2 && rc5.step === 1) return true; else if (to === 3) { if (rc5.step === 1) return true; openPub(f); return true; } else rc5.step = to; renderFrame(f, null); return true; }
    case 'r4-rt': { var rc6 = rcOf(f), row = reviewRows(ratesFor(f)).filter(function (r) { return r.key === arg; })[0]; if (row && !row.cant) rc6.t[arg] = !isTicked(rc6, row); renderFrame(f); return true; }
    case 'r4-hand': { var hp = arg.split('|'), rc7 = rcOf(f); rc7.k[hp[0]] = hp[1]; if (hp[1] === 'use') rc7.t[hp[0]] = true; renderFrame(f); return true; }
    case 'r4-rchip': rcOf(f).chip = arg; renderFrame(f); return true;
    case 'r4-pubopen': openPub(f); return true;
    case 'r4-why': { var rc8 = rcOf(f), r8 = reviewRows(ratesFor(f)).filter(function (r) { return r.key === arg; })[0]; if (!r8) return true; r8.k = rc8.k[r8.key] || 'keep'; open4(f, { t: 'r4why', row: r8, kind: r8.cant ? 'cant' : 'worked' }); return true; }
    case 'r4-mwhy': { var xx = typedRows().filter(function (x) { return x.key === arg; })[0]; if (!xx) return true; var mn2 = mnOf(f), c2 = manyCalc(mn2, xx); var cm = c2.neu != null && !c2.typed ? (mn2.unit === 'pct' ? mn2.amt + '% ' + (mn2.dir === 'raise' ? 'more' : 'less') + ' is ' + m2(xx.r.price * (1 + (mn2.dir === 'raise' ? 1 : -1) * Number(mn2.amt) / 100)) + '. Rounded it is ' + money(c2.neu) + '.' : (mn2.dir === 'raise' ? '₹' + mn2.amt + ' more' : '₹' + mn2.amt + ' less') + ' is ' + money(c2.neu) + '.') : c2.typed ? 'You typed ' + money(c2.neu) + ' for this row. It wins over the amount.' : ''; open4(f, { t: 'r4why', kind: 'typed', row: { name: shortName(xx.p), size: xx.p.sizes.length > 1 ? 'size ' + xx.r.n : '', p: xx.p, r: xx.r, now: xx.r.price, neu: c2.neu, cm: cm } }); return true; }
    case 'r4-showbig': { var rc9 = rcOf(f); if (f.screen.part === 'rate') { rc9.chip = 'big'; rc9.step = 2; } f.sheet = null; renderFrame(f, null); return true; }
    case 'r4-pubback': f.sheet = null; renderFrame(f, null); return true;
    case 'r4-pub': { var ps = f.sheet; if (!ps || ps.busy) return true; if (R3S.signedOut) { f.sheet = null; open4(f, { t: 'r4signed', n: 1 }); return true; } pubRun4(f, ps); return true; }
    case 'r4-signin': R3S.signedOut = false; R3S.signShown = false; f.sheet = null; renderFrame(f, null); toast(f, pt('Signed in. Your rows were checked again.')); openPub(f); return true;
    case 'r4-showstale': { var rc10 = rcOf(f); f.screen.part = 'rate'; rc10.step = 2; rc10.chip = 'stale'; renderFrame(f, null); return true; }
    case 'r4-reviewretry': R4S.reviewFail = false; renderAll(); return true;
    case 'r4-mt': { var mn3 = mnOf(f); mn3.tick[arg] = !mn3.tick[arg]; renderFrame(f); return true; }
    case 'r4-mtall': { var mn4 = mnOf(f), rr = manyRows(f), allT = rr.every(function (x) { return mn4.tick[x.key]; }); rr.forEach(function (x) { mn4.tick[x.key] = !allT; }); renderFrame(f); return true; }
    case 'r4-dir': mnOf(f).dir = arg; renderFrame(f); return true;
    case 'r4-unit': mnOf(f).unit = arg; renderFrame(f); return true;
    case 'r4-review': { var mn5 = mnOf(f); typedRows().forEach(function (x) { if (!mn5.cap[x.key]) mn5.cap[x.key] = { ver: x.r.rv || 0 }; }); openPub(f); return true; }
    case 'r4-gpub': { var st = R3S.stash; f.sheet = null; R3S.stash = null; open4(f, { t: 'r4pub', mode: f.screen.part === 'many' ? 'many' : 'rate', tok: 'tk' + (++R4S.tseq), busy: false }); R3S.stash2 = st; return true; }
    case 'r4-gleave': { var st2 = R3S.stash; if (f.screen.mn) f.screen.mn = null; if (f.screen.rc) { f.screen.rc.t = {}; f.screen.rc.step = 1; f.screen.rc.in = {}; f.screen.rc.prop = {}; } f.sheet = null; renderFrame(f, null); if (st2) replay(st2); return true; }
    case 'r4-ochip': s.ochip = arg; renderFrame(f); return true;
    case 'r4-endopen': open4(f, { t: 'r4end', codes: [arg] }); return true;
    case 'r4-owhy': { var op = P(arg); open4(f, { t: 'r4why', kind: 'offer', row: { name: shortName(op), size: '', p: op, r: op.sizes[0], now: Math.min.apply(null, pnums(op)), neu: null } }); return true; }
    case 'r4-offgo': {
      var os = f.sheet; if (!os || os.busy || R4S.done[os.tok]) return true; R4S.done[os.tok] = 1; os.busy = true; renderFrame(f, { act: 'r4-offgo' });
      run5(function () {
        var o = { pct: Number(os.pct), from: os.start, to: os.end };
        if (S.role === 'manager') { newBatch('offer', { codes: os.codes, pct: o.pct, from: o.from, to: o.to, practice: S.practice }); log5('prices', 'asked to put ' + plural(os.codes.length, 'product', 'products') + ' on offer.'); f.sheet = null; renderAll(); toast(f, pt('Sent the offer for approval')); return; }
        applyOffer(os.codes, o, false); log5('prices', 'put ' + plural(os.codes.length, 'product', 'products') + ' on offer.'); f.sheet = null; R4S.ticks = {}; renderAll(); toast(f, pt(o.from > R4S.today ? 'Scheduled for ' + dl(o.from) : 'Offer started on ' + plural(os.codes.length, 'product', 'products')));
      }, 300); return true; }
    case 'r4-endgo': {
      var es = f.sheet; if (!es || es.busy) return true; es.busy = true;
      if (S.role === 'manager') { newBatch('end', { codes: es.codes, practice: S.practice }); log5('prices', 'asked to end the offer on ' + plural(es.codes.length, 'product', 'products') + '.'); f.sheet = null; renderAll(); toast(f, pt('Sent for approval')); return true; }
      es.codes.forEach(function (c) { var p = P(c); if (p && p.offer) { p.offer.stop = true; p.offer.to = R4S.today; if (!S.practice) R4S.writes++; } }); log5('prices', 'ended the offer on ' + plural(es.codes.length, 'product', 'products') + '.'); f.sheet = null; renderAll(); toast(f, pt('Offer ended on ' + plural(es.codes.length, 'product', 'products'))); return true; }
    case 'r4-bok': { var b1 = R4S.batches.filter(function (x) { return String(x.id) === arg; })[0]; if (b1 && b1.st === 'pending' && !b1.busy) open4(f, { t: 'r4bapp', id: b1.id, tok: 'tk' + (++R4S.tseq), busy: false }); return true; }
    case 'r4-bapp': { var bs1 = f.sheet; if (!bs1 || bs1.t !== 'r4bapp' || bs1.busy || isOff4()) return true; approveRun(f, bs1); return true; }
    case 'r4-bback': { var b2 = R4S.batches.filter(function (x) { return String(x.id) === arg; })[0]; if (b2 && b2.st === 'pending' && !b2.busy && !isOff4() && S.role === 'owner') ask5(f, { t: 'r5back', bid: b2.id, reason: '', tok: 'r5b' + (++R5S.tok) }); /* the same reason sheet as one request */ return true; }
    case 'r4-blook': { var b3 = R4S.batches.filter(function (x) { return String(x.id) === arg; })[0]; if (b3) open4(f, { t: 'r4look', b: b3 }); return true; }
  }
  return _act4(f, act, arg, b, ev);
};

/* ---------- inputs ---------- */
document.addEventListener('input', function (e) {
  var t = e.target, fe = t.closest && t.closest('.frame'); if (!fe || !t.dataset || !t.dataset.r4) return; var f = F[fe.dataset.frame], k = t.dataset.r4;
  if (k === 'rate') { var v = t.value.replace(/[^\d.]/g, ''); if (v !== t.value) t.value = v; var rc = rcOf(f); rc.in[t.dataset.arg] = v; rc.ver = rc.ver || {}; if (rc.ver[t.dataset.arg] == null) rc.ver[t.dataset.arg] = rt4(t.dataset.arg).ver; renderFrame(f); }
  else if (k === 'amt') { var v2 = t.value.replace(/[^\d.]/g, ''); if (v2 !== t.value) t.value = v2; mnOf(f).amt = v2; renderFrame(f); }
  else if (k === 'typed') { var v3 = t.value.replace(/[^\d]/g, ''); if (v3 !== t.value) t.value = v3; var mn = mnOf(f); if (v3 === '') delete mn.typed[t.dataset.arg]; else mn.typed[t.dataset.arg] = v3; renderFrame(f); }
  else if (k === 'rq') { rcOf(f).q = t.value; renderFrame(f); } else if (k === 'mq') { mnOf(f).q = t.value; renderFrame(f); }
  else if (k === 'pct') { f.sheet.pct = t.value.replace(/[^\d.]/g, ''); renderFrame(f); }
});
document.addEventListener('change', function (e) {
  var t = e.target, fe = t.closest && t.closest('.frame'); if (!fe || !t.dataset || !t.dataset.r4) return; var f = F[fe.dataset.frame], k = t.dataset.r4;
  if (k === 'rcat') { rcOf(f).cat = t.value; renderFrame(f); } else if (k === 'mcat') { mnOf(f).cat = t.value; renderFrame(f); }
  else if (k === 'ostart') { f.sheet.start = Number(t.value); renderFrame(f); } else if (k === 'oend') { f.sheet.end = t.value === '' ? null : Number(t.value); renderFrame(f); }
});
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter') return; var t = e.target, fe = t.closest && t.closest('.frame'); if (!fe || !t.dataset) return; var f = F[fe.dataset.frame];
  if (f.screen.n === 'products' && !f.sheet && (t.dataset.keep === 'pq' || t.dataset.keep === 'sq')) { e.preventDefault(); R4.enter(f, t.value); }
});
window.addEventListener('beforeunload', function (e) { if (['phone', 'computer'].some(function (k) { return dirty4(F[k]); })) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- after each render: mark a piece row, keep the opened row marked ---------- */
R4.after = function (f) {
  var s = f.screen;
  if (s.n === 'product' && s.hlPiece) {
    var rows = [].slice.call(f.el.querySelectorAll('.pcr')), hit = rows.filter(function (e) { var c = e.querySelector('.code'); return c && c.textContent.trim() === s.hlPiece; })[0];
    if (hit) { hit.classList.add('is-hit'); if (!s._pcSeen) { s._pcSeen = 1; hit.scrollIntoView({ block: 'center' }); } }
  }
};

/* ---------- control strip: the Round 4 menu ---------- */
function resetDrafts() { ['phone', 'computer'].forEach(function (k) { var sc = F[k].screen; if (sc.n === 'prices') { sc.rc = null; sc.mn = null; } if (sc.n === 'products') { sc.shown = 50; sc.moreFailed = false; } }); }
function regen(opts) {
  Object.assign(R4S, opts || {}); var d = seed(); S.products = d.products; S.approvals = d.approvals; S.counts = d.counts; S.recent = d.recent; R4S.ticks = {}; R4S.batches = []; R4S.rates = mkRates(); R4S.done = {};
  ['phone', 'computer'].forEach(function (k) { var sc = F[k].screen; F[k].stack = []; if (sc.n === 'product') F[k].screen = { n: 'products' }; if (sc.n === 'prices') F[k].screen = { n: 'prices' }; else if (sc.n === 'products') F[k].screen = { n: 'products' }; F[k].sheet = null; }); renderAll();
}
var STATE4 = {
  size12: function () { regen({ size: 12 }); note('List has 12 products.'); }, size151: function () { regen({ size: 151 }); note('List has 151 products.'); },
  size240: function () { regen({ size: 240 }); note('List has 240 products.'); }, size1200: function () { regen({ size: 1200 }); note('List has 1,200 products.'); },
  gst: function () { R4S.gst = !R4S.gst; resetDrafts(); renderAll(); note('GST is ' + (R4S.gst ? 'on: ' : 'off: ') + 'worked-out prices now include it, so every price is out of date.'); },
  ravi: function () {
    var f = visibleFrames().map(function (k) { return F[k]; }).filter(function (x) { return x.screen.n === 'prices'; })[0], keys = [];
    if (f && f.screen.part === 'many') typedRows().filter(function (x) { return (f.screen.mn || {}).tick && f.screen.mn.tick[x.key]; }).slice(0, 2).forEach(function (x) { keys.push(x); });
    else reviewRows(f ? ratesFor(f) : ratesFor({ screen: { rc: { prop: {} } } })).filter(function (r) { return !r.hand && !r.cant; }).slice(0, 2).forEach(function (r) { keys.push({ r: r.r, p: r.p }); });
    keys.forEach(function (x) { x.r.rv = (x.r.rv || 0) + 1; x.r.price = x.r.price + 10; syncAgg(x.p); }); renderAll(); note('Ravi changed ' + keys.length + ' prices meanwhile. Publish to see them left out.');
  },
  asha: function () { var c = rt4('92.5% plain'); c.now = 90; c.ver++; c.at = '10:41'; c.by = 'Asha'; renderAll(); note('Asha saved ₹90 for 92.5% plain at 10:41. Tap Next on a rate of ₹92 to see the clash.'); },
  stale12: function () { var n = 0; workedRows().forEach(function (x) { if (n < 12 && !x.r.hand && !x.r.noWt && x.p.silver === '92.5% oxidised') { x.r.price -= 30; n++; } }); ['phone', 'computer'].forEach(function (k) { if (F[k].screen.rc) F[k].screen.rc = null; }); renderAll(); note('12 prices no longer match the settings. Open Prices to see step 2.'); },
  listfail: function () { R4S.listFail = !R4S.listFail; renderAll(); note('List fails to load: ' + (R4S.listFail ? 'on' : 'off')); },
  morefail: function () { R4S.moreFail = !R4S.moreFail; note('Show 50 more fails once: ' + (R4S.moreFail ? 'armed' : 'off')); },
  skel: function () { R4S.skel = !R4S.skel; renderAll(); note('List skeleton: ' + (R4S.skel ? 'on' : 'off')); },
  counts: function () { R4S.countsLoad = !R4S.countsLoad; renderAll(); note('Chip counts loading: ' + (R4S.countsLoad ? 'on' : 'off')); },
  revfail: function () { R4S.reviewFail = !R4S.reviewFail; renderAll(); note('Review fails to load: ' + (R4S.reviewFail ? 'on' : 'off')); },
  big: function () { regen({ big: !R4S.big }); note(R4S.big ? 'More than 200 rows: Rate change now has 238 prices.' : 'Back to the normal rows.'); },
  d14: function () { R4S.today = 14; renderAll(); note('Today is 14 Dec.'); }, d25: function () { R4S.today = 25; renderAll(); note('Today is 25 Dec.'); }, d33: function () { R4S.today = 33; renderAll(); note('Today is 2 Jan.'); },
  batch: function () { var rows = []; workedRows().filter(function (x) { return !x.r.hand && !x.r.noWt && x.p.silver === '92.5% oxidised'; }).slice(0, 12).forEach(function (x) { var nw = Math.round(x.r.price * 1.05 / 10) * 10; rows.push({ key: x.key, code: x.p.code, i: x.i, old: x.r.price, neu: nw, ver: x.r.rv || 0, name: shortName(x.p) + (x.p.sizes.length > 1 ? ', ' + x.r.n : '') }); x.r.pend = nw; syncAgg(x.p); });
    newBatch('prices', { rows: rows, rate: '', practice: S.practice }); renderAll(); note('Ravi sent 12 prices for approval. Open Approvals as Asha.'); }
};
var _wire4 = R3.wire;
R3.wire = function () {
  _wire4();
  [].forEach.call(document.querySelectorAll('[data-r4state]'), function (b) { b.addEventListener('click', function () { var fn = STATE4[b.dataset.r4state]; if (fn) fn(); }); });
  ['owner', 'manager', 'editor'].forEach(function (r) { var e = document.getElementById('r-' + r); if (e) e.addEventListener('change', function () { R4S.ticks = {}; ['phone', 'computer'].forEach(function (k) { F[k].screen.selMode = false; if (F[k].screen.n === 'prices') { F[k].screen.rc = null; F[k].screen.mn = null; } }); renderAll(); }); });
};
var _reset4 = R3.reset;
R3.reset = function () { _reset4(); Object.assign(R4S, { rates: mkRates(), ticks: {}, batches: [], skel: false, countsLoad: false, listFail: false, moreFail: false, reviewFail: false, done: {}, today: 14, gst: false, big: false, size: 151, sort: 'recent' }); };
var _pc4 = R3.practiceChanged;
R3.practiceChanged = function (v) {
  if (v && !S.practice) { R4S._snap = JSON.stringify({ r: R4S.rates, b: R4S.batches, g: R4S.gst }); R4S.ticks = {}; }
  else if (!v && S.practice && R4S._snap) { var o = JSON.parse(R4S._snap); R4S.rates = o.r; R4S.batches = o.b; R4S.gst = o.g; R4S._snap = null; R4S.ticks = {}; }
  ['phone', 'computer'].forEach(function (k) { var sc = F[k].screen; if (sc.n === 'prices') { sc.rc = null; sc.mn = null; } sc.selMode = false; });
  _pc4(v);
};
