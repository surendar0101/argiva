// Walks the click path in BOTH modes (light, dark) at phone and computer size. Run: node src/walk.mjs
// Checks: zero console errors, stamps, SVG size, 44px targets, one toast, glyphs/fonts, layout, mode behaviour,
// and the light-vs-dark parity test (same element boxes and text in both modes; only colours differ, look-spec section 7).
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, mkdirSync } from 'node:fs';
import { r3walk } from './walk-r3.mjs';
import { r3bwalk } from './walk-r3b.mjs';
import { r4walk } from './walk-r4.mjs';
import { r5walk } from './walk-r5.mjs';
import { r6walk } from './walk-r6.mjs';
import { r7walk } from './walk-r7.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const req = createRequire('/Users/surendar/Documents/workspace/argiva/apps/web/package.json');
const { chromium } = req('@playwright/test');
const file = join(here, '..', 'direction-hallmark.html');
const url = pathToFileURL(file).href;
mkdirSync(join(here, 'shots'), { recursive: true });
const b = await chromium.launch(); const errs = []; let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const GEO = '.stamp,.cartouche,.nav-btn,.rail-btn,.prow,.need,.btn,.field,.sheet,.toast,.pband,.band,.rule,.ico';
const geo = {}; // geo[frame][step][mode] = list
const FIVE = ['LIVE', 'DRAFT', 'NEEDS PRICE', 'WAITING', 'PROBLEM'];

async function run(mode, frame, w, h) {
  const tag = `${mode}/${frame}`;
  const pg = await b.newPage({ viewport: { width: w, height: h } });
  pg.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load resource/.test(m.text())) errs.push(`${tag}: ${m.text()}`); });
  pg.on('pageerror', (e) => errs.push(`${tag}: ${e}`));
  /* hold the timers that end the Today skeleton (700 ms) and reveal its rows (450, then 90 ms) until 1-skeleton is measured; otherwise the shot races them */
  await pg.addInitScript(() => { const st = window.setTimeout.bind(window), q = []; let held = true; window.setTimeout = (fn, ms, ...a) => (held && [700, 450, 90].includes(ms) ? (q.push([fn, ms, a]), 0) : st(fn, ms, ...a)); window.__release = () => { held = false; q.splice(0).forEach(([fn, ms, a]) => st(fn, ms, ...a)); }; });
  await pg.goto(url + '?mode=' + mode);
  ok(await pg.evaluate(() => document.documentElement.dataset.mode) === mode, `${tag} data-mode is ${mode}`);
  const f = pg.locator(`[data-frame="${frame}"]`);
  const snap = async (n) => {
    /* measure at rest: a toast rises 24px each time it is drawn, so wait for one-shot animations to end (the 0.5px tolerance is unchanged) */
    await f.evaluate((fr) => Promise.all(fr.getAnimations({ subtree: true }).filter((a) => a.effect && a.effect.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => {}))));
    const list = await f.evaluate((fr, sel) => { const o = fr.getBoundingClientRect(); return [...fr.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }).map((e) => { const r = e.getBoundingClientRect(); return [e.className && e.className.baseVal === undefined ? e.className : 'svg', (e.textContent || '').trim().slice(0, 40), +(r.x - o.x).toFixed(1), +(r.y - o.y).toFixed(1), +r.width.toFixed(1), +r.height.toFixed(1)]; }); }, GEO);
    ((geo[frame] ||= {})[n] ||= {})[mode] = list;
  };
  const shot = async (n) => { await pg.waitForTimeout(450); await snap(n); await f.screenshot({ path: join(here, 'shots', `h-${mode}-${frame}-${n}.png`) }); };
  const noBigSvg = async (label) => { const big = await f.locator('svg:visible').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), e.getAttribute('class')]; }).filter((d) => d[0] > 48 || d[1] > 48 || d[2] !== 'ico')); ok(big.length === 0, `${tag} every SVG is .ico and <= 48px (${label}) ${JSON.stringify(big.slice(0, 3))}`); };
  const stampsOk = async (label) => { const bad = await f.locator('.stamp:visible').evaluateAll((els, five) => els.filter((e) => { const t = e.innerText.trim(); const bg = getComputedStyle(e, '::before').backgroundColor; return !five.includes(t.toUpperCase()) || getComputedStyle(e).display === 'inline' || e.getBoundingClientRect().height < 16 || getComputedStyle(e).color === bg; }).map((e) => e.className + e.textContent), FIVE); ok(bad.length === 0, `${tag} every stamp is one of five words, not inline, text differs from its inside (${label}) ${JSON.stringify(bad.slice(0, 3))}`); };
  const toastCount = () => f.locator('.toast').count();
  const rowsFit = async (label) => { if (frame !== 'phone') return; const bad = await f.locator('.prow').evaluateAll((rows) => rows.filter((r) => { const nm = r.querySelector('.nm'), mt = r.querySelector('.meta'); return nm.getBoundingClientRect().height > 26 || mt.scrollWidth > mt.clientWidth + 1 || mt.getBoundingClientRect().height > 28; }).map((r) => r.querySelector('.nm').textContent)); ok(bad.length === 0, `${tag} phone rows keep name and code+stamp on one line each (${label}) ${JSON.stringify(bad)}`); };
  if (w < 1400) await pg.locator('#f-' + frame).check({ force: true });
  ok(await f.locator('.skel').count() === 1, tag + ' skeleton shows first'); await shot('1-skeleton'); await pg.evaluate(() => window.__release());
  await f.locator('.need').first().waitFor(); await f.locator('.r5needs:not(.skel)').waitFor(); /* r5: rows load one by one */
  const words = await f.locator('main').evaluate((m) => { const c = m.cloneNode(true); c.querySelectorAll('.nm,.num,.stamp').forEach((e) => e.remove()); return c.innerText.split(/\s+/).filter((x) => x && !/^[\d·]+$/.test(x)).length; }) + (frame === 'phone' ? 5 : 0) + 1;
  ok(words <= 60, `${tag} Today owner words ${words} <= 60`); await noBigSvg('today'); await stampsOk('today'); await rowsFit('today'); await shot('2-today-owner');
  if (frame === 'phone') { const bx = await f.locator('.need').nth(3).boundingBox(), fb = await f.boundingBox(); ok(bx.y + bx.height < fb.y + fb.height - 60, tag + ' phone shows 4 rows above fold'); }
  // active marker: brass ::before and a filled icon (spec 7.3)
  const cur = f.locator(frame === 'phone' ? '.nav-btn[aria-current=page]' : '.rail-btn[aria-current=page]');
  const mk = await cur.evaluate((e) => { const t = document.createElement('i'); t.style.color = 'var(--mark)'; document.body.appendChild(t); const want = getComputedStyle(t).color; t.remove(); return { bg: getComputedStyle(e, '::before').backgroundColor, want, d: e.querySelector('svg path').getAttribute('d'), n: e.textContent.trim() }; });
  const filledD = await pg.evaluate((n) => { const I = window.__mock.I; return n === 'Today' ? I['today-fill'] : null; }, mk.n.replace(/\d+$/, '').trim());
  ok(mk.bg === mk.want && mk.d === filledD, `${tag} active nav marker is --mark and icon is the filled variant`);
  const nav = frame === 'phone' ? f.locator('.nav-btn') : f.locator('.rail-btn');
  await f.locator('.need', { hasText: 'approvals waiting' }).click();
  await f.locator('h1', { hasText: 'Approvals' }).waitFor();
  const before = await pg.evaluate(() => JSON.stringify(window.__mock.S.products.map((p) => [p.code, p.status])));
  await f.locator('.req', { hasText: 'RNG-0007' }).getByRole('button', { name: 'Approve', exact: true }).click();
  await f.locator('.sheet').getByRole('button', { name: 'Approve', exact: true }).click(); /* r5 fix: one confirm before it goes live */
  await f.locator('.toast', { hasText: 'Approved.' }).waitFor(); /* r5: the button reads Approving… first */
  ok(await f.locator('.toast', { hasText: 'Approved.' }).count() === 1 && await f.locator('.toast button', { hasText: 'Undo' }).count() === 0, tag + ' Approved toast with no Undo (D5)');
  const after = await pg.evaluate(() => JSON.stringify(window.__mock.S.products.map((p) => [p.code, p.status])));
  ok(before === after, tag + ' approving a price changes no product status (CB3)');
  await stampsOk('approvals'); await noBigSvg('approvals'); await shot('3-approved');
  const gAct = f.locator('.req', { hasText: 'GFT-0004' });
  await gAct.getByRole('button', { name: 'Send back', exact: true }).click(); /* r5: asks for an optional reason first */
  await f.locator('.sheet').getByRole('button', { name: 'Send back', exact: true }).click(); await f.locator('.toast', { hasText: 'Sent back.' }).waitFor();
  ok(await toastCount() === 1, tag + ' toasts do not stack (1 after two actions)');
  await f.getByRole('button', { name: /Approve all shown/ }).click();
  ok((await f.locator('.sheet').innerText()).includes('Approve 1 change?') && (await f.locator('.sheet .sumrow').count()) === 1, tag + ' approve-all summary sheet appears'); await shot('3b-approveall');
  await f.locator('.sheet').getByRole('button', { name: 'Go back' }).click();
  ok(await f.locator('.sheet').count() === 0 && (await pg.evaluate(() => window.__mock.S.approvals.filter((a) => a.st === 'pending').length)) === 1, tag + ' cancel keeps it pending');
  await nav.filter({ hasText: 'Today' }).first().click(); await f.locator('.need').first().waitFor();
  ok((await f.locator('.need .num').first().innerText()) === '1', tag + ' approvals count dropped to 1');
  // add; the future Scan slot is hidden by default and appears only with the strip checkbox
  await (frame === 'phone' ? f.locator('.nav-btn.add') : f.getByRole('button', { name: 'Add product' }).first()).click();
  ok(await f.locator('[data-future=scan]:visible').count() === 0, tag + ' Scan slots hidden by default');
  await f.locator('[data-fid="qa-name"]').fill('Toe ring pair'); await f.locator('[data-fid="qa-price"]').fill('640');
  ok(await f.locator('#qa-pub').getAttribute('aria-disabled') === 'true', tag + ' publish disabled with reason: ' + await f.locator('#qa-why').innerText()); await shot('4-quickadd');
  await pg.locator('#t-future').check({ force: true });
  ok(await f.locator('[data-future=scan]:visible').count() >= 1, tag + ' Scan slot appears when the strip checkbox is on (' + await f.locator('[data-future=scan]:visible').count() + ' visible)');
  await f.locator('[data-scan]').fill('ank-0142'); ok((await f.locator('[data-scan-note]').innerText()).includes('Already in the shop: ANK-0142'), tag + ' Quick add Scan slot resolves a code through findPiece');
  await f.locator('[data-scan]').fill(''); await pg.locator('#t-future').uncheck({ force: true });
  await f.getByRole('button', { name: 'Save as draft' }).click();
  await f.locator('.ready').waitFor(); ok(/Missing:\s*photo/.test(await f.locator('.ready').innerText()), tag + ' header shows Missing: photo'); await shot('5-product');
  await f.locator('.ready').getByRole('button', { name: 'Preview' }).click();
  ok((await f.locator('.pband').innerText()).includes('Customers cannot see this yet'), tag + ' preview band'); await noBigSvg('preview');
  ok((await f.locator('.nav-btn, .bottombar, .rail, .topbar, .toast').count()) === 0, tag + ' preview has no admin bars or toasts (CB11)');
  const pv = await f.evaluate((fr) => { const sh = fr.querySelector('.shop'), cs = getComputedStyle(sh), t = document.createElement('i'); document.body.appendChild(t); t.style.color = 'rgb(238, 241, 248)'; /* r6: the shop wears Chandni, not white */ const white = getComputedStyle(t).color; t.remove(); const p = fr.querySelector('.pband'); return { shopBg: cs.backgroundColor, white, pbandText: getComputedStyle(p).textAlign, closeH: p.querySelector('.btn').offsetHeight }; });
  ok(pv.shopBg === pv.white && pv.pbandText === 'left' && pv.closeH >= 44, `${tag} preview: shop area stays light, band text left-aligned, Close preview >= 44px`);
  ok(await f.getByRole('button', { name: 'Close preview' }).count() === 1, tag + ' button is named Close preview');
  await shot('6-preview');
  await f.getByRole('button', { name: 'Close preview' }).click();
  if (frame === 'phone') { await f.getByRole('button', { name: 'Search' }).click(); await f.locator('#sq-p').fill('ANK'); }
  else { await pg.keyboard.press('/'); await pg.keyboard.type('ANK'); }
  const first = await f.locator('[data-act="found"]').first().innerText(); ok(first.startsWith('ANK-0142'), tag + ' search ANK codes first (findPiece): ' + first.replace(/\n/g, ' ')); await shot('7-search');
  await f.locator('[data-act="found"]').first().click();
  await f.locator('h1', { hasText: 'Ghungroo' }).waitFor(); ok(true, tag + ' search opens ANK-0142');
  await f.locator('[data-act="pmore"]').click(); await f.getByRole('button', { name: 'Copy product' }).click(); await f.getByRole('button', { name: 'Make a copy' }).click(); await f.locator('.toast').waitFor(); ok(await toastCount() === 1, tag + ' real-mode toast shown before Practice');
  if (frame === 'phone') { await f.locator('.nav-btn', { hasText: 'More' }).click(); await noBigSvg('more sheet'); await shot('8-more'); await f.getByRole('button', { name: /^Practice/ }).click(); }
  else await f.locator('.rail-btn', { hasText: 'Practice' }).click();
  ok(await f.locator('.band').count() === 1, tag + ' practice band'); ok(await toastCount() === 0, tag + ' toasts cleared on entering Practice (CB5)');
  await f.locator('[data-act="pmore"]').click(); await f.getByRole('button', { name: 'Copy product' }).click(); await f.getByRole('button', { name: 'Make a copy' }).click(); await f.locator('.toast', { hasText: 'Practice: copied' }).waitFor();
  await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Today' }).first().click(); await f.locator('.need').first().waitFor();
  const pr = await f.evaluate((fr) => { const tok = (n) => { const t = document.createElement('i'); t.style.background = `var(${n})`; document.body.appendChild(t); const c = getComputedStyle(t).backgroundColor; t.remove(); return c; }; return { band: getComputedStyle(fr.querySelector('.band')).backgroundColor, bandTok: tok('--band-bg'), vband: tok('--vband-bg'), hatch: getComputedStyle(fr.querySelector('.app')).backgroundImage, bezel: getComputedStyle(fr).borderTopStyle, strip: getComputedStyle(fr.querySelector('.band'), '::after').backgroundImage }; });
  ok(pr.band === pr.bandTok && pr.band !== pr.vband, tag + ' Practice band colour differs from Preview band colour');
  ok(/repeating-linear-gradient/.test(pr.hatch) && pr.bezel === 'dashed' && /repeating-linear-gradient/.test(pr.strip), tag + ' Practice hatch, hatch strip and dashed bezel present');
  // changing the mode inside Practice keeps you there (spec 5.8)
  const other = mode === 'light' ? 'dark' : 'light';
  await pg.evaluate((m) => window.__setMode(m), other); await pg.waitForTimeout(100);
  ok(await f.locator('.band').count() === 1 && await pg.evaluate(() => document.documentElement.dataset.mode) === other, tag + ' switching mode inside Practice keeps Practice on');
  await pg.evaluate((m) => window.__setMode(m), mode); await pg.waitForTimeout(100);
  await shot('9-practice');
  await f.getByRole('button', { name: 'Exit practice' }).click(); ok(await f.locator('.band').count() === 0, tag + ' exit practice'); ok(await toastCount() === 0, tag + ' toasts cleared on leaving Practice (CB5)');
  await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Products' }).first().click(); await f.locator('.prow, tbody tr').first().waitFor();
  // open a product and come back: the table then shows one selected row (fill plus brass edge)
  await f.locator('[data-act="product"]').first().click(); await f.locator('.ready, .phead').first().waitFor(); await f.locator('[data-act="back"]').first().click(); await f.locator('.prow, tbody tr').first().waitFor();
  if (frame === 'computer') { const sel = await f.locator('tr.is-sel').evaluate((e) => { const t = document.createElement('i'); const tok = (n) => { t.style.background = `var(${n})`; document.body.appendChild(t); const c = getComputedStyle(t).backgroundColor; return c; }; const s = tok('--sel-bg'), m = tok('--mark'); t.remove(); return { bg: getComputedStyle(e).backgroundColor, sel: s, shadow: getComputedStyle(e.querySelector('td')).boxShadow, mark: m }; }); ok(sel.bg === sel.sel && sel.shadow.includes(sel.mark) && /inset/.test(sel.shadow), tag + ' selected table row has --sel-bg fill and the inset --mark edge'); }
  await noBigSvg('products'); await stampsOk('products'); await rowsFit('products'); await shot('15-products');
  if (frame === 'computer') ok((await f.locator('input[data-keep="pq"]').count()) === 0 && (await f.locator('input').count()) === 1, tag + ' computer Products has one search box (CB9)');
  // glyph and font checks (7.5), after the rupee sign is on screen
  const fx = await pg.evaluate(async () => {
    await document.fonts.load('16px "Schibsted Grotesk"', '₹'); await document.fonts.load('12px "Martian Mono"', '₹'); await document.fonts.ready;
    const c = document.createElement('canvas').getContext('2d'), wd = (fam) => { c.font = `16px ${fam}`; return c.measureText('₹').width; };
    const price = [...document.querySelectorAll('.price')].filter((e) => e.getBoundingClientRect().width).map((e) => getComputedStyle(e).fontFamily);
    const small = [...document.querySelectorAll('[data-frame] *')].filter((e) => { if (!e.getBoundingClientRect().width || e.closest('.sr') || e.classList.contains('sr')) return false; const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!own) return false; const fs = parseFloat(getComputedStyle(e).fontSize); if (fs >= 13) return false; if (e.matches('.badge,.ribbon,.thumb,.rail-group,.menu-group') || e.closest('.thumb')) return false; if (e.matches('.prow .meta .mono') && fs >= 12) return false; return true; }).map((e) => e.className + ':' + getComputedStyle(e).fontSize);
    return { s: document.fonts.check('16px "Schibsted Grotesk"', '₹'), m: document.fonts.check('12px "Martian Mono"', '₹'), body: document.fonts.check('16px "Schibsted Grotesk"'), diff: wd('"Schibsted Grotesk"') !== wd('"Rupee Fallback"'), price, small };
  });
  if (fx.body) { ok(fx.s && fx.m && fx.diff, `${tag} ₹ drawn by Schibsted Grotesk and Martian Mono (check ${fx.s}/${fx.m}, differs from fallback ${fx.diff})`); } else console.log('warn', tag, 'Google Fonts not reachable: skipped the glyph check');
  ok(fx.price.length > 0 && !fx.price.some((x) => /^"?Martian/.test(x)), tag + ' no .price in Martian Mono');
  ok(fx.small.length === 0, tag + ' no text under 13px apart from badge, ribbon, thumb, group labels, phone codes ' + JSON.stringify([...new Set(fx.small)].slice(0, 5)));
  await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Today' }).first().click();
  await pg.locator('#r-manager').check({ force: true }); await f.locator('.need').first().waitFor();
  ok((await f.locator('.need').first().innerText()).includes('sent back'), tag + ' manager: sent back first'); await shot('10-manager');
  if (frame === 'phone') { await f.locator('.nav-btn', { hasText: 'More' }).click(); const t = await f.locator('.sheet').innerText(); ok(!/Staff|Settings/.test(t), tag + ' manager More has no Staff/Settings'); await f.getByRole('button', { name: 'Close' }).click(); }
  await pg.locator('#r-editor').check({ force: true }); await f.locator('.need').first().waitFor();
  if (frame === 'phone') ok(await f.locator('.nav-btn').count() === 4, tag + ' editor 4 slots'); ok(!(await f.locator('main').innerText()).includes('Prices'), tag + ' editor no price rows'); await shot('11-editor');
  await pg.locator('#r-owner').check({ force: true }); await pg.locator('#t-new').check({ force: true }); await f.locator('.checklist').waitFor(); await noBigSvg('brand-new'); await shot('12-brandnew');
  await pg.locator('#t-new').uncheck({ force: true }); await pg.locator('#t-clear').check({ force: true }); await f.locator('.empty').waitFor(); await shot('13-clear'); await pg.locator('#t-clear').uncheck({ force: true });
  await pg.locator('#go-comp').click(); await noBigSvg('components'); await stampsOk('components');
  ok(!/NaN/.test(await f.locator('main').innerText()), tag + ' component sheet has no NaN'); await shot('14-components');
  await r3walk({ pg, f, frame, mode, tag, ok, shot, noBigSvg, stampsOk });
  await r3bwalk({ pg, f, frame, mode, tag, ok, shot, noBigSvg, stampsOk });
  await r4walk({ pg, f, frame, mode, tag, ok, shot, noBigSvg, stampsOk });
  await r5walk({ pg, f, frame, mode, tag, ok, shot, noBigSvg, stampsOk });
  await r6walk({ pg, f, frame, mode, tag, ok, shot, noBigSvg, stampsOk });
  await r7walk({ pg, f, frame, mode, tag, ok, shot });
  if (frame === 'computer') {
    await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
    await f.locator('.rail-btn').first().focus(); const seen = new Set();
    for (let i = 0; i < 30; i++) { await pg.keyboard.press('Tab'); seen.add(await pg.evaluate(() => document.activeElement.dataset.act || document.activeElement.id || document.activeElement.tagName)); }
    ok(seen.has('add') && seen.has('go'), tag + ' keyboard reaches Add and Needs-you rows');
    /* measured on a control inside the admin, at full size: this window shrinks the frame to 84%, which rounds a 2px ring to 1.19px */
    await f.locator('.rail-btn').first().focus(); await pg.keyboard.press('Tab');
    const ol = await pg.evaluate(() => { const st = document.querySelector('.stage'), z = st.style.getPropertyValue('--zoom'), e = document.activeElement; st.style.setProperty('--zoom', 1); const c = getComputedStyle(e), r = { w: c.outlineWidth, s: c.outlineStyle, inside: !!e.closest('[data-frame="computer"]') }; st.style.setProperty('--zoom', z); return r; });
    ok(ol.inside && ol.s === 'solid' && parseFloat(ol.w) >= 2, tag + ' focus outline ' + JSON.stringify(ol));
  }
  /* find and measure in one step: a redraw in between leaves replaced buttons that measure 0 */
  const small = await f.evaluate((fr) => [...fr.querySelectorAll('button, a')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }).filter((e) => e.offsetWidth < 44 || e.offsetHeight < 44).map((e) => e.textContent.trim().slice(0, 20) + e.className));
  ok(small.length === 0, tag + ' all targets >= 44px ' + JSON.stringify(small.slice(0, 5)));
  await pg.close();
}

// Tall windows so the whole 390x844 / 1280x800 frame (plus its bezel) is inside the viewport and screenshots are not clipped.
const ONLY = process.env.ONLY || ''; // e.g. ONLY=light/phone runs a single pass (parity then needs both modes)
// The four passes run side by side, each in its own browser context (they share nothing but the result lists).
const PASSES = ['light', 'dark'].flatMap((mode) => [[mode, 'phone', 1000, 1150], [mode, 'computer', 1500, 1150]]).filter(([m, fr]) => !ONLY || ONLY === m + '/' + fr);
await Promise.all(PASSES.map(async (p) => { const t0 = Date.now(); await run(...p); console.log(`time ${p[0]}/${p[1]} ${Math.round((Date.now() - t0) / 1000)} s`); }));

// Parity: light against dark (only the palette flips)
for (const frame of Object.keys(geo)) for (const [step, m] of Object.entries(geo[frame])) {
  const L = m.light, D = m.dark; if (!L || !D) { ok(false, `parity ${frame} ${step}: missing a mode`); continue; }
  let bad = L.length !== D.length ? `count ${L.length} vs ${D.length}` : '';
  if (!bad) for (let i = 0; i < L.length && !bad; i++) { const a = L[i], c = D[i]; if (a[0] !== c[0] || a[1] !== c[1] || [2, 3, 4, 5].some((k) => Math.abs(a[k] - c[k]) > 0.5)) bad = `#${i} ${JSON.stringify(a)} vs ${JSON.stringify(c)}`; }
  ok(!bad, `parity ${frame} ${step}: ${L.length} elements, same boxes and text in light and dark ${bad}`);
}

// Mode behaviour (7.7): system default, storage, live system change, no flash, no animation on switch, network
async function modeTests() {
  for (const scheme of ['dark', 'light']) {
    const cx = await b.newContext({ colorScheme: scheme, viewport: { width: 1000, height: 1150 } }); const pg = await cx.newPage(); const reqs = [];
    pg.on('request', (r) => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) reqs.push(u); }); pg.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load resource/.test(m.text())) errs.push('mode: ' + m.text()); }); pg.on('pageerror', (e) => errs.push('mode: ' + e));
    await pg.addInitScript(() => { window.__anim = 0; document.addEventListener('animationstart', () => window.__anim++, true); });
    await pg.goto(url, { waitUntil: 'domcontentloaded' });
    const early = await pg.evaluate(() => { const t = document.createElement('i'); t.style.background = 'var(--stage-bg)'; document.documentElement.appendChild(t); const c = getComputedStyle(t).backgroundColor; t.remove(); return { m: document.documentElement.dataset.mode, body: getComputedStyle(document.body).backgroundColor, stage: c, pref: document.documentElement.dataset.modePref }; });
    ok(early.m === scheme && early.pref === 'system' && early.body === early.stage, `mode: OS ${scheme} with no storage gives data-mode=${scheme} before first paint, body background is --stage-bg`);
    const src = readFileSync(file, 'utf8'); ok(src.indexOf('<script>') < src.indexOf('<style>') && src.indexOf('<script>') < src.indexOf('fonts.googleapis.com/css2'), 'mode: inline script comes before every stylesheet');
    await pg.waitForSelector('.need'); await pg.waitForTimeout(900); await pg.evaluate(() => { window.__anim = 0; }); const to = scheme === 'dark' ? 'light' : 'dark';
    await pg.locator('#m-' + to).check({ force: true }); ok(await pg.evaluate(() => document.documentElement.dataset.mode) === to, `mode: choosing ${to} applies it`);
    await pg.waitForTimeout(300); ok(await pg.evaluate(() => window.__anim) === 0, 'mode: switching starts no animation (' + await pg.evaluate(() => window.__anim) + ' animationstart events)');
    await pg.reload({ waitUntil: 'domcontentloaded' }); ok(await pg.evaluate(() => document.documentElement.dataset.mode) === to, `mode: ${to} survives a reload (storage)`);
    await pg.waitForSelector('.need'); await pg.locator('#m-system').check({ force: true });
    await pg.emulateMedia({ colorScheme: scheme === 'dark' ? 'light' : 'dark' }); await pg.waitForTimeout(200);
    ok(await pg.evaluate(() => document.documentElement.dataset.mode) === (scheme === 'dark' ? 'light' : 'dark'), 'mode: System follows the OS live without a reload');
    ok(await pg.locator('#m-system').isChecked(), 'mode: System stays selected');
    ok(reqs.every((u) => /fonts\.googleapis\.com|fonts\.gstatic\.com/.test(u)), 'mode: only Google Fonts requests ' + JSON.stringify(reqs.filter((u) => !/fonts\.g/.test(u)).slice(0, 3)));
    await cx.close();
  }
  // preview in the other mode: band follows the mode, shop stays light
}
await modeTests();

// token discipline (7.4)
const css = readFileSync(join(here, 'theme-hallmark.css'), 'utf8').split('\n'); let inMode = false; const hexOut = [];
css.forEach((l, i) => { if (/^:root\[data-look="h"\]\[data-mode=/.test(l)) inMode = true; if (/^}/.test(l)) { inMode = false; return; } if (/^:root\[data-look="h"\] \[data-shoplook="(quiet|warm|bold)"\]\{--shop-[^{}]*\}/.test(l)) return; /* the other shop looks: fixed colours, the same in both modes */ if (!inMode && /#[0-9A-Fa-f]{3,8}\b/.test(l)) hexOut.push(i + 1); });
ok(hexOut.length === 0, 'theme-hallmark.css has hex colours only inside the two [data-mode] blocks and the three shop look lines ' + hexOut.join(','));
ok(!/#[0-9A-Fa-f]{3,8}\b/.test(readFileSync(join(here, 'base.css'), 'utf8')), 'base.css has no hex colours');
ok(!/font-stretch:var\(--(compact|head)-stretch/.test(readFileSync(join(here, 'base.css'), 'utf8') + readFileSync(join(here, 'theme-hallmark.css'), 'utf8')), 'no font-stretch var(--compact|head-stretch) left');
ok(errs.length === 0, 'no console errors in all 4 runs: ' + errs.join(' | ')); await b.close();
process.exit(fails ? 1 : 0);
