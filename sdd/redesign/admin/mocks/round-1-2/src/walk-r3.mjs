// Round 3, Option 1: walks the spec's click path (Quick add, product page, autosave, edge states, roles, Copy, Archive, Preview, Practice).
// Called from walk.mjs once per mode and frame. Shots: src/shots/h-<mode>-<frame>-r3-NN-*.png.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
export async function r3walk({ pg, f, frame, mode, tag, ok, shot, noBigSvg, stampsOk }) {
  const phone = frame === 'phone';
  const fid = (id) => f.locator(`[data-fid="${id}"]`);
  const st = async (s) => { await pg.locator('.statesmenu:not(.r4menu):not(.r5menu):not(.r7menu) summary').click(); await pg.locator(`[data-state="${s}"]`).click(); await pg.locator('.statesmenu:not(.r4menu):not(.r5menu):not(.r7menu) summary').click(); };
  const t44 = async (l) => { const bad = await f.locator('button:visible, a:visible').evaluateAll((els) => els.filter((e) => e.offsetWidth < 44 || e.offsetHeight < 44).map((e) => (e.textContent.trim().slice(0, 18) || e.getAttribute('aria-label')) + '.' + e.className)); ok(bad.length === 0, `${tag} r3 targets >= 44px (${l}) ${JSON.stringify(bad.slice(0, 4))}`); };
  const svgs = async (l) => noBigSvg('r3 ' + l);
  const txt = (loc) => loc.innerText();
  const words = async (l) => { const t = await pg.evaluate(() => document.body.innerText); ok(!/By piece|By count|Calculator|Piece rate|Composition/i.test(t), `${tag} r3 no banned words (${l})`); };
  const addBtn = phone ? f.locator('.nav-btn.add') : f.getByRole('button', { name: 'Add product' }).first();
  const sheetBtn = (n) => f.locator('.sheet').getByRole('button', { name: n, exact: true });
  const open = async (code) => { await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Products' }).first().click(); await f.locator('.prow, tbody tr').first().waitFor(); await f.locator(`[data-act="product"][data-arg="${code}"]`).first().click(); await f.locator('.ready').waitFor(); };
  const saved = async (key) => { await f.locator(`[data-fst="${key}"]`).filter({ hasText: /Saved/ }).waitFor(); };
  const closeToast = async () => { await pg.waitForTimeout(50); };

  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
  ok(await pg.evaluate(() => window.__mock.S.products.find((p) => p.code === 'GFT-0004').status) === 'live', `${tag} L1 GFT-0004 is LIVE`);
  await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Products' }).first().click(); await f.locator('.prow, tbody tr').first().waitFor();
  const gft = f.locator(phone ? '.prow' : 'tbody tr').filter({ hasText: 'GFT-0004' });
  ok((await gft.innerText()).includes('LIVE') && (await gft.innerText()).includes('₹2,050 waiting for Asha'), `${tag} L1 GFT-0004 shows LIVE with the pending line`);
  if (!phone) ok(await f.locator('.low-n').first().evaluate((e) => { const t = document.createElement('i'); t.style.color = 'var(--needs)'; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return getComputedStyle(e).color === c && getComputedStyle(e).fontSize === getComputedStyle(e.closest('td')).fontSize; }), `${tag} L3 low stock numbers in --needs at table size`);
  else ok((await f.locator('.prow').first().innerText()).length > 0 && (await f.locator('.prow .low').first().innerText()).includes('left'), `${tag} L3 phone keeps "N left"`);

  // ----- Quick add -----
  await addBtn.click(); await f.locator('.qaform').waitFor();
  ok(await f.locator('[data-future=scan]:visible').count() === 0, `${tag} r3 Scan slot hidden by default`);
  ok((await f.locator('.qaform .fl', { hasText: 'Photo' }).first().innerText()) === 'Photo' && await f.locator('.qaform .fl', { hasText: 'Photo' }).first().evaluate((e) => getComputedStyle(e).textTransform === 'none'), `${tag} L4 label is "Photo" not PHOTO`);
  ok(await pg.evaluate(() => document.activeElement.dataset.fid === 'qa-name') === !phone, `${tag} r3 Quick add: name focused on computer only (${phone ? 'phone: not focused' : 'computer: focused'})`);
  ok(await f.locator('.sheet.right, .sheet.full').count() === 1, `${tag} r3 Quick add is ${phone ? 'full screen' : 'a right sheet'}`);
  await svgs('quickadd'); await words('quickadd'); await t44('quickadd empty'); await shot('r3-01-qa-empty');
  await f.getByRole('button', { name: 'How to take a good photo' }).click();
  ok(await f.locator('.gp').count() === 3 && (await txt(f.locator('.sheet'))).includes('Plain background'), `${tag} r3 photo guide has 3 panels`); await svgs('guide'); await shot('r3-02-guide');
  await f.locator('.sheet-foot .btn').click(); ok(await f.locator('.qaform').count() === 1, `${tag} r3 closing the guide returns to Quick add`);
  await fid('qa-name').fill('Toe ring pair');
  ok((await txt(f.locator('#qa-why'))) === '6 things missing: photo, category, …', `${tag} B8 missing line names the first two: ${await txt(f.locator('#qa-why'))}`);
  ok((await txt(f.locator('.qaform'))).includes('Add a sample photo (mock only)'), `${tag} B10 sample photo is labelled mock only`);
  ok(await f.locator('[data-silvergrp].must').count() === 1 && await fid('qa-silver').inputValue() === '' && (await txt(f.locator('[data-silvergrp]'))).includes('Required, choose one'), `${tag} D3 silver starts empty and highlighted as required`);
  ok(await f.locator('#qa-pub').getAttribute('aria-disabled') === 'true', `${tag} r3 Save and publish is disabled and dashed`); await shot('r3-03-qa-missing');
  // camera: the guide shows the first time, then the camera opens
  await f.getByRole('button', { name: 'Take photo' }).click(); ok((await txt(f.locator('.sheet'))).includes('Daylight'), `${tag} r3 guide shows the first time Take photo is used`);
  let [fc] = await Promise.all([pg.waitForEvent('filechooser'), f.getByRole('button', { name: 'Open the camera' }).click()]); await fc.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await f.locator('.ptile.mini').first().waitFor(); await pg.waitForTimeout(1100);
  ok(await f.locator('.ptile.mini .maintag').count() === 1 && await f.locator('.qaform').count() === 1, `${tag} r3 photo added with MAIN marker, Quick add still open`);
  [fc] = await Promise.all([pg.waitForEvent('filechooser'), f.getByRole('button', { name: 'Choose', exact: true }).click()]); await fc.setFiles({ name: 'doc.pdf', mimeType: 'application/pdf', buffer: PNG });
  ok((await txt(f.locator('.qaform'))).includes('This file is not a photo (JPEG, PNG, WebP or HEIC)'), `${tag} r3 refusal in plain words (type)`);
  [fc] = await Promise.all([pg.waitForEvent('filechooser'), f.getByRole('button', { name: 'Choose', exact: true }).click()]); await fc.setFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(11 * 1024 * 1024) });
  ok((await txt(f.locator('.qaform'))).includes('Too big: 11 MB. The limit is 10 MB'), `${tag} r3 refusal in plain words (size)`);
  await fid('qa-cat').selectOption('Toe rings');
  ok(await fid('qa-code').inputValue() === 'RNG-0044', `${tag} r3 picking a category fills Code (${await fid('qa-code').inputValue()})`);
  ok(await fid('qa-silver').inputValue() === '' && await f.locator('[data-silvergrp].must').count() === 1, `${tag} D3 picking a category does not fill silver`);
  ok((await txt(f.locator('[data-carenote]'))) === 'Filled in from Toe ring pair' && (await fid('qa-care').inputValue()).length > 10, `${tag} D3 care filled in from the last product, marked and editable`);
  ok(await f.locator('#qa-pub').getAttribute('aria-disabled') === 'true' && (await txt(f.locator('#qa-why'))).includes('silver'), `${tag} D3 publish blocked until silver is chosen`);
  await fid('qa-silver').selectOption('60% plain'); ok(await f.locator('[data-silvergrp].must').count() === 0, `${tag} D3 choosing silver clears the highlight`);
  await fid('qa-code').fill('RNG-0012'); ok((await txt(f.locator('[data-codenote]'))).includes('Taken'), `${tag} r3 code clash shown at once`); await fid('qa-code').fill('RNG-0044');
  await fid('qa-price').fill('450'); await fid('qa-qty').fill('6'); await fid('qa-desc').fill('A pair of adjustable toe rings.');
  const care = await fid('qa-care').inputValue(); await fid('qa-care').fill(care.replace('soft', 'clean'));
  ok(await f.locator('#qa-pub').getAttribute('aria-disabled') === null, `${tag} r3 Save and publish enabled when ready`); await t44('quickadd filled'); await shot('r3-04-qa-ready');
  await f.getByRole('button', { name: 'Ring sizes 7 to 12' }).click();
  for (const n of ['7', '8', '9', '10']) await f.locator(`.tickbtn[aria-label^="Size ${n}"]`).click();
  await fid('qa-same').fill('450');
  ok(await f.locator('.tickbtn[aria-checked="true"]').count() === 4, `${tag} r3 4 sizes ticked`); await t44('quickadd sizes'); await svgs('quickadd sizes'); await shot('r3-05-qa-sizes');
  await f.getByRole('button', { name: 'One size', exact: true }).click();
  // close guard
  await f.locator('.sheet-head [aria-label="Close"]').click();
  ok((await txt(f.locator('.sheet'))).includes('Keep this as a draft?') && await f.getByRole('button', { name: 'Keep draft' }).count() === 1, `${tag} r3 close with typed input asks`); await shot('r3-06-qa-guard');
  await sheetBtn('Keep editing').click(); ok(await fid('qa-name').inputValue() === 'Toe ring pair', `${tag} r3 Keep editing keeps the typed values`);
  // publish
  await f.locator('#qa-pub').click(); await f.locator('.ready').waitFor();
  ok((await txt(f.locator('.toast'))).includes('Published Toe ring pair.') && await f.locator('.toast button', { hasText: 'Undo' }).count() === 1, `${tag} r3 Published toast with Undo`);
  ok((await txt(f.locator('.pgh'))).includes('LIVE') && (await txt(f.locator('.ready'))).includes('Live since'), `${tag} r3 live: stamp and "Live since"`);
  if (phone) ok(await f.locator('button:visible', { hasText: 'Preview' }).count() === 1, `${tag} L2 phone product page has Preview once`); else ok(await f.locator('button:visible', { hasText: 'Preview' }).count() === 2, `${tag} r3 computer keeps Preview in header and bar`);
  await shot('r3-07-published');
  await f.locator('.toast button', { hasText: 'Undo' }).click();
  ok((await txt(f.locator('.pgh'))).includes('DRAFT') && (await txt(f.locator('.ready'))).includes('Ready to publish'), `${tag} r3 Undo returns to a draft, Ready bar shows`); await shot('r3-08-ready');
  await f.locator('.ready').getByRole('button', { name: 'Publish' }).click(); ok((await txt(f.locator('.pgh'))).includes('LIVE'), `${tag} r3 publish again from the bar`);
  ok(await f.locator('details.mored').evaluate((e) => !e.open), `${tag} r3 More details closed by default`);
  // ----- Round 3 fix pass checks -----
  if (phone) ok(JSON.stringify((await f.locator('.jchip').allInnerTexts()).map((x) => x.split('\n')[0].trim())) === JSON.stringify(['Photos', 'Basics', 'Stock', 'Price', 'More']), `${tag} B6 jump strip names are short: ${JSON.stringify(await f.locator('.jchip').allInnerTexts())}`);
  if (phone) ok(await f.locator('.jump').evaluate((e) => { const r = e.getBoundingClientRect(), last = e.lastElementChild.getBoundingClientRect(); return e.scrollWidth <= e.clientWidth + 1 || last.right > r.right; }), `${tag} B6 jump strip is not silently cut (fits, or the last chip runs under the edge fade)`);
  ok((await txt(f.locator('[data-cap="sizes"]'))) === 'Tap Save stock to change what customers can buy' && (await txt(f.locator('[data-cap="price"]'))) === 'Prices are saved only when you tap Save price', `${tag} B1 fixed captions under Sizes and stock and Price`);
  ok(await f.locator('.pgh [role=status]').count() === 1 && await f.locator('.sstat[role]').count() === 0 && await f.locator('.ready [role=status]').count() === 0 && await f.locator('.pgh [data-savehdr][role=status]').count() === 1, `${tag} B7 one polite live region in the page header; section stats and Ready bar are plain text`);
  ok((await txt(f.locator('.sect[data-sect=price]'))).includes('Price now ₹450') && (await txt(f.locator('.sect[data-sect=price] label'))).includes('New price') && await f.locator('[data-nsk="0"]:visible').count() === 0, `${tag} B3 Owner sees "Price now ₹450" as text, the field is "New price", no Not saved mark yet`);
  await fid('pg-price-0').fill('500');
  ok(await f.locator('[data-nsk="0"]:visible').count() === 1 && (await txt(f.locator('[data-nsk="0"]'))) === 'Not saved' && await txt(f.locator('[data-savehdr]')) === 'Price not saved', `${tag} B3 field shows Not saved once it differs; B1 header says Price not saved: ${await txt(f.locator('[data-savehdr]'))}`); await f.locator('.toast').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {}); await shot('r3-09a-price-notsaved');
  await fid('pg-price-0').fill('450');
  ok(await f.locator('[data-nsk="0"]:visible').count() === 0 && await txt(f.locator('[data-savehdr]')) === 'All changes saved', `${tag} B3 mark goes when the value matches the saved price`);
  { const q = f.locator('[data-fid="pg-0-qty"]'); if (phone && !(await q.isVisible())) await f.locator('.szsum').first().click(); const q0 = await q.inputValue(); await q.fill(String(Number(q0) + 1));
    ok(await txt(f.locator('[data-savehdr]')) === 'Stock not saved', `${tag} B1 header names what waits: ${await txt(f.locator('[data-savehdr]'))}`); await q.fill(q0); ok(await txt(f.locator('[data-savehdr]')) === 'All changes saved', `${tag} B1 header back to All changes saved`); }
  if (phone) {
    const sc = async (y) => { await f.locator('main.content').evaluate((e, v) => { e.scrollTop = v; }, y); await pg.waitForTimeout(250); };
    await sc(300); await sc(700); ok(await f.locator('.pgh.jhide').count() === 1 && await f.locator('.jump:visible').count() === 0, `${tag} B2 jump strip hides on scroll down ${await f.locator('main.content').evaluate((e) => [e.scrollTop, e.scrollHeight, e.clientHeight])}`);
    await sc(600); ok(await f.locator('.pgh.jhide').count() === 0 && await f.locator('.jump:visible').count() === 1, `${tag} B2 jump strip shows on scroll up`);
    await sc(0);
    const hh = await f.locator('.pgh').evaluate((e) => e.offsetHeight); ok(hh <= 150, `${tag} B2 phone header is short: ${hh}px`);
  }
  // autosave
  await fid('pg-desc').fill('A pair of adjustable toe rings, 60% silver.');
  await pg.waitForFunction((fr) => { const e = document.querySelector(`[data-frame="${fr}"] [data-fst="desc"]`); return e && /Saving/.test(e.textContent); }, frame, { polling: 30 }); ok(await txt(f.locator('[data-savehdr]')) === 'Saving…', `${tag} r3 header says Saving…`);
  await saved('desc'); ok(await txt(f.locator('[data-savehdr]')) === 'All changes saved', `${tag} r3 header says All changes saved`); await shot('r3-09-saved');
  // failed
  await st('fail'); await fid('pg-care').fill('Care text that will not save'); await f.locator('.fst.is-failed').waitFor();
  ok(await fid('pg-care').inputValue() === 'Care text that will not save' && (await txt(f.locator('.fst.is-failed'))).includes('Not saved'), `${tag} r3 failed field keeps its text and says Not saved`);
  ok(await fid('pg-care').evaluate((e) => { const t = document.createElement('i'); t.style.color = 'var(--problem)'; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); const fr = e.closest('.frame'), nozoom = Math.abs(fr.getBoundingClientRect().width - fr.offsetWidth) < 1; return getComputedStyle(e).borderTopColor === c && (!nozoom || getComputedStyle(e).borderTopWidth === '2px') && e.getAttribute('aria-invalid') === 'true'; }), `${tag} r3 failed field has a 2px --problem border and aria-invalid`);
  ok((await txt(f.locator('.toast'))).includes('Could not save Care. Your text is kept.') && await f.locator('.toast').getByRole('button', { name: 'Try again' }).count() === 1, `${tag} B5 failed toast has a real Try again button`);
  ok(await pg.evaluate((fr) => { const q = document.querySelector(`[data-frame="${fr}"]`), fe = q.querySelector('[data-fk="care"]').getBoundingClientRect(), t = q.querySelector('.toast').getBoundingClientRect(), c = q.querySelector('main.content').getBoundingClientRect(); return fe.bottom <= t.top + 1 && fe.top >= c.top - 1; }, frame), `${tag} B5 the failed field is scrolled into view above the toast`);
  ok(await txt(f.locator('[data-savehdr]')) === 'Care not saved', `${tag} B1 header names the failed field: ${await txt(f.locator('[data-savehdr]'))}`); await t44('failed'); await shot('r3-10-failed');
  await f.locator('.toast').getByRole('button', { name: 'Try again' }).click(); await saved('care'); ok(await f.locator('.toast', { hasText: 'Could not save' }).count() === 0, `${tag} B5 Try again from the toast saves and clears the toast`);
  // offline
  await pg.locator('#n-offline').check({ force: true }); await f.locator('.netband').waitFor();
  await fid('pg-care').fill('Care changed while offline'); await f.locator('.fst', { hasText: 'Waiting to save' }).waitFor();
  ok((await txt(f.locator('.netband'))) === 'Offline. Changes kept on this phone.' && await f.locator('.netband').evaluate((e) => e.offsetHeight <= 40), `${tag} B2 offline band is one short line`);
  ok(await f.locator('[data-save="price"]').getAttribute('aria-disabled') === 'true' && (await txt(f.locator('.sect[data-sect=price]'))).includes('Needs a connection'), `${tag} r3 Save price disabled with the reason`);
  ok((await txt(f.locator('[data-savehdr]'))) === 'Care waiting to save', `${tag} r3 header names the queued change: ${await txt(f.locator('[data-savehdr]'))}`); await shot('r3-11-offline');
  await pg.locator('#n-online').check({ force: true }); await saved('care'); ok((await txt(f.locator('.toast'))).includes('Back online. Saved 1 change.'), `${tag} r3 back online saves the queue`);
  // conflict
  await st('ravi'); ok((await txt(f.locator('.note'))).includes('Ravi changed Care 2 min ago'), `${tag} r3 note about a change to another field`);
  await fid('pg-care').fill('Care edited by me today'); await f.locator('.sheet').waitFor();
  ok((await txt(f.locator('.sheet'))).includes('Ravi changed this 2 min ago') && await f.locator('.cb u').count() > 0, `${tag} r3 conflict sheet shows Yours and Theirs with underlined differences`);
  ok(await f.locator('.sheet').getByRole('button', { name: 'Keep mine' }).count() === 1 && await f.locator('.sheet').getByRole('button', { name: 'Use theirs' }).count() === 1 && await f.locator('.sheet').getByRole('button', { name: 'Copy mine' }).count() === 1, `${tag} r3 conflict buttons`);
  await svgs('conflict'); await t44('conflict'); await shot('r3-12-conflict');
  await sheetBtn('Keep mine').click(); await saved('care'); ok(await fid('pg-care').inputValue() === 'Care edited by me today', `${tag} r3 Keep mine keeps my text`);
  await st('conf-price'); ok((await txt(f.locator('.sheet'))).includes('Prices never merge quietly') && (await txt(f.locator('.sheet'))).includes('Keep mine saves your price as usual'), `${tag} r3 price conflict sheet and note`); /* "Saved" becomes "Saved 10:44" after 2 s: take the shot once it has */ await pg.waitForFunction(() => !window.__mock.S.products.some((p) => Object.values(p.fs || {}).some((x) => x && x.s === 'saved'))); await shot('r3-13-conflict-price'); await f.locator('.sheet-head [aria-label="Close"]').click();
  await st('conf-arch'); ok((await txt(f.locator('.sheet'))).includes('Your 2 changes are kept on this page'), `${tag} r3 archived-meanwhile variant`); await shot('r3-14-conflict-archived'); await f.locator('.sheet-head [aria-label="Close"]').click();
  const cover = () => f.locator('.r7cover'); /* Round 7: every ended sign-in is this one cover */
  const signin7 = async () => { await f.locator('.r7cover [data-act="r7-fill"]').click(); await f.locator('.r7cover [data-act="r7-cgo"]').click(); };
  // sign-in ended
  await st('signout'); await fid('pg-name').fill('Toe ring pair II'); await cover().waitFor();
  ok((await txt(cover())).includes('Your sign-in ended.') && (await txt(cover())).includes('Your 1 change is kept.'), `${tag} r3 sign-in ended cover`); await shot('r3-15-signin-ended');
  await signin7(); await f.locator('.note.ok').waitFor(); await saved('name');
  ok((await txt(f.locator('.note.ok'))).includes('kept and saved'), `${tag} r3 restored banner after sign-in`); await shot('r3-16-restored');
  // sizes table with one Save (new draft with no stock)
  await st('newdraft'); await f.locator('.ready').waitFor();
  await f.getByRole('button', { name: 'Ring sizes 7 to 12' }).click();
  for (const n of ['7', '8', '9', '10']) await f.locator(`.tickbtn[aria-label^="Size ${n}"]`).click();
  await fid('pg-same').fill('450'); if (phone) { await f.locator('.szsum').nth(2).click(); } await fid('pg-2-price').fill('50'); if (phone) await f.locator('.szsum').nth(0).click(); await fid('pg-0-qty').fill('2');
  ok((await txt(f.locator('[data-save="table"]'))).includes('Save stock (4 sizes)'), `${tag} r3 one Save with the count in the label`);
  await t44('sizes table'); await f.locator('[data-save="table"]').click();
  ok((await txt(f.locator('.toast'))).includes('Saved 3 sizes. Size 9 not saved: price too low.') && !/[A-Z]{3}-\d|[A-Z]{3} size/.test(await txt(f.locator('.toast'))), `${tag} r3 partial save names sizes and counts, no code prefix: ${await txt(f.locator('.toast'))}`);
  if (phone) { const tr = await f.locator('.toast').boundingBox(), ft = await f.locator('.tblfoot').boundingBox(); ok(!ft || tr.y + tr.height <= ft.y + 1 || tr.y >= ft.y + ft.height - 1, `${tag} r3 toast does not cover the Save stock bar on a phone (toast ${Math.round(tr.y)}-${Math.round(tr.y + tr.height)}, bar ${ft && Math.round(ft.y)}-${ft && Math.round(ft.y + ft.height)})`); }
  ok(await f.locator('.szrow.bad').count() === 1 && await f.locator('.tickbtn[aria-disabled="true"]').count() >= 1, `${tag} r3 row error stays open and a stocked row is locked`);
  await svgs('sizes'); await shot('r3-17-sizes');
  // pieces and photos states
  await st('pieces'); await f.locator('.pcr').first().waitFor(); ok(await f.locator('[data-readback]').innerText() === '3 pieces: 4.2 g, 4.5 g, 3.9 g', `${tag} r3 live read-back of weights`); await stampsOk('pieces'); await t44('pieces');
  await f.locator('[data-sec="sizes"]').scrollIntoViewIfNeeded(); await shot('r3-18-pieces');
  await st('photos'); await f.locator('.ptile').first().waitFor(); ok(await f.locator('.ptile.is-refused').count() === 1 && await f.locator('.ptile.is-waiting').count() === 1 && await f.locator('.ptile.is-uploading').count() === 2, `${tag} r3 photo states: uploading, refused, waiting`); await f.locator('[data-sec="photos"]').scrollIntoViewIfNeeded(); await t44('photos'); await shot('r3-19-photos');
  ok(await f.locator('[data-future]:visible').count() === 0, `${tag} r3 piece Tag and stock-count slots hidden by default`);
  // missing links
  await open('EAR-0031');
  ok((await txt(f.locator('.ready'))).replace(/\s+/g, ' ').replace(/ ,/g, ',').includes('Missing: photo, care'), `${tag} r3 Ready bar lists missing: ${(await txt(f.locator('.ready'))).replace(/\s+/g, ' ')}`); await shot('r3-20-missing');
  await f.locator('.ready .link', { hasText: 'care' }).click();
  ok(await pg.evaluate(() => document.activeElement.dataset.fk) === 'care' && await f.locator('.sect.flash').count() === 1, `${tag} r3 missing link focuses the field and flashes the section`); await shot('r3-21-jump');
  // More details
  await f.locator('details.mored summary').click(); ok(await f.locator('details.mored [data-fk]').count() >= 14, `${tag} r3 More details lists its fields`); await f.locator('details.mored').scrollIntoViewIfNeeded(); await t44('more details'); await shot('r3-22-more');
  // unsaved price guard
  await open('RNG-0012'); await fid('pg-price-0').fill('500'); await f.locator('[data-act="back"]').first().click();
  ok((await txt(f.locator('.sheet'))).includes('not saved'), `${tag} r3 unsaved price guard`); await shot('r3-23-unsaved'); await sheetBtn('Stay').click();
  // roles
  await pg.locator('#r-manager').check({ force: true }); await f.locator('.ready').waitFor();
  ok((await txt(f.locator('.sect[data-sect=price]'))).includes('Send for approval'), `${tag} r3 Manager sees Send for approval`);
  await fid('pg-price-0').fill('500'); await f.getByRole('button', { name: 'Send for approval' }).click();
  ok((await txt(f.locator('.sect[data-sect=price]'))).includes('waiting for Asha') && (await txt(f.locator('.ready'))).includes('Ready to publish'), `${tag} r3 Manager: waiting line, and Publish allowed because a price is already approved`);
  await open('ANK-0143'); await fid('pg-price-0').fill('2900'); await f.getByRole('button', { name: 'Send for approval' }).click();
  ok((await txt(f.locator('.pgh'))).includes('WAITING') && (await txt(f.locator('.ready'))).includes('Waiting for Asha to approve the price') && (await txt(f.locator('.sect[data-sect=price]'))).includes('waiting for Asha'), `${tag} r3 Manager: WAITING, Publish blocked, waiting line | ${(await txt(f.locator('.pgh'))).replace(/\s+/g, ' ')} | ${(await txt(f.locator('.ready'))).replace(/\s+/g, ' ')}`);
  ok(await f.locator('.ready').getByRole('button', { name: 'Publish' }).getAttribute('aria-disabled') === 'true', `${tag} r3 Manager Publish disabled`); await stampsOk('manager page'); await shot('r3-24-manager');
  await pg.locator('#r-editor').check({ force: true }); await f.locator('.ready').waitFor();
  ok(!(await txt(f.locator('.sect[data-sect=price]'))).includes('Send') && (await txt(f.locator('.sect[data-sect=price]'))).includes('Price is set by Asha or Ravi') && await f.locator('[data-fid="pg-price-0"]').count() === 0, `${tag} r3 Editor has no price field`);
  ok(await f.locator('.ready').getByRole('button', { name: 'Publish' }).count() === 0, `${tag} r3 Editor has no Publish`); await shot('r3-25-editor-draft');
  await open('ANK-0142');
  ok(await f.locator('.lock').count() >= 1 && await f.locator('[data-fk="name"]').count() === 0 && await f.locator('[data-save="table"]').count() === 1, `${tag} r3 Editor on a live product: details read only, stock still editable`); await shot('r3-26-editor-live');
  await f.locator('[data-act="pmore"]').click(); ok(await f.locator('.sheet').getByRole('button', { name: 'Archive' }).count() === 0 && await f.locator('.sheet').getByRole('button', { name: 'Copy product' }).count() === 1, `${tag} r3 Editor: Copy yes, Archive no`); await f.locator('.sheet-head [aria-label="Close"]').click();
  await pg.locator('#r-owner').check({ force: true }); await f.locator('.ready').waitFor();
  // Copy with double tap, Archive with Undo
  await open('RNG-0012'); const before = await pg.evaluate(() => window.__mock.S.products.length);
  await f.locator('[data-act="pmore"]').click(); await f.getByRole('button', { name: 'Copy product' }).click(); await shot('r3-27-copy');
  const mk = f.getByRole('button', { name: 'Make a copy' }); await mk.click();
  ok(await f.getByRole('button', { name: 'Copying…' }).count() === 1, `${tag} r3 button turns into Copying… at the first tap`); await f.getByRole('button', { name: 'Copying…' }).click({ force: true, timeout: 500 }).catch(() => {});
  await f.locator('.toast', { hasText: 'Copied as' }).waitFor(); ok((await pg.evaluate(() => window.__mock.S.products.length)) === before + 1, `${tag} r3 double tap makes exactly one copy`);
  ok((await txt(f.locator('.pgh'))).includes('DRAFT') && (await txt(f.locator('.toast'))).includes('Copied as RNG-0045'), `${tag} r3 copy opens as a draft: ${await txt(f.locator('.toast'))}`);
  await open('RNG-0007'); await f.locator('[data-act="pmore"]').click(); await f.locator('.sheet').getByRole('button', { name: 'Archive' }).click();
  ok((await txt(f.locator('.toast'))).includes('Archived Rose-gold finish leaf ring (silver underneath). 1 waiting price set aside.') && await f.locator('.toast button', { hasText: 'Undo' }).count() === 1, `${tag} r3 Archive toast names set-aside prices: ${await txt(f.locator('.toast'))}`); await shot('r3-28-archive');
  await f.locator('.toast button', { hasText: 'Undo' }).click(); ok(await pg.evaluate(() => window.__mock.S.products.find((p) => p.code === 'RNG-0007').status) === 'live', `${tag} r3 Undo brings a live product back live`);
  // Preview, Practice, skeleton, errors, empty
  await open('RNG-0012'); await f.locator('.ready').getByRole('button', { name: 'Preview' }).click(); ok((await txt(f.locator('.pband'))).includes('Preview.'), `${tag} r3 Preview band`); await shot('r3-29-preview'); await f.getByRole('button', { name: 'Close preview' }).click();
  await pg.locator('#t-prac').check({ force: true }); await f.locator('.band').waitFor(); await addBtn.click(); await f.locator('.qaform').waitFor(); await shot('r3-30-practice-qa'); await f.locator('.sheet-head [aria-label="Close"]').click();
  ok(await pg.evaluate(() => getComputedStyle(document.querySelector('[data-frame].frame').parentNode.querySelector('.frame[data-practice="1"]')?.parentNode ? document.querySelector('.frame[data-practice="1"]') : document.body).borderTopStyle) === 'dashed', `${tag} L5 practice bezel dashed`);
  ok(await pg.evaluate(() => { const fr = document.querySelector('.frame[data-practice="1"]'), t = document.createElement('i'); t.style.color = 'var(--band-fg)'; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return getComputedStyle(fr).borderTopColor === c; }), `${tag} L5 practice bezel uses --band-fg`);
  await pg.locator('#t-prac').uncheck({ force: true });
  await pg.locator('#t-load').check({ force: true }); await f.locator('.pgskel').waitFor(); ok(await f.locator('.pgskel .bar').count() >= 10, `${tag} r3 loading skeleton`); await shot('r3-31-skeleton'); await pg.locator('#t-load').uncheck({ force: true });
  await st('priceerr'); ok((await txt(f.locator('.sect[data-sect=price]'))).includes('Could not load Price') && await f.locator('[data-sect=basics]').count() === 1, `${tag} r3 section error, others still work`); await f.locator('[data-sec="price"]').scrollIntoViewIfNeeded(); await shot('r3-32-price-error'); await st('priceerr');
  await st('notfound'); ok((await txt(f.locator('main'))).includes('We could not find this product'), `${tag} r3 product not found`); await shot('r3-33-notfound');
  await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Today' }).first().click();
  await st('nocats'); await addBtn.click(); ok((await txt(f.locator('.sheet'))).includes('Add a category first'), `${tag} r3 no categories empty state`); await shot('r3-34-nocats'); await f.locator('.sheet-head [aria-label="Close"]').click(); await st('nocats');
  // Option 2 placeholder
  { const n0 = await pg.evaluate(() => window.__mock.S.products.length); await pg.locator('#o-2').check({ force: true }); await addBtn.click(); await f.locator('.stepbar').waitFor(); ok(await f.locator('.o2t').innerText() === 'Step 1 of 4: Photo', `${tag} r3 Option 2 Add opens step 1 (no placeholder any more)`); await f.locator('[data-act="back"]').first().click(); ok((await pg.evaluate(() => window.__mock.S.products.length)) === n0, `${tag} r3 leaving an empty new product leaves nothing behind`); await pg.locator('#o-1').check({ force: true }); }
  // Manager and Editor Quick add
  await pg.locator('#r-manager').check({ force: true }); await addBtn.click(); ok((await txt(f.locator('.sheet'))).includes('Price (sent for approval)') && await f.getByRole('button', { name: 'Save and send price' }).count() === 1, `${tag} r3 Manager Quick add`); await shot('r3-35-qa-manager'); await f.locator('.sheet-head [aria-label="Close"]').click();
  await pg.locator('#r-editor').check({ force: true }); await addBtn.click(); ok(await f.locator('[data-fid="qa-price"]').count() === 0 && await f.getByRole('button', { name: 'Save draft' }).count() === 1 && await f.getByRole('button', { name: 'Save and publish' }).count() === 0, `${tag} r3 Editor Quick add: no price, Save draft only`); await shot('r3-36-qa-editor'); await f.locator('.sheet-head [aria-label="Close"]').click();
  await pg.locator('#r-owner').check({ force: true });
  // L6
  if (phone) { await f.locator('.nav-btn', { hasText: 'More' }).click(); ok(await f.locator('.sheet .menu-item .badge.inline').count() === 1, `${tag} L6 More shows Approvals count as the static badge`); await shot('r3-37-more'); await f.locator('.sheet-head [aria-label="Close"]').click(); }
  await stampsOk('r3 end'); await words('end');
  await pg.locator('#go-reset').click();
}
