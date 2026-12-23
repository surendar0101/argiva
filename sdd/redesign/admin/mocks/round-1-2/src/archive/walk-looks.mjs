// Walks the brief's click path (steps 2-9) at phone and computer size. Run: node src/walk-looks.mjs [a|b|c] (generated from walk.mjs)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const req = createRequire('/Users/surendar/Documents/workspace/argiva/apps/web/package.json');
const { chromium } = req('@playwright/test');
const FILES = { a: 'direction-a-bahi.html', b: 'direction-b-hallmark.html', c: 'direction-c-kasauti.html' };
const only = process.argv[2];
let url, look;
const b = await chromium.launch(); const errs = []; let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
async function run(frame, w, h) {
  const pg = await b.newPage({ viewport: { width: w, height: h } });
  pg.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  pg.on('pageerror', (e) => errs.push(String(e)));
  await pg.goto(url);
  const f = pg.locator(`[data-frame="${frame}"]`); const shot = async (n) => { await pg.waitForTimeout(450); await f.screenshot({ path: join(here, 'shots', `${look}-${frame}-${n}.png`) }); };
  const noBigSvg = async (label) => { const big = await f.locator('svg:visible').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), e.parentElement.className]; }).filter((d) => d[0] > 48 || d[1] > 48)); ok(big.length === 0, `${frame} no SVG larger than 48px (${label}) ${JSON.stringify(big.slice(0, 3))}`); };
  const stampsOk = async (label) => { const bad = await f.locator('.stamp:visible').evaluateAll((els) => els.filter((e) => !e.innerText.trim() || getComputedStyle(e).display === 'inline' || e.getBoundingClientRect().height < 16).map((e) => e.className + e.textContent)); ok(bad.length === 0, `${frame} every stamp has visible text (${label}) ${JSON.stringify(bad.slice(0, 3))}`); };
  const toastCount = () => f.locator('.toast').count();
  if (w < 1400) await pg.locator('#f-' + frame).check({ force: true });
  ok(await f.locator('.skel').count() === 1, frame + ' skeleton shows first'); await shot('1-skeleton');
  await f.locator('.need').first().waitFor();
  const words = await f.locator('main').evaluate((m) => { const c = m.cloneNode(true); c.querySelectorAll('.nm,.num,.stamp').forEach((e) => e.remove()); return c.innerText.split(/\s+/).filter((w) => w && !/^[\d\u00B7]+$/.test(w)).length; }) + (frame === 'phone' ? 5 : 0) + 1;
  ok(words <= 60, `${frame} Today owner words ${words} <= 60`); await noBigSvg('today'); await stampsOk('today'); await shot('2-today-owner');
  if (frame === 'phone') { const bx = await f.locator('.need').nth(3).boundingBox(), fb = await f.boundingBox(); ok(bx.y + bx.height < fb.y + fb.height - 60, 'phone shows 4 rows above fold'); }
  const nav = frame === 'phone' ? f.locator('.nav-btn') : f.locator('.rail-btn');
  await f.locator('.need', { hasText: 'approvals waiting' }).click();
  await f.locator('h1', { hasText: 'Approvals' }).waitFor();
  const before = await pg.evaluate(() => JSON.stringify(window.__mock.S.products.map((p) => [p.code, p.status])));
  await f.locator('.req', { hasText: 'RNG-0007' }).getByRole('button', { name: 'Approve', exact: true }).click();
  ok(await f.locator('.toast', { hasText: 'Approved.' }).count() === 1, frame + ' toast with Undo');
  const after = await pg.evaluate(() => JSON.stringify(window.__mock.S.products.map((p) => [p.code, p.status])));
  ok(before === after, 'approving a price changes no product status (CB3)');
  await stampsOk('approvals'); await noBigSvg('approvals'); await shot('3-approved');
  const gAct = f.locator('.req', { hasText: 'GFT-0004' });
  await gAct.getByRole('button', { name: 'Send back', exact: true }).click();
  ok(await toastCount() === 1, frame + ' toasts do not stack (1 after two actions)');
  await f.locator('.toast button', { hasText: 'Undo' }).click();
  ok(await gAct.getByRole('button', { name: 'Approve', exact: true }).count() === 1, 'undo restores the sent-back request');
  // approve all opens a summary sheet first (CB4)
  await f.getByRole('button', { name: /Approve all shown/ }).click();
  ok((await f.locator('.sheet').innerText()).includes('Approve 2 changes?') && (await f.locator('.sheet .sumrow').count()) === 2, frame + ' approve-all summary sheet appears'); await shot('3b-approveall');
  await f.locator('.sheet').getByRole('button', { name: 'Cancel' }).click();
  ok(await f.locator('.sheet').count() === 0 && (await pg.evaluate(() => window.__mock.S.approvals.filter((a) => a.st === 'pending').length)) === 2, 'cancel keeps both pending');
  await nav.filter({ hasText: 'Today' }).first().click(); await f.locator('.need').first().waitFor();
  ok((await f.locator('.need .num').first().innerText()) === '2', 'approvals count dropped to 2');
  // add
  await (frame === 'phone' ? f.locator('.nav-btn.add') : f.getByRole('button', { name: 'Add product' }).first()).click();
  await f.locator('[data-qa="name"]').fill('Toe ring pair'); await f.locator('[data-qa="price"]').fill('640');
  ok(await f.locator('#qa-pub').getAttribute('aria-disabled') === 'true', 'publish disabled with reason: ' + await f.locator('#qa-why').innerText()); await shot('4-quickadd');
  await f.getByRole('button', { name: 'Save as draft' }).click();
  await f.locator('.ready').waitFor(); ok((await f.locator('.ready').innerText()).includes('Missing: photo'), 'header shows Missing: photo'); await shot('5-product');
  await f.locator('.ready').getByRole('button', { name: 'Preview' }).click();
  ok((await f.locator('.pband').innerText()).includes('Customers cannot see this yet'), 'preview band'); await noBigSvg('preview');
  ok((await f.locator('.nav-btn, .rail, .topbar, .toast').count()) === 0, frame + ' preview has no admin bars or toasts (CB11)'); await shot('6-preview');
  await f.getByRole('button', { name: 'Close preview' }).click();
  // search
  if (frame === 'phone') { await f.getByRole('button', { name: 'Search' }).click(); await f.locator('#sq-p').fill('ANK'); }
  else { await pg.keyboard.press('/'); await pg.keyboard.type('ANK'); }
  const first = await f.locator('[data-act="found"]').first().innerText(); ok(first.startsWith('ANK-0142'), 'search ANK codes first: ' + first.replace(/\n/g, ' ')); await shot('7-search');
  await f.locator('[data-act="found"]').first().click();
  ok((await f.locator('h1').innerText()).includes('Ghungroo'), 'search opens ANK-0142');
  // practice
  await f.locator('[data-act="pmore"]').click(); await f.getByRole('button', { name: 'Copy product' }).click(); ok(await toastCount() === 1, frame + ' real-mode toast shown before Practice'); await f.getByRole('button', { name: 'Close' }).click();
  if (frame === 'phone') { await f.locator('.nav-btn', { hasText: 'More' }).click(); await noBigSvg('more sheet'); await shot('8-more'); await f.getByRole('button', { name: /^Practice/ }).click(); }
  else await f.locator('.rail-btn', { hasText: 'Practice' }).click();
  ok(await f.locator('.band').count() === 1, 'practice band'); ok(await toastCount() === 0, frame + ' toasts cleared on entering Practice (CB5)');
  await f.locator('[data-act="pmore"]').click(); await f.getByRole('button', { name: 'Copy product' }).click(); await f.getByRole('button', { name: 'Close' }).click();
  await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Today' }).first().click(); await shot('9-practice');
  await f.getByRole('button', { name: 'Exit practice' }).click(); ok(await f.locator('.band').count() === 0, 'exit practice'); ok(await toastCount() === 0, frame + ' toasts cleared on leaving Practice (CB5)');
  await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Products' }).first().click(); await f.locator('.prow, tbody tr').first().waitFor(); await noBigSvg('products'); await stampsOk('products'); await shot('15-products');
  if (frame === 'computer') ok((await f.locator('input[data-keep="pq"]').count()) === 0 && (await f.locator('input').count()) === 1, 'computer Products has one search box (CB9)');
  await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Today' }).first().click();
  // roles
  await pg.locator('#r-manager').check({ force: true }); await f.locator('.need').first().waitFor();
  ok((await f.locator('.need').first().innerText()).includes('sent back'), 'manager: sent back first'); await shot('10-manager');
  if (frame === 'phone') { await f.locator('.nav-btn', { hasText: 'More' }).click(); const t = await f.locator('.sheet').innerText(); ok(!/Staff|Settings/.test(t), 'manager More has no Staff/Settings'); await f.getByRole('button', { name: 'Close' }).click(); }
  await pg.locator('#r-editor').check({ force: true }); await f.locator('.need').first().waitFor();
  if (frame === 'phone') ok(await f.locator('.nav-btn').count() === 4, 'editor 4 slots'); ok(!(await f.locator('main').innerText()).includes('Prices'), 'editor no price rows'); await shot('11-editor');
  await pg.locator('#r-owner').check({ force: true }); await pg.locator('#t-new').check({ force: true }); await f.locator('.checklist').waitFor(); await noBigSvg('brand-new'); await shot('12-brandnew');
  await pg.locator('#t-new').uncheck({ force: true }); await pg.locator('#t-clear').check({ force: true }); await f.locator('.empty').waitFor(); await shot('13-clear'); await pg.locator('#t-clear').uncheck({ force: true });
  await pg.locator('#go-comp').click(); await noBigSvg('components'); await stampsOk('components'); await shot('14-components');
  if (frame === 'computer') { // keyboard reach + focus visible
    await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
    await f.locator('.rail-btn').first().focus(); let n = 0, seen = new Set();
    for (let i = 0; i < 30; i++) { await pg.keyboard.press('Tab'); seen.add(await pg.evaluate(() => document.activeElement.dataset.act || document.activeElement.id || document.activeElement.tagName)); }
    ok(seen.has('add') && seen.has('go'), 'keyboard reaches Add and Needs-you rows: ' + [...seen].join(','));
    const ol = await pg.evaluate(() => getComputedStyle(document.activeElement).outlineWidth); ok(parseFloat(ol) >= 2, 'focus outline ' + ol);
  }
  // 44px targets
  const small = await f.locator('button:visible, a:visible').evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return e.offsetWidth < 44 || e.offsetHeight < 44; }).map((e) => e.textContent.trim().slice(0, 20) + e.className));
  ok(small.length === 0, 'all targets >= 44px ' + JSON.stringify(small.slice(0, 5)));
  await pg.close();
}
// Tall windows so the whole 390x844 / 1280x800 frame (plus its bezel) is inside the viewport and screenshots are not clipped.
for (const k of ['a', 'b', 'c']) { if (only && only !== k) continue; look = k; url = pathToFileURL(join(here, '..', FILES[k])).href; console.log('=== look', k.toUpperCase()); await run('phone', 1000, 1150); await run('computer', 1500, 1150); }
ok(errs.length === 0, 'no console errors ' + errs.join(' | ')); await b.close();
process.exit(fails ? 1 : 0);
