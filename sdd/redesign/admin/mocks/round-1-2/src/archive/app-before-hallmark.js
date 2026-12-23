/* ARGIVA admin mocks, rounds 1 and 2. Behaviour and data only; look comes from CSS. All data is made up. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var rupee = function (n) { return n == null ? '–' : '₹' + Number(n).toLocaleString('en-IN'); };
  var money = function (n) { return '₹' + Number(n).toLocaleString('en-IN'); };

  var I = {
    today: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    products: '<path d="M7 4h10l4 5-9 11L3 9z"/><path d="M3 9h18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    prices: '<path d="M7 5h10M7 10h10M7 5c6 0 6 8 0 8l7 6"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M16 16l5 5"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4M12 17v.01"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    chev: '<path d="M9 5l7 7-7 7"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    check: '<path d="M5 12l4 4 10-10"/>',
    approvals: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12l3 3 5-6"/>',
    cats: '<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>',
    staff: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    lists: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    flask: '<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 001.3 2h12.4a1.5 1.5 0 001.3-2L14 9V3"/><path d="M7.5 15h9"/>',
    ret: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 016 6"/>'
  };
  var ic = function (n) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + I[n] + '</svg>'; };

  /* ---------- data (brief 5.3) ---------- */
  var STAFF = { owner: { name: 'Asha', role: 'Owner', ini: 'A' }, manager: { name: 'Ravi', role: 'Manager', ini: 'R' }, editor: { name: 'Meena', role: 'Catalog Editor', ini: 'M' } };
  var ROLE_LABEL = { owner: 'Owner', manager: 'Manager', editor: 'Catalog Editor' };
  var CATS = ['Anklets', 'Chains and Pendants', 'Earrings', 'Bangles and Bracelets', 'Rings', 'Silver Gifting'];
  var PREFIX = { 'Anklets': 'ANK', 'Chains and Pendants': 'CHN', 'Earrings': 'EAR', 'Bangles and Bracelets': 'BNG', 'Rings': 'RNG', 'Silver Gifting': 'GFT' };
  var STATUS_WORD = { live: 'Live', draft: 'Draft', needs: 'Needs price', waiting: 'Waiting', problem: 'Problem' };
  function seed() {
    return {
      products: [
        { code: 'ANK-0142', name: 'Ghungroo anklet pair, 80% silver', status: 'live', price: 2480, stock: 6, photo: true },
        { code: 'ANK-0143', name: 'Plain chain anklet pair, 92.5%', status: 'needs', price: null, stock: 4, photo: true },
        { code: 'EAR-0031', name: 'Peacock jhumka earrings, 92.5%', status: 'draft', price: 3150, stock: 2, photo: false },
        { code: 'RNG-0007', name: 'Rose-gold finish leaf ring (silver underneath), 92.5%', status: 'live', price: 1240, pend: 1290, stock: 5, photo: true },
        { code: 'BNG-0019', name: 'Kada bangle, 80% silver', status: 'live', price: 5900, stock: 1, photo: true },
        { code: 'GFT-0004', name: 'Coin pendant gift box, 92.5%', status: 'problem', price: 1980, pend: 2050, stock: 3, photo: true },
        { code: 'CHN-0011', name: 'Box chain 18 inch, 92.5%', status: 'live', price: 4320, stock: 9, photo: true },
        { code: 'RNG-0012', name: 'Toe ring pair, 60% silver', status: 'draft', price: 640, stock: 12, photo: true }
      ],
      approvals: [
        { id: 1, who: 'Ravi', at: '10:42', code: 'RNG-0007', old: 1240, price: 1290, st: 'pending' },
        { id: 2, who: 'Ravi', at: '10:31', cat: 'Oxidised 92.5%', code: null, st: 'pending' },
        { id: 3, who: 'Ravi', at: '09:58', code: 'GFT-0004', old: 1980, price: 2050, st: 'pending' }
      ],
      counts: { prices: 12, ready: 2, missing: 4, low: 5, live: 142, drafts: 9, archived: 3 },
      recent: ['ANK-0143', 'EAR-0031', 'BNG-0019']
    };
  }
  var S = Object.assign({ role: 'owner', brandNew: false, practice: false, clear: false, frame: 'phone', seq: 13, checked: {}, now: '10:44' }, seed());
  var $root = document.documentElement;

  /* ---------- frame state ---------- */
  function mkFrame(k) { return { k: k, el: null, screen: { n: 'today' }, stack: [], sheet: null, q: '', sel: 0, loading: false, seen: false, toasts: [], qa: null, opener: null }; }
  var F = { phone: mkFrame('phone'), computer: mkFrame('computer') };
  var tid = 0;

  var P = function (code) { return S.products.filter(function (p) { return p.code === code; })[0]; };
  var pending = function () { return S.approvals.filter(function (a) { return a.st === 'pending'; }); };
  var missing = function (p) { var m = []; if (!p.photo) m.push('photo'); if (p.price == null) m.push('price'); return m; };
  var visible = function () { return S.brandNew ? S.products.filter(function (p) { return p.added; }) : S.products; };

  /* ---------- menus per role (brief 1.2) ---------- */
  function bottomItems() {
    var r = S.role, a = [{ id: 'today', l: 'Today', i: 'today', badge: todayBadge() }, { id: 'products', l: 'Products', i: 'products' }, { id: 'add', l: 'Add', i: 'plus', add: true }];
    if (r !== 'editor') a.push({ id: 'prices', l: 'Prices', i: 'prices', badge: S.brandNew || S.clear ? 0 : S.counts.prices });
    a.push({ id: 'more', l: 'More', i: 'more' });
    return a;
  }
  function todayBadge() { return S.brandNew || S.clear ? 0 : S.role === 'editor' ? 0 : S.role === 'owner' ? pending().length : 1; }
  function moreGroups() {
    var r = S.role, g = [];
    if (r !== 'editor') g.push({ t: 'Work', items: [{ id: 'approvals', l: r === 'owner' ? 'Approvals' : 'Sent for approval', i: 'approvals', tail: r === 'owner' ? String(pending().length) : '' }] });
    var shop = [{ id: 'cats', l: 'Categories and charges', i: 'cats', tail: r === 'owner' ? 'Edit' : 'Look' }];
    if (r !== 'editor') shop.push({ id: 'lists', l: 'Size lists and tags', i: 'lists' });
    if (r === 'owner') shop.push({ id: 'settings', l: 'Settings', i: 'settings' });
    g.push({ t: 'Shop set-up', items: shop });
    var ppl = [];
    if (r === 'owner') ppl.push({ id: 'staff', l: 'Staff', i: 'staff' });
    if (r !== 'editor') ppl.push({ id: 'history', l: 'History', i: 'history' });
    if (ppl.length) g.push({ t: 'People and records', items: ppl });
    g.push({ t: 'Always', items: [{ id: 'practice', l: 'Practice', i: 'flask', tail: S.practice ? 'On' : '' }, { id: 'help', l: 'Help', i: 'help' }, { id: 'you', l: 'You', i: 'staff', tail: STAFF[r].name }] });
    return g;
  }
  function railGroups() {
    var r = S.role, ap = pending().length;
    if (r === 'editor') return { main: [{ id: 'today', l: 'Today', i: 'today' }, { id: 'products', l: 'Products', i: 'products' }, { id: 'cats', l: 'Categories', i: 'cats' }] };
    return {
      main: [{ id: 'today', l: 'Today', i: 'today' }, { id: 'products', l: 'Products', i: 'products' }, { id: 'prices', l: 'Prices', i: 'prices', badge: S.brandNew || S.clear ? 0 : S.counts.prices },
        { id: 'approvals', l: r === 'owner' ? 'Approvals' : 'Sent for approval', i: 'approvals', badge: S.brandNew || S.clear ? 0 : (r === 'owner' ? ap : 0) }],
      shop: [{ id: 'cats', l: 'Categories and charges', i: 'cats' }, { id: 'lists', l: 'Size lists and tags', i: 'lists' }].concat(r === 'owner' ? [{ id: 'settings', l: 'Settings', i: 'settings' }] : []),
      people: (r === 'owner' ? [{ id: 'staff', l: 'Staff', i: 'staff' }] : []).concat([{ id: 'history', l: 'History', i: 'history' }])
    };
  }

  /* ---------- Today content (brief 2) ---------- */
  function needsRows() {
    var r = S.role, c = S.counts, ap = pending().length, rows = [];
    if (S.brandNew || S.clear) return rows;
    if (r === 'owner') {
      rows.push({ n: ap, l: ap === 1 ? 'approval waiting' : 'approvals waiting', to: 'approvals', tone: 'waiting' });
      rows.push({ n: c.prices, l: 'prices out of date', to: 'prices', tone: 'needs' });
      rows.push({ n: c.ready, l: 'drafts ready to publish', to: 'products', f: 'draft', tone: 'ink' });
      rows.push({ n: c.missing, l: 'drafts missing something', to: 'products', f: 'draft', tone: 'needs' });
      rows.push({ n: c.low, l: 'low stock', to: 'products', f: 'low', tone: 'ink' });
    } else if (r === 'manager') {
      rows.push({ n: 1, l: 'sent back', to: 'approvals', warn: true, tone: 'problem' });
      rows.push({ n: c.prices, l: 'prices out of date', to: 'prices', tone: 'needs' });
      rows.push({ n: c.ready, l: 'drafts ready to publish', to: 'products', f: 'draft', tone: 'ink' });
      rows.push({ n: c.missing, l: 'drafts missing something', to: 'products', f: 'draft', tone: 'needs' });
      rows.push({ n: c.low, l: 'low stock', to: 'products', f: 'low', tone: 'ink' });
    } else {
      rows.push({ n: 1, l: 'sent back', to: 'products', f: 'all', warn: true, tone: 'problem' });
      rows.push({ n: c.ready + c.missing, l: 'drafts to finish', to: 'products', f: 'draft', tone: 'needs' });
      rows.push({ n: c.low, l: 'low stock to count', to: 'products', f: 'low', tone: 'ink' });
    }
    return rows.filter(function (x) { return x.n > 0; });
  }
  function glance() { return S.brandNew ? 'No products yet.' : (S.role === 'manager' ? '2 sent for approval · ' : '') + S.counts.live + ' live · ' + S.counts.drafts + ' drafts · ' + S.counts.archived + ' archived'; }
  function checklist() {
    var r = S.role;
    var rows = [
      { id: 'c1', l: r === 'manager' ? 'Ask the Owner to set rounding and GST' : 'Set rounding and GST', link: r !== 'manager', to: 'settings' },
      { id: 'c2', l: r === 'manager' ? 'Request a silver category' : 'Add a silver category', link: true, to: 'cats' },
      { id: 'c3', l: 'Add your first product', link: true, to: 'add' }
    ];
    return rows.map(function (x) {
      var on = !!S.checked[x.id] || (x.id === 'c3' && S.products.some(function (p) { return p.added; }));
      var inner = '<span class="tick' + (on ? ' on' : '') + '">' + (on ? ic('check') : '') + '</span><span style="flex:1">' + esc(x.l) + '</span>' + (x.link ? ic('chev') : '');
      return '<li>' + (x.link ? '<button class="check" data-act="check" data-arg="' + x.id + '|' + x.to + '">' + inner + '</button>' : '<div class="check">' + inner + '</div>') + '</li>';
    }).join('');
  }
  function skeleton() {
    var row = '<div class="srow"><span class="bar" style="width:44px;height:30px"></span><span style="flex:1"><span class="bar" style="display:block;width:70%"></span></span><span class="skel-stamp"></span></div>';
    return '<div class="skel" aria-busy="true" aria-label="Loading"><span class="bar" style="width:40%;height:26px"></span><span class="bar" style="width:60%"></span>' + row + row + row + row + '</div>';
  }
  function stamp(s) { return '<span class="stamp" data-s="' + s + '">' + STATUS_WORD[s] + '</span>'; }
  function thumb(p, big) { return '<span class="thumb' + (big ? ' big' : '') + '" aria-hidden="true">' + (p.photo === false ? 'NO<br>PHOTO' : esc(p.code).replace('-', '-<br>')) + '</span>'; }

  function pageH(t, sub) { return '<div class="page-h"><h1 class="h1">' + t + '</h1><div class="rule" aria-hidden="true"></div>' + (sub || '') + '</div>'; }
  function shopState() {
    if (S.role === 'editor') return 'Mon 14 Dec';
    var live = !S.brandNew && S.counts.live > 0;
    return 'Mon 14 Dec · <button class="link shopstate" data-act="go" data-arg="settings|">' + (live ? 'Shop open' : 'Shop has no products yet') + '</button>';
  }
  function reqLine(a) {
    var p = a.code && P(a.code);
    if (!p) return '<span class="chg">"' + esc(a.cat) + '"</span>';
    var d = a.price - a.old, pc = Math.round(Math.abs(d) / a.old * 100);
    return '<span class="chg price">' + money(a.old) + ' → ' + money(a.price) + ' <span class="delta">(' + (d >= 0 ? '+' : '−') + money(Math.abs(d)) + ', ' + pc + '%)</span></span>';
  }
  function reqRow(a, mini) {
    var p = a.code && P(a.code);
    var head = p ? thumb(p) + '<span class="mid"><span class="nm">' + esc(p.name) + '</span><span class="meta"><span class="mono">' + p.code + '</span></span>' + reqLine(a) + '</span>'
      : '<span class="mid"><span class="nm">New category</span>' + reqLine(a) + '</span>';
    var who = '<span class="who">' + a.who + ' · ' + a.at + '</span>';
    var tail = a.st === 'pending'
      ? '<div class="btn-row"><button class="btn primary" data-act="approve" data-arg="' + a.id + '">Approve</button><button class="btn" data-act="sendback" data-arg="' + a.id + '">Send back</button></div>'
      : '<span class="decided" data-d="' + (a.st === 'approved' ? 'ok' : 'back') + '">' + ic(a.st === 'approved' ? 'check' : 'ret') + (a.st === 'approved' ? 'Approved by you · ' : 'Sent back · ') + S.now + '</span>';
    return '<div class="req' + (mini ? ' mini' : '') + '"><div class="req-top">' + head + '</div>' + who + tail + '</div>';
  }
  function todayHTML(f) {
    var rows = needsRows(), comp = f.k === 'computer', r = S.role;
    var head = pageH('Today', '<p class="sub">' + shopState() + '</p>');
    if (f.loading) return pageH('Today') + skeleton();
    var left;
    if (S.brandNew) {
      if (r === 'editor') left = '<p class="empty">No categories yet. The Owner adds them first.</p><button class="link" data-act="practice-on">Practice</button>';
      else left = '<div class="label">Set up the shop</div><ul class="checklist">' + checklist() + '</ul><p style="padding-top:12px">Not sure? <button class="link" data-act="practice-on">Try it in Practice first.</button></p>';
    } else if (!rows.length) left = '<p class="empty">Nothing waiting.</p>';
    else left = '<div class="label">Needs you</div><div class="list">' + rows.map(function (x) {
      return '<button class="need' + (x.warn ? ' warn' : '') + '" data-act="go" data-arg="' + x.to + '|' + (x.f || '') + '"><span class="num cartouche" data-tone="' + (x.tone || 'ink') + '">' + x.n + '</span><span class="lbl">' + esc(x.l) + '</span>' + ic('chev') + '</button>';
    }).join('') + '</div>';
    var right = '';
    if (comp && r === 'owner' && !S.brandNew && !S.clear && pending().length) right += '<div class="label">Waiting for approval</div><div class="list">' + pending().map(function (a) { return reqRow(a, true); }).join('') + '</div>';
    if (!S.brandNew) {
      right += '<div class="label">Pick up where you left off</div><div class="list">' + S.recent.slice(0, 3).map(function (c) {
        var p = P(c); return '<button class="pick" data-act="product" data-arg="' + c + '">' + thumb(p) + '<span class="nm">' + esc(p.name) + '</span>' + stamp(p.status) + '</button>';
      }).join('') + '</div>';
    }
    right += '<p class="sub" style="padding:12px 0">' + esc(glance()) + '</p>';
    right += '<div class="btn-row">' + (comp ? '' : '<button class="btn primary" data-act="add">' + ic('plus') + 'Add product</button>') + (S.brandNew || !S.products.length ? '' : '<button class="btn" data-act="copylast">Copy last product</button>') + '</div>';
    if (S.brandNew && r === 'editor') right = '';
    return head + (comp ? '<div class="cols"><div>' + left + '</div><div>' + right + '</div></div>' : left + right);
  }

  /* ---------- Approvals ---------- */
  function approvalsHTML(f) {
    var h = pageH(S.role === 'owner' ? 'Approvals' : 'Sent for approval');
    if (S.role === 'manager') {
      var mine = [['RNG-0007', 'Rose-gold finish leaf ring', 'New price ₹1,290', 'Waiting for Asha'], [null, 'New category', '"Oxidised 92.5%"', 'Waiting for Asha'], ['GFT-0004', 'Coin pendant gift box', 'New price ₹2,050', 'Sent back · check the price']];
      return h + '<div class="list">' + mine.map(function (m) { return '<div class="req"><div class="req-top">' + (m[0] ? thumb(P(m[0])) : '') + '<span class="mid"><span class="nm">' + esc(m[1]) + '</span>' + (m[0] ? '<span class="meta"><span class="mono">' + m[0] + '</span></span>' : '') + '<span class="chg price">' + esc(m[2]) + '</span></span></div><span class="decided" data-d="' + (/Sent back/.test(m[3]) ? 'back' : 'wait') + '">' + ic(/Sent back/.test(m[3]) ? 'ret' : 'history') + esc(m[3]) + '</span></div>'; }).join('') + '</div>';
    }
    if (S.brandNew) return h + '<p class="empty">Nothing waiting.</p>';
    var list = '<div class="list">' + S.approvals.map(function (a) { return reqRow(a, false); }).join('') + '</div>';
    var n = pending().length;
    var bar = '<div class="actionbar">' + (n ? '<button class="btn primary" data-act="approveall">Approve all shown (' + n + ')</button>' : '<span class="reason">Nothing waiting.</span>') + '</div>';
    return { body: h + list, bar: bar };
  }

  /* ---------- Products ---------- */
  var FILTERS = [['all', 'All'], ['draft', 'Drafts'], ['needs', 'Needs price'], ['low', 'Low stock'], ['live', 'Live']];
  function filterList(f) {
    var flt = f.screen.f || 'all', q = (f.screen.pq || '').toLowerCase();
    return visible().filter(function (p) {
      if (flt === 'draft' && p.status !== 'draft') return false;
      if (flt === 'needs' && p.status !== 'needs') return false;
      if (flt === 'low' && p.stock > 2) return false;
      if (flt === 'live' && p.status !== 'live') return false;
      return !q || (p.name + ' ' + p.code).toLowerCase().indexOf(q) > -1;
    });
  }
  function pendLine(p) { return p.pend != null ? '<span class="pend" data-pend="price">New price waiting: <span class="price">' + money(p.pend) + '</span></span>' : ''; }
  function rowsHTML(f) {
    var l = filterList(f);
    if (!l.length) return '<p class="empty">' + (S.brandNew ? 'No products yet.' : 'Nothing matches.') + '</p>' + (S.brandNew ? '<button class="btn primary" data-act="add">' + ic('plus') + 'Add product</button>' : '');
    if (f.k === 'phone') return '<div class="list">' + l.map(function (p) {
      return '<button class="prow" data-act="product" data-arg="' + p.code + '">' + thumb(p) + '<span class="mid"><span class="nm">' + esc(p.name) + '</span><span class="meta"><span class="mono">' + p.code + '</span>' + stamp(p.status) + '</span>' + pendLine(p) + '</span><span class="end"><span class="price">' + rupee(p.price) + '</span><span>' + (p.stock <= 2 ? '<span class="low">' + p.stock + ' left</span>' : p.stock + ' pcs') + '</span></span></button>';
    }).join('') + '</div>';
    return '<table><thead><tr><th scope="col">Code</th><th scope="col">Product</th><th scope="col">Status</th><th scope="col" class="num-r">Price</th><th scope="col" class="num-r">Stock</th></tr></thead><tbody>' + l.map(function (p) {
      return '<tr' + (f.screen.hl === p.code ? ' class="is-sel"' : '') + '><td><button class="cell mono" data-act="product" data-arg="' + p.code + '">' + p.code + '</button></td><td>' + esc(p.name) + '</td><td>' + stamp(p.status) + pendLine(p) + '</td><td class="num-r price">' + rupee(p.price) + '</td><td class="num-r price">' + (p.stock <= 2 ? '<span class="low">' + p.stock + ' left</span>' : p.stock) + '</td></tr>';
    }).join('') + '</tbody></table>';
  }
  function productsHTML(f) {
    var flt = f.screen.f || 'all';
    var ownSearch = f.k === 'phone' ? '<label class="sr" for="pq-' + f.k + '">Search products</label><input id="pq-' + f.k + '" class="field" data-keep="pq" placeholder="Search name or code" value="' + esc(f.screen.pq || '') + '">' : '';
    return pageH('Products') + '<div class="sticky">' + ownSearch + '<div class="chips" role="group" aria-label="Filter">' +
      FILTERS.map(function (x) { return '<button class="chip" data-act="filter" data-arg="' + x[0] + '" aria-pressed="' + (flt === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div></div><div id="plist-' + f.k + '">' + rowsHTML(f) + '</div>';
  }

  /* ---------- Product page header, preview, stubs ---------- */
  function productHTML(f) {
    var p = P(f.screen.code); if (!p) return '<p class="empty">Not found.</p>';
    var m = missing(p), sec = function (id, t) { return '<section class="sect" id="s-' + f.k + '-' + id + '"><h2 tabindex="-1" data-sec="' + id + '">' + t + '</h2><p class="sub">Comes in Round 3.</p></section>'; };
    var head = '<div class="phead"><div class="crumb"><button class="icon-btn" data-act="back" aria-label="Back">' + ic('back') + '</button><span class="mono">' + p.code + '</span></div><h1 class="h1">' + esc(p.name) + '</h1><div class="row">' + stamp(p.status) + pendLine(p) + '<button class="btn" data-act="preview" data-arg="' + p.code + '">' + ic('eye') + 'Preview</button><button class="icon-btn" data-act="pmore" aria-label="More for this product">' + ic('more') + '</button></div></div>';
    var body = head + sec('photos', 'Photos') + sec('basics', 'Basics') + sec('sizes', 'Sizes and stock') + sec('price', 'Price') + sec('details', 'More details');
    var links = m.length ? '<span class="miss">Missing: </span>' + m.map(function (x, i) { return (i ? ', ' : '') + '<button class="link" data-act="jump" data-arg="' + (x === 'photo' ? 'photos' : 'price') + '">' + x + '</button>'; }).join('') + ic('chev') : 'Ready to publish';
    var pub = p.status === 'live'
      ? '<span class="reason">Live now.</span>'
      : '<button class="btn primary" data-act="publish" data-arg="' + p.code + '" ' + (m.length ? 'aria-disabled="true" aria-describedby="why-' + f.k + '"' : '') + '>Publish</button>';
    var bar = '<div class="ready"><span class="msg">' + links + (m.length ? '<span class="sr" id="why-' + f.k + '">Add ' + m.join(' and ') + ' to publish.</span>' : '') + '</span><button class="btn" data-act="preview" data-arg="' + p.code + '">' + ic('eye') + 'Preview</button>' + pub + '</div>';
    return { body: body, bar: bar };
  }
  function previewHTML(f) {
    var p = P(f.screen.code);
    return { raw: '<div class="pband" role="note"><span>Preview. Customers cannot see this yet.</span><button class="btn" data-act="back">' + ic('close') + 'Close preview</button></div><div class="shop"><div class="inner">' + thumb(p, true) + '<h1 class="h1">' + esc(p.name) + '</h1><p class="price" style="font-size:22px">' + rupee(p.price) + '</p><p>' + esc(p.code) + ' · ' + p.stock + ' in stock</p><p class="sub">Stand-in for the shop page.</p></div></div>' };
  }
  var STUB = { prices: 'Prices', cats: 'Categories and charges', lists: 'Size lists and tags', settings: 'Settings', staff: 'Staff', history: 'History', help: 'Help' };
  function stubHTML(f) { return pageH(STUB[f.screen.n]) + '<p class="stub">Not part of the Round 1 and 2 mocks.</p>'; }

  function componentsHTML(f) {
    var sheetEx = '<div class="sheet static"><div class="sheet-grab"></div><div class="sheet-head"><span class="sheet-title">Sheet title</span><button class="icon-btn" aria-label="Close sheet">' + ic('close') + '</button></div><div class="sheet-body">Sheet body</div><div class="sheet-foot"><button class="btn primary full">Primary action</button></div></div>';
    var sample = { code: 'ANK-0142', name: 'Ghungroo anklet pair', status: 'live', price: 2480, stock: 6, photo: true };
    return '<div class="comp">' + pageH('Component sheet') +
      '<section><h2>Status stamps</h2><div class="stamps">' + ['live', 'draft', 'needs', 'waiting', 'problem'].map(stamp).join('') + '</div><p class="sub" style="padding-top:8px">Pending change on a live product:</p><div>' + stamp('live') + pendLine({ pend: 1290 }) + '</div></section>' +
      '<section><h2>Count boxes</h2><div class="stamps">' + ['waiting', 'needs', 'ink', 'problem'].map(function (t, i) { return '<span class="num cartouche" data-tone="' + t + '" style="font-size:28px">' + (i + 2) + '</span>'; }).join('') + '</div></section>' +
      '<section><h2>Buttons</h2><div class="btn-row"><button class="btn primary">Primary</button><button class="btn">Secondary</button><button class="btn danger">Destructive</button><button class="btn primary" aria-disabled="true" aria-describedby="why-c">Disabled</button></div><p class="reason" id="why-c">Add a photo to publish.</p></section>' +
      '<section><h2>Text input</h2><div class="form"><label>Normal<input class="field" value="Toe ring pair"></label><label>Focus<input class="field is-focus" value="Toe ring pair"></label><label>Error<input class="field" aria-invalid="true" value=""><span class="err">Add a name.</span></label></div></section>' +
      '<section><h2>Table row</h2><table><tbody><tr class="is-sel"><td class="mono">ANK-0142</td><td>Ghungroo anklet pair</td><td>' + stamp('live') + '</td><td class="num-r price">₹2,480</td></tr><tr><td class="mono">RNG-0012</td><td>Toe ring pair</td><td>' + stamp('draft') + '</td><td class="num-r price">₹640</td></tr></tbody></table></section>' +
      '<section><h2>Product card</h2><div class="list"><div class="prow">' + thumb(sample) + '<span class="mid"><span class="nm">' + sample.name + '</span><span class="meta"><span class="mono">' + sample.code + '</span>' + stamp('live') + '</span></span><span class="end"><span class="price">₹2,480</span><span>6 pcs</span></span></div></div></section>' +
      '<section><h2>Bottom sheet</h2>' + sheetEx + '</section>' +
      '<section><h2>Toast</h2><div class="toast" style="position:static;max-width:360px">Approved.<button>Undo</button></div></section>' +
      '<section><h2>Skeleton row</h2><div class="skel"><div class="srow"><span class="bar" style="width:44px;height:30px"></span><span style="flex:1"><span class="bar" style="display:block;width:70%"></span></span><span class="skel-stamp"></span></div></div></section>' +
      '<section><h2>Badge</h2><div class="nav-sample"><button class="nav-btn" style="position:relative">' + ic('today') + 'Today<span class="badge">3</span></button><button class="nav-btn">' + ic('products') + 'Products</button></div></section></div>';
  }

  /* ---------- chrome ---------- */
  function phoneChrome(f, content) {
    var bar = bottomItems().map(function (b) {
      var cur = (f.screen.n === b.id) || (b.id === 'products' && f.screen.n === 'product');
      return '<button class="nav-btn' + (b.add ? ' add' : '') + '" data-act="nav" data-arg="' + b.id + '"' + (cur && !b.add ? ' aria-current="page"' : '') + '>' + ic(b.i) + '<span>' + b.l + '</span>' + (b.badge ? '<span class="badge">' + b.badge + '</span>' : '') + '</button>';
    }).join('');
    return '<div class="app app--phone" ' + (f.sheet ? 'inert' : '') + '><div class="topbar"><button class="icon-btn" data-act="opensearch" aria-label="Search">' + ic('search') + '</button><span class="title h-title">' + titleOf(f) + '</span><button class="icon-btn" data-act="openyou" aria-label="You, ' + STAFF[S.role].name + '"><span class="avatar" data-look-hook="initials">' + STAFF[S.role].ini + '</span></button><button class="icon-btn" data-act="openhelp" aria-label="Help for this screen">' + ic('help') + '</button></div>' + content + '<nav class="bottombar" aria-label="Main">' + bar + '</nav></div>';
  }
  function railBtn(f, b) { var cur = f.screen.n === b.id || (b.id === 'products' && f.screen.n === 'product'); return '<button class="rail-btn" data-act="nav" data-arg="' + b.id + '"' + (cur ? ' aria-current="page"' : '') + '>' + ic(b.i) + '<span>' + b.l + '</span>' + (b.badge ? '<span class="badge inline">' + b.badge + '</span>' : '') + '</button>'; }
  function titleOf(f) { var n = f.screen.n; return n === 'today' ? 'Today' : n === 'products' || n === 'product' ? 'Products' : n === 'approvals' ? (S.role === 'owner' ? 'Approvals' : 'Sent for approval') : n === 'components' ? 'Components' : STUB[n] || ''; }
  function computerChrome(f, content) {
    var g = railGroups(), rail = '<nav class="rail" aria-label="Main"><div class="logo">ARGIVA</div>' + g.main.map(function (b) { return railBtn(f, b); }).join('');
    if (g.shop) rail += '<div class="rail-group">Shop set-up</div>' + g.shop.map(function (b) { return railBtn(f, b); }).join('');
    if (g.people) rail += '<div class="rail-group">People and records</div>' + g.people.map(function (b) { return railBtn(f, b); }).join('');
    rail += '<div class="foot"><button class="rail-btn" data-act="nav" data-arg="practice" data-icon="practice">' + ic('flask') + '<span>Practice</span></button><button class="rail-btn" data-act="nav" data-arg="help">' + ic('help') + '<span>Help</span></button><button class="rail-btn" data-act="nav" data-arg="you"><span class="avatar">' + STAFF[S.role].ini + '</span><span>You</span></button></div></nav>';
    var top = '<div class="topbar">' + (f.screen.n === 'product' ? '<span class="title crumbs"><button class="link" data-act="nav" data-arg="products">Products</button> › <span class="mono">' + f.screen.code + '</span></span>' : '') + '<div class="searchbox"><svg viewBox="0 0 24 24" aria-hidden="true">' + I.search + '</svg><label class="sr" for="sq-c">Search products by name or code</label><input id="sq-c" data-keep="sq" role="combobox" aria-expanded="' + (!!f.q && f.screen.n !== 'products') + '" aria-controls="dd-c" aria-autocomplete="list" autocomplete="off" placeholder="' + (f.screen.n === 'products' ? 'Filter products (press /)' : 'Search name or code (press /)') + '" value="' + esc(f.screen.n === 'products' ? (f.screen.pq || '') : f.q) + '"><div class="dropdown" id="dd-c" role="listbox" aria-label="Search results" ' + (f.q && f.screen.n !== 'products' ? '' : 'hidden') + '>' + (f.screen.n === 'products' ? '' : searchResults(f)) + '</div></div><button class="btn primary" data-act="add">' + ic('plus') + 'Add product</button></div>';
    return '<div class="app app--computer" ' + (f.sheet ? 'inert' : '') + '>' + rail + '<div class="main">' + top + content + '</div></div>';
  }
  function searchResults(f) {
    var q = f.q.trim().toUpperCase(); if (!q) return '';
    var byCode = S.products.filter(function (p) { return p.code.indexOf(q) > -1; });
    var byName = S.products.filter(function (p) { return p.code.indexOf(q) < 0 && p.name.toUpperCase().indexOf(q) > -1; });
    var all = byCode.concat(byName); f.sel = Math.min(f.sel, Math.max(all.length - 1, 0));
    if (!all.length) return '<p style="padding:12px">Nothing found.</p>';
    var out = '', i = 0;
    var group = function (t, arr) { if (!arr.length) return; out += '<div class="menu-group" style="padding:8px 12px 0">' + t + '</div>'; arr.forEach(function (p) { out += '<button role="option" aria-selected="' + (i === f.sel) + '" class="pick' + (i === f.sel ? ' is-sel' : '') + '" data-act="found" data-arg="' + p.code + '"><span class="mono">' + p.code + '</span><span class="nm">' + esc(p.name) + '</span></button>'; i++; }); };
    group('Codes', byCode); group('Names', byName);
    return out;
  }

  /* ---------- sheets ---------- */
  function sheetHTML(f) {
    var s = f.sheet; if (!s) return '';
    var comp = f.k === 'computer', cls = 'sheet' + (comp && s.t !== 'search' ? ' dialog' : '') + (s.t === 'search' && !comp ? ' full' : '');
    var title = '', body = '', foot = '';
    if (s.t === 'more') {
      title = 'More';
      body = moreGroups().map(function (g) { return '<div class="menu-group">' + g.t + '</div>' + g.items.map(function (it) { return '<button class="menu-item" data-act="menu" data-arg="' + it.id + '">' + ic(it.i) + '<span>' + it.l + '</span>' + (it.tail ? '<span class="tail">' + it.tail + '</span>' : '') + '</button>'; }).join(''); }).join('');
    } else if (s.t === 'approveall') {
      var pl = pending(); title = 'Approve ' + pl.length + ' change' + (pl.length === 1 ? '' : 's') + '?';
      body = '<p class="sub">Prices change in the shop as soon as you approve. Nothing is published.</p><div class="sumlist">' + pl.map(function (a) { var pr = a.code && P(a.code); return '<div class="sumrow"><span class="nm">' + esc(pr ? pr.name : 'New category "' + a.cat + '"') + '</span>' + (pr ? '<span class="price">' + money(a.old) + ' → ' + money(a.price) + '</span>' : '') + '</div>'; }).join('') + '</div>';
      foot = '<div class="btn-row"><button class="btn primary" data-act="approveall-confirm">Approve ' + pl.length + '</button><button class="btn" data-act="closesheet">Cancel</button></div>';
    } else if (s.t === 'search') {
      title = 'Search';
      body = '<label class="sr" for="sq-p">Search products by name or code</label><input id="sq-p" class="field" data-keep="sq" autocomplete="off" placeholder="Name or code" value="' + esc(f.q) + '"><div id="sr-p" style="padding-top:8px">' + (f.q ? searchResults(f) : '') + '</div>';
    } else if (s.t === 'help') {
      title = 'Help';
      body = '<p><strong>' + titleOf(f) + '</strong></p><p class="sub" style="padding-top:8px">A short note for this screen goes here. Help topics come in Round 5.</p>';
    } else if (s.t === 'you') {
      var u = STAFF[S.role]; title = 'You';
      body = '<p><span class="avatar">' + u.ini + '</span> ' + u.name + ', ' + u.role + '</p>' + ['Change password', 'Sign out', 'Forget this browser'].map(function (x) { return '<button class="menu-item" data-act="toast" data-arg="Sample only">' + x + '</button>'; }).join('');
    } else if (s.t === 'pmore') {
      title = 'This product'; body = ['Copy product', 'Archive'].map(function (x) { return '<button class="menu-item" data-act="toast" data-arg="Sample only">' + x + '</button>'; }).join('');
    } else if (s.t === 'qa') {
      title = 'Quick add'; var q = f.qa, ok = qaOk(q);
      body = '<form class="form" data-form="qa" novalidate>' +
        '<div><div class="label" style="padding-top:0">Photo</div>' + (q.photo ? '<span class="thumb" aria-hidden="true">PHOTO<br>ADDED</span> <button type="button" class="btn" data-act="qaphoto">Remove photo</button>' : '<button type="button" class="btn" data-act="qaphoto">' + ic('plus') + 'Add photo</button>') + '</div>' +
        '<label>Name<input class="field" name="name" data-qa="name" value="' + esc(q.name) + '"' + (q.err ? ' aria-invalid="true" aria-describedby="qa-err"' : '') + '>' + (q.err ? '<span class="err" id="qa-err">Add a name.</span>' : '') + '</label>' +
        '<label>Category<select class="field" data-qa="cat">' + CATS.map(function (c) { return '<option' + (c === q.cat ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label>' +
        '<label>Price<span class="pre"><span>₹</span><input class="field price" inputmode="numeric" data-qa="price" value="' + esc(q.price) + '"></span></label>' +
        '<div class="qty-wrap"><label for="qa-qty">Quantity</label><div class="stepper"><button type="button" class="btn" data-act="qty" data-arg="-1" aria-label="One less">−</button><input id="qa-qty" class="field price" inputmode="numeric" data-qa="qty" value="' + esc(q.qty) + '"><button type="button" class="btn" data-act="qty" data-arg="1" aria-label="One more">+</button></div></div>' +
        '<details class="more"' + (q.details ? ' open' : '') + '><summary>' + ic('chev') + 'More details (optional)</summary><label>Weight in grams<input class="field price" inputmode="decimal" data-qa="wt" value="' + esc(q.wt) + '"></label></details></form>';
      foot = '<div class="btn-row"><button class="btn" data-act="qasave" data-arg="draft">Save as draft</button><button class="btn primary" data-act="qasave" data-arg="publish" id="qa-pub" aria-describedby="qa-why"' + (ok ? '' : ' aria-disabled="true"') + '>Save and publish</button></div><span class="reason" id="qa-why">' + (ok ? '' : esc(qaWhy(q))) + '</span>';
    }
    return '<div class="scrim" data-act="closesheet"></div><div class="' + cls + '" role="dialog" aria-modal="true" aria-label="' + title + '"><div class="sheet-grab"></div><div class="sheet-head"><span class="sheet-title">' + title + '</span><button class="icon-btn" data-act="closesheet" aria-label="Close">' + ic('close') + '</button></div><div class="sheet-body">' + body + '</div>' + (foot ? '<div class="sheet-foot">' + foot + '</div>' : '') + '</div>';
  }
  function qaOk(q) { return !!(q.name.trim() && q.price && q.photo); }
  function qaWhy(q) { var m = []; if (!q.photo) m.push('a photo'); if (!q.name.trim()) m.push('a name'); if (!q.price) m.push('a price'); return 'Add ' + m.join(', ') + ' to publish.'; }

  /* ---------- render ---------- */
  function renderFrame(f, focusKey) {
    if (!f.el) return;
    var sc = f.screen, content = '', a, isPrev = sc.n === 'preview';
    var wrap = function (inner, bar) { return '<main class="content" id="main-' + f.k + '" tabindex="-1">' + inner + '</main>' + (bar || ''); };
    if (sc.n === 'today') content = wrap(todayHTML(f));
    else if (sc.n === 'approvals') { a = approvalsHTML(f); content = typeof a === 'string' ? wrap(a) : wrap(a.body, a.bar); }
    else if (sc.n === 'products') content = wrap(productsHTML(f));
    else if (sc.n === 'product') { a = productHTML(f); content = typeof a === 'string' ? wrap(a) : wrap(a.body, a.bar); }
    else if (sc.n === 'preview') content = '<main class="content" id="main-' + f.k + '" style="padding:0" tabindex="-1">' + previewHTML(f).raw + '</main>';
    else if (sc.n === 'components') content = wrap(componentsHTML(f));
    else content = wrap(stubHTML(f));
    var inner = isPrev ? '<div class="app app--preview" ' + (f.sheet ? 'inert' : '') + '>' + content + '</div>' : f.k === 'phone' ? phoneChrome(f, content) : computerChrome(f, content);
    var band = S.practice ? '<div class="band"><span>Practice. Nothing here reaches customers.</span><button data-act="practice-off">Exit practice</button></div>' : '';
    var toasts = isPrev ? '' : f.toasts.map(function (t) { return '<div class="toast"><span>' + esc(t.text) + '</span>' + (t.undo ? '<button data-act="undo" data-arg="' + t.id + '">Undo</button>' : '') + '</div>'; }).join('');
    var prevFocus = focusKey || currentKey(f);
    f.el.setAttribute('data-practice', S.practice ? '1' : '0');
    f.el.innerHTML = '<div class="ribbon">SAMPLE DATA, made up</div>' + band + inner + '<div class="toasts" role="status" aria-live="polite">' + toasts + '</div>' + sheetHTML(f);
    var bar = f.el.querySelector('.actionbar, .ready');
    f.el.style.setProperty('--bar-h', bar ? bar.offsetHeight + 'px' : '0px');
    if (prevFocus) restore(f, prevFocus);
  }
  function currentKey(f) {
    var e = document.activeElement; if (!e || !f.el.contains(e)) return null;
    if (e.dataset.keep) return { keep: e.dataset.keep, pos: e.selectionStart };
    if (e.dataset.act) return { act: e.dataset.act, arg: e.dataset.arg };
    if (e.dataset.qa) return { qa: e.dataset.qa };
    return null;
  }
  function restore(f, k) {
    var sel = k.keep ? '[data-keep="' + k.keep + '"]' : k.qa ? '[data-qa="' + k.qa + '"]' : '[data-act="' + k.act + '"]' + (k.arg != null ? '[data-arg="' + k.arg + '"]' : '');
    var els = f.el.querySelectorAll(sel), e = els[0];
    if (e) { e.focus(); if (k.keep && e.setSelectionRange) try { e.setSelectionRange(k.pos, k.pos); } catch (x) {} }
  }
  function renderAll() { renderFrame(F.phone); renderFrame(F.computer); }

  /* ---------- navigation and actions ---------- */
  function visitToday(f) {
    if (f.seen) { f.loading = false; return; }
    f.seen = true; f.loading = true; var t = ++tid; f._t = t;
    setTimeout(function () { if (f._t === t) { f.loading = false; if (f.screen.n === 'today') renderFrame(f); } }, 700);
  }
  function go(f, n, p) {
    f.stack.push(f.screen); if (f.stack.length > 20) f.stack.shift();
    f.screen = Object.assign({ n: n }, p || {}); f.sheet = null;
    if (n === 'today') visitToday(f);
    renderFrame(f, null); focusMain(f);
  }
  function focusMain(f) { var m = f.el.querySelector('main'); if (m && !document.activeElement.closest('.strip')) m.focus({ preventScroll: true }); }
  function reset(f, n) { f.stack = []; f.screen = { n: n }; f.sheet = null; f.q = ''; if (n === 'today') visitToday(f); renderFrame(f, null); }
  function toast(f, text, undo) {
    var t = { id: ++tid, text: text, undo: undo }; f.toasts = [t]; renderFrame(f);
    var arm = function () {
      setTimeout(function () {
        if (f.toasts.indexOf(t) < 0) return;
        var el = f.el.querySelector('.toast'); // stay while hovered or focused
        if (el && (el.matches(':hover') || el.contains(document.activeElement))) return arm();
        f.toasts = f.toasts.filter(function (x) { return x !== t; }); renderFrame(f);
      }, undo ? 10000 : 3000);
    };
    arm();
  }
  function clearToasts() { F.phone.toasts = []; F.computer.toasts = []; }
  function setPractice(v) { S.practice = v; clearToasts(); syncStrip(); renderAll(); }
  function openSheet(f, t, opener) { f.opener = opener || currentKey(f); f.sheet = { t: t }; renderFrame(f, null); var b = f.el.querySelector('.sheet input, .sheet button.icon-btn'); var inp = f.el.querySelector('.sheet input.field'); (inp || b).focus(); }
  function closeSheet(f) { if (!f.sheet) return; f.sheet = null; renderFrame(f, null); if (f.opener) restore(f, f.opener); }
  function openQA(f, pre) {
    f.qa = Object.assign({ name: '', cat: 'Rings', price: '', qty: '1', photo: false, details: false, wt: '', err: false }, pre || {});
    openSheet(f, 'qa');
  }
  function addProduct(f, publish) {
    var q = f.qa; if (!q.name.trim()) { q.err = true; renderFrame(f, { qa: 'name' }); return; }
    if (publish && !qaOk(q)) return;
    var code = PREFIX[q.cat] + '-' + String(S.seq++).padStart(4, '0');
    var p = { code: code, name: q.name.trim(), status: publish ? 'live' : 'draft', price: q.price ? Number(String(q.price).replace(/[^\d]/g, '')) : null, stock: Number(q.qty) || 0, photo: q.photo, added: true };
    S.products.unshift(p); S.recent.unshift(code);
    if (publish) S.counts.live++; else { S.counts.drafts++; if (missing(p).length) S.counts.missing++; else S.counts.ready++; }
    f.sheet = null; f.stack.push(f.screen); f.screen = { n: 'product', code: code };
    renderAll();
    toast(f, publish ? 'Published.' : 'Saved as draft.', null);
    focusMain(f);
  }
  function setApproval(f, ids, st) {
    var snap = JSON.stringify({ a: S.approvals, p: S.products });
    ids.forEach(function (id) {
      var a = S.approvals.filter(function (x) { return x.id === id; })[0]; if (!a || a.st !== 'pending') return;
      a.st = st; var p = a.code && P(a.code);
      if (p) { if (st === 'approved') p.price = a.price; p.pend = null; } // status is never changed by an approval
    });
    var undo = function () { var o = JSON.parse(snap); S.approvals = o.a; S.products = o.p; renderAll(); };
    toast(f, (st === 'approved' ? (ids.length > 1 ? 'Approved ' + ids.length + '. ' : 'Approved. ') : 'Sent back. '), undo);
    renderAll();
  }
  function navTo(f, id) {
    if (id === 'add') return openQA(f);
    if (id === 'more') return openSheet(f, 'more');
    if (id === 'practice') { setPractice(!S.practice); return; }
    if (id === 'you') return openSheet(f, 'you');
    if (id === 'help' && f.k === 'phone') return openSheet(f, 'help');
    if (id === 'today' || id === 'products' || id === 'approvals' || STUB[id]) { f.stack = []; f.screen = { n: id }; f.sheet = null; if (id === 'today') visitToday(f); renderFrame(f, null); focusMain(f); }
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var fe = b.closest('.frame'); if (!fe) return;
    var f = F[fe.dataset.frame], act = b.dataset.act, arg = b.dataset.arg;
    if (b.getAttribute('aria-disabled') === 'true') return;
    switch (act) {
      case 'nav': navTo(f, arg); break;
      case 'menu': if (arg === 'practice') { f.sheet = null; setPractice(!S.practice); } else if (arg === 'you') { f.sheet = { t: 'you' }; renderFrame(f, null); } else if (arg === 'help') { f.sheet = { t: 'help' }; renderFrame(f, null); } else go(f, arg); break;
      case 'go': { var pr = arg.split('|'); if (pr[0] === 'products') go(f, 'products', { f: pr[1] || 'all' }); else go(f, pr[0]); break; }
      case 'check': { var c = arg.split('|'); if (c[1] === 'add') openQA(f); else { S.checked[c[0]] = true; go(f, c[1]); } break; }
      case 'add': openQA(f); break;
      case 'copylast': { var lp = P(S.recent[0]) || S.products[0]; openQA(f, { name: 'Copy of ' + lp.name.split(',')[0], price: lp.price || '', qty: String(lp.stock) }); break; }
      case 'product': go(f, 'product', { code: arg }); break;
      case 'back': { var prev = f.stack.pop(); f.screen = prev || { n: 'today' }; if (f.screen.n === 'today') visitToday(f); renderFrame(f, null); focusMain(f); break; }
      case 'filter': f.screen.f = arg; renderFrame(f); break;
      case 'approve': setApproval(f, [Number(arg)], 'approved'); break;
      case 'sendback': setApproval(f, [Number(arg)], 'sent'); break;
      case 'approveall': if (pending().length) openSheet(f, 'approveall'); break;
      case 'approveall-confirm': f.sheet = null; setApproval(f, pending().map(function (a) { return a.id; }), 'approved'); break;
      case 'openyou': openSheet(f, 'you'); break;
      case 'qty': { var qn = Math.max(0, (Number(f.qa.qty) || 0) + Number(arg)); f.qa.qty = String(qn); renderFrame(f, { act: 'qty', arg: arg }); break; }
      case 'undo': { var t = f.toasts.filter(function (x) { return String(x.id) === arg; })[0]; if (t && t.undo) t.undo(); f.toasts = f.toasts.filter(function (x) { return x !== t; }); renderAll(); break; }
      case 'opensearch': openSheet(f, 'search'); break;
      case 'openhelp': openSheet(f, 'help'); break;
      case 'closesheet': closeSheet(f); break;
      case 'found': f.q = ''; f.sheet = null; f.stack.push(f.screen); f.screen = { n: 'product', code: arg }; renderFrame(f, null); focusMain(f); break;
      case 'preview': go(f, 'preview', { code: arg || f.screen.code }); break;
      case 'pmore': openSheet(f, 'pmore'); break;
      case 'jump': { var h = f.el.querySelector('[data-sec="' + arg + '"]'); if (h) { h.scrollIntoView({ block: 'center' }); h.focus(); } break; }
      case 'publish': { var pp = P(arg), old = pp.status; pp.status = 'live'; S.counts.live++; renderAll(); toast(f, 'Published. ', function () { pp.status = old; S.counts.live--; renderAll(); }); break; }
      case 'qaphoto': f.qa.photo = !f.qa.photo; renderFrame(f, { act: 'qaphoto' }); break;
      case 'qasave': addProduct(f, arg === 'publish'); break;
      case 'practice-on': setPractice(true); break;
      case 'practice-off': setPractice(false); break;
      case 'toast': toast(f, arg); break;
    }
  });
  document.addEventListener('input', function (e) {
    var t = e.target, fe = t.closest && t.closest('.frame'); if (!fe) return; var f = F[fe.dataset.frame];
    if (t.dataset.qa) {
      var k = t.dataset.qa; f.qa[k === 'wt' ? 'wt' : k] = t.value; if (k === 'name' && t.value) f.qa.err = false;
      var pub = f.el.querySelector('#qa-pub'), why = f.el.querySelector('#qa-why'), ok = qaOk(f.qa);
      if (pub) { if (ok) pub.removeAttribute('aria-disabled'); else pub.setAttribute('aria-disabled', 'true'); why.textContent = ok ? '' : qaWhy(f.qa); }
    } else if (t.dataset.keep === 'sq' && f.k === 'computer' && f.screen.n === 'products') {
      f.screen.pq = t.value; f.el.querySelector('#plist-' + f.k).innerHTML = rowsHTML(f);
    } else if (t.dataset.keep === 'sq') {
      f.q = t.value; f.sel = 0;
      var dd = f.el.querySelector('#dd-c'), sr = f.el.querySelector('#sr-p');
      if (dd) { dd.innerHTML = searchResults(f); dd.hidden = !f.q; t.setAttribute('aria-expanded', String(!!f.q)); }
      if (sr) sr.innerHTML = f.q ? searchResults(f) : '';
    } else if (t.dataset.keep === 'pq') {
      f.screen.pq = t.value; f.el.querySelector('#plist-' + f.k).innerHTML = rowsHTML(f);
    }
  });
  document.addEventListener('change', function (e) { var t = e.target; if (t.dataset && t.dataset.qa === 'cat') { var f = F[t.closest('.frame').dataset.frame]; f.qa.cat = t.value; } });
  document.addEventListener('toggle', function (e) { var d = e.target; if (d.matches && d.matches('details.more')) { var f = F[d.closest('.frame').dataset.frame]; if (f.qa) f.qa.details = d.open; } }, true);
  document.addEventListener('submit', function (e) { e.preventDefault(); });

  document.addEventListener('keydown', function (e) {
    var fe = e.target.closest && e.target.closest('.frame'), f = fe && F[fe.dataset.frame];
    if (e.key === 'Escape' && f && f.sheet) { e.preventDefault(); closeSheet(f); return; }
    if (e.key === 'Escape' && f && f.q && e.target.dataset.keep === 'sq' && f.k === 'computer') { f.q = ''; renderFrame(f); return; }
    if (f && f.sheet && e.key === 'Tab') { // focus trap inside the sheet
      var els = [].slice.call(f.el.querySelectorAll('.sheet button, .sheet input, .sheet select, .sheet summary')).filter(function (x) { return !x.disabled && x.offsetParent !== null; });
      if (!els.length) return; var first = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    if (f && e.target.dataset.keep === 'sq' && f.k === 'computer' && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')) {
      var opts = f.el.querySelectorAll('#dd-c [data-act="found"]'); if (!opts.length) return;
      if (e.key === 'Enter') { e.preventDefault(); opts[f.sel].click(); return; }
      e.preventDefault(); f.sel = (f.sel + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
      f.el.querySelector('#dd-c').innerHTML = searchResults(f);
    }
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) {
      e.preventDefault();
      if (visibleFrames().indexOf('computer') > -1) { var i = F.computer.el.querySelector('#sq-c'); if (i) i.focus(); } else if (!F.phone.sheet) openSheet(F.phone, 'search');
    }
  });

  /* ---------- control strip and layout ---------- */
  function visibleFrames() { return window.innerWidth >= 1400 ? ['phone', 'computer'] : [S.frame]; }
  function applyLayout() {
    var vf = visibleFrames();
    ['phone', 'computer'].forEach(function (k) { F[k].el.parentNode.hidden = vf.indexOf(k) < 0; });
    var need = vf.reduce(function (s, k) { return s + (k === 'phone' ? 402 : 1292) + 32; }, 16), vw = window.innerWidth;
    $('.stage').style.setProperty('--zoom', Math.min(1, (vw - 8) / need).toFixed(3));
  }
  function syncStrip() {
    var s = function (id, v) { var e = document.getElementById(id); if (e) e.checked = v; };
    s('t-new', S.brandNew); s('t-prac', S.practice); s('t-clear', S.clear);
    ['owner', 'manager', 'editor'].forEach(function (r) { s('r-' + r, S.role === r); });
    ['phone', 'computer'].forEach(function (r) { s('f-' + r, S.frame === r); });
  }
  function wire() {
    var on = function (id, fn) { var e = document.getElementById(id); if (e) e.addEventListener('change', fn); };
    ['owner', 'manager', 'editor'].forEach(function (r) { on('r-' + r, function () { S.role = r; ['phone', 'computer'].forEach(function (k) { var n = F[k].screen.n; if (r === 'editor' && (n === 'approvals' || n === 'prices' || n === 'settings' || n === 'staff' || n === 'history' || n === 'lists')) F[k].screen = { n: 'today' }; F[k].sheet = null; F[k].stack = []; if (F[k].screen.n === 'today') visitToday(F[k]); }); clearToasts(); renderAll(); }); });
    on('t-new', function (e) { S.brandNew = e.target.checked; renderAll(); });
    on('t-prac', function (e) { setPractice(e.target.checked); });
    on('t-clear', function (e) { S.clear = e.target.checked; renderAll(); });
    ['phone', 'computer'].forEach(function (k) { on('f-' + k, function () { S.frame = k; applyLayout(); }); });
    var c = document.getElementById('go-comp'); if (c) c.addEventListener('click', function () { ['phone', 'computer'].forEach(function (k) { F[k].screen = { n: 'components' }; F[k].sheet = null; renderFrame(F[k]); }); });
    var r = document.getElementById('go-reset'); if (r) r.addEventListener('click', function () { var d = seed(); S.products = d.products; S.approvals = d.approvals; S.counts = d.counts; S.recent = d.recent; S.seq = 13; S.checked = {}; ['phone', 'computer'].forEach(function (k) { F[k].toasts = []; F[k].seen = false; reset(F[k], 'today'); }); });
    window.addEventListener('resize', applyLayout);
  }
  function init() {
    var q = new URLSearchParams(location.search);
    if (q.get('embed')) document.body.classList.add('embed');
    if (q.get('frame')) S.frame = q.get('frame');
    if (q.get('role')) S.role = q.get('role');
    ['phone', 'computer'].forEach(function (k) { F[k].el = document.querySelector('[data-frame="' + k + '"]'); });
    syncStrip(); wire(); applyLayout();
    visitToday(F.phone); visitToday(F.computer); renderAll();
    window.__mock = { S: S, F: F };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
