// Round 3, Option 2 (short steps) and the Compare page. Called from walk.mjs after the Option 1 walk, once per mode and frame.
// Shots: src/shots/h-<mode>-<frame>-r3b-NN-*.png.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
export async function r3bwalk({ pg, f, frame, mode, tag, ok, shot, noBigSvg, stampsOk }) {
  const phone = frame === 'phone';
  const fid = (id) => f.locator(`[data-fid="${id}"]`);
  const st = async (s) => { await pg.locator('.statesmenu:not(.r4menu):not(.r5menu):not(.r7menu) summary').click(); await pg.locator(`[data-state="${s}"]`).click(); await pg.locator('.statesmenu:not(.r4menu):not(.r5menu):not(.r7menu) summary').click(); };
  const t44 = async (l) => { const bad = await f.locator('button:visible, a:visible').evaluateAll((els) => els.filter((e) => e.offsetWidth < 44 || e.offsetHeight < 44).map((e) => (e.textContent.trim().slice(0, 18) || e.getAttribute('aria-label')) + '.' + e.className)); ok(bad.length === 0, `${tag} r3b targets >= 44px (${l}) ${JSON.stringify(bad.slice(0, 4))}`); };
  const svgs = async (l) => noBigSvg('r3b ' + l);
  const txt = (loc) => loc.innerText();
  const flat = async (loc) => (await txt(loc)).replace(/\s+/g, ' ');
  const words = async (l) => { const t = await pg.evaluate(() => document.body.innerText); ok(!/By piece|By count|Calculator|Piece rate|Composition/i.test(t), `${tag} r3b no banned words (${l})`); };
  const addBtn = phone ? f.locator('.nav-btn.add') : f.getByRole('button', { name: 'Add product' }).first();
  const sheetBtn = (n) => f.locator('.sheet').getByRole('button', { name: n, exact: true });
  const open = async (code) => { await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Products' }).first().click(); await f.locator('.prow, tbody tr').first().waitFor(); await f.locator(`[data-act="product"][data-arg="${code}"]`).first().click(); await f.locator('.ready').waitFor(); };
  const title = async () => (await txt(f.locator('.o2t, .o2miss h2, .o2ok h2').first())).trim();
  const stepNow = async () => pg.evaluate((fr) => window.__mock.F[fr].screen.step, frame);
  const bar = f.locator('.ready');
  const go = async () => { await bar.getByRole('button', { name: /Save and next|Send and next|^Next$|Save when back online/ }).click(); };
  const prod = (code) => pg.evaluate((c) => { const p = window.__mock.S.products.find((x) => x.code === c); return p && { name: p.name, cat: p.cat, silver: p.silver, care: p.care, status: p.status, price: p.price, stock: p.stock, photos: p.photos.length, desc: p.desc }; }, code);

  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
  await pg.locator('#o-2').check({ force: true });

  // ----- step 1: Photo -----
  await addBtn.click(); await f.locator('.stepbar').waitFor();
  ok(await title() === 'Step 1 of 4: Photo', `${tag} r3b Add opens Step 1 of 4: Photo`);
  ok(await f.locator('.stp').count() === 4 && await f.locator('.stp[aria-current=step]').innerText().then((t) => t.includes('Photo')) && await f.locator('.sprog').getAttribute('aria-valuenow') === '1', `${tag} r3b step bar: 4 steps, Photo current, progress 1`);
  ok(await f.locator('.stp.is-cur').evaluate((e) => { const t = document.createElement('i'); t.style.color = 'var(--mark)'; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return getComputedStyle(e).borderTopColor === c; }), `${tag} r3b current step carries the --mark bar`);
  ok(await f.locator('[data-future=scan]:visible').count() === 0, `${tag} r3b Scan slot hidden`);
  ok((await txt(bar)).includes('No photo yet. You can add it later.') && await bar.getByRole('button', { name: 'Next', exact: true }).count() === 1, `${tag} r3b one sticky Next button, hint about the photo`);
  await svgs('step1'); await words('step1'); await t44('step1 empty'); await shot('r3b-01-step1-empty');
  await f.getByRole('button', { name: 'How to take a good photo' }).click(); ok(await f.locator('.gp').count() === 3, `${tag} r3b photo guide opens from step 1`); await shot('r3b-02-guide'); await f.locator('.sheet-foot .btn').click();
  ok(await f.locator('.stepbar').count() === 1, `${tag} r3b closing the guide returns to the step`);
  const fcp = pg.waitForEvent('filechooser', { timeout: 5000 }); await f.getByRole('button', { name: 'Add the first photo' }).click(); if (await f.getByRole('button', { name: 'Open the camera' }).count()) await f.getByRole('button', { name: 'Open the camera' }).click(); const fc = await fcp; await fc.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await f.getByRole('button', { name: 'Add a sample photo' }).click(); await f.getByRole('button', { name: 'Add a sample photo' }).click();
  await pg.waitForTimeout(1500);
  ok(await f.locator('.ptile').count() === 3 && await f.locator('.maintag').count() === 1, `${tag} r3b 3 photos, one MAIN marker`);
  await f.locator('[data-act="photo-right"][data-arg="0"]').click();
  ok(await f.locator('.ptile').first().locator('.maintag').count() === 1 && (await pg.evaluate((fr) => { const F = window.__mock.F[fr]; return window.__mock.S.products.find((p) => p.code === F.screen.code).photos.length; }, frame)) === 3, `${tag} r3b reorder with the Move later button keeps MAIN on the first tile`);
  await f.locator('[data-sec="photos"]').scrollIntoViewIfNeeded(); await t44('step1 3 photos'); await svgs('step1 photos'); await shot('r3b-03-step1-3photos');
  await go(); await f.locator('[data-o2="name"]').waitFor();
  ok(await title() === 'Step 2 of 4: Basics' && await f.locator('.stp.is-done').count() === 1, `${tag} r3b Next goes to step 2, step 1 shows a tick`);

  // ----- step 2: Basics -----
  ok(await f.locator('[data-future=scan]:visible').count() === 0 && await f.locator('details.mored').evaluate((e) => !e.open), `${tag} r3b step 2: Scan slot hidden, More details closed`);
  await go(); ok(await fid('o2-name').getAttribute('aria-invalid') === 'true' && (await txt(f.locator('[data-o2err=name]'))) === 'Add a name.' && await stepNow() === 2, `${tag} r3b empty name: error in plain words, stays on step 2`);
  ok(await pg.evaluate(() => document.activeElement.dataset.o2) === 'name', `${tag} r3b the field with the error takes focus`); await t44('step2 error'); await shot('r3b-04-step2-error');
  await fid('o2-name').fill('Toe ring pair'); ok(await fid('o2-name').getAttribute('aria-invalid') === null, `${tag} r3b typing clears the error`);
  await fid('o2-cat').selectOption('Toe rings');
  ok(await fid('o2-code').inputValue() === 'RNG-0044' && await fid('o2-silver').inputValue() === '60% plain' && (await txt(f.locator('[data-carenote]'))).includes('From Toe ring pair. Check it.'), `${tag} r3b category fills Code, Silver and Care (with the note)`);
  await fid('o2-code').fill('RNG-0012'); ok((await txt(f.locator('[data-o2err=code]'))).includes('Taken'), `${tag} r3b code clash shown at once`); await fid('o2-code').fill('RNG-0044');
  await fid('o2-desc').fill('A pair of adjustable toe rings.'); const care = await fid('o2-care').inputValue(); await fid('o2-care').fill(care.replace('soft', 'clean'));
  ok((await txt(bar)).includes('changes on this step'), `${tag} r3b footer counts the changes: ${await flat(bar)}`);
  await t44('step2 filled'); await svgs('step2'); await words('step2'); await shot('r3b-05-step2-filled');
  // guard
  await f.locator('.stp', { hasText: 'Price and stock' }).click();
  ok((await txt(f.locator('.sheet'))).includes('You changed') && await sheetBtn('Save and go').count() === 1 && await sheetBtn('Discard').count() === 1 && await sheetBtn('Stay').count() === 1, `${tag} r3b leaving the step with changes opens the guard: ${(await flat(f.locator('.sheet-title')))}`);
  await svgs('guard'); await t44('guard'); await shot('r3b-06-guard');
  await sheetBtn('Stay').click(); ok(await fid('o2-name').inputValue() === 'Toe ring pair' && await stepNow() === 2, `${tag} r3b Stay keeps the step and the typed values`);
  await f.locator('[data-act="back"]').first().click(); ok((await txt(f.locator('.sheet'))).includes('You changed'), `${tag} r3b the Back button is guarded too`); await sheetBtn('Stay').click();
  await go(); await f.locator('[data-sec="sizes"]').waitFor();
  ok(await title() === 'Step 3 of 4: Price and stock', `${tag} r3b Save and next moves on only after success`);
  const np = await prod('RNG-0044'); ok(np && np.name === 'Toe ring pair' && np.care.includes('clean') && np.photos === 3, `${tag} r3b step 2 saved (code changed from the temporary one): ${JSON.stringify(np)}`);

  // ----- step 3: Price and stock -----
  ok(await bar.getByRole('button', { name: 'Save and next', exact: true }).count() === 1 && await f.locator('[data-save="table"], [data-save="price"]').count() === 0, `${tag} r3b step 3 has only the one Save and next (no second Save buttons)`);
  if (phone) await f.locator('.szsum').first().click();
  await fid('pg-0-qty').fill('6'); await fid('pg-price-0').fill('450');
  await t44('step3'); await svgs('step3'); await words('step3'); await stampsOk('step3'); await shot('r3b-07-step3-one-size');
  await go(); await f.locator('.o2miss, .o2ok').first().waitFor();
  ok(await title() === 'Ready to publish' && await stepNow() === 4 && (await txt(bar)).includes('Ready to publish'), `${tag} r3b step 4 Check: ready (${await title()})`);
  const sv = await prod('RNG-0044'); ok(sv.price === 450 && sv.stock === 6, `${tag} r3b stock 6 and price 450 saved: ${JSON.stringify(sv)}`);
  ok(await f.locator('.o2card').count() === 3 && await f.locator('.o2card [data-act=o2step]').count() === 3, `${tag} r3b Check has a summary card per step, each with Change`);
  ok(await bar.getByRole('button', { name: 'Preview' }).count() === 1 && await bar.getByRole('button', { name: 'Publish' }).count() === 1, `${tag} r3b Check bar has Preview and Publish`);
  await t44('check ready'); await svgs('check'); await stampsOk('check'); await shot('r3b-08-check-ready');
  await bar.getByRole('button', { name: 'Publish' }).click();
  ok((await txt(f.locator('.toast'))).includes('Published Toe ring pair.') && await f.locator('.toast button', { hasText: 'Undo' }).count() === 1 && (await txt(f.locator('.pgh'))).includes('LIVE'), `${tag} r3b Owner Publish: LIVE and an Undo toast`); await shot('r3b-09-published');
  await f.locator('.toast button', { hasText: 'Undo' }).click(); ok((await txt(f.locator('.pgh'))).includes('DRAFT') && (await txt(bar)).includes('Ready to publish'), `${tag} r3b Undo returns to a draft`);

  // ----- Check with missing items as links -----
  await open('EAR-0031');
  ok(await title() === 'Missing before it can go live' && await f.locator('.mlist .link').count() === 2 && (await txt(f.locator('.mlist'))).includes('Add care instructions') && (await txt(f.locator('.mlist'))).includes('Add a photo'), `${tag} r3b existing product opens on Check; missing items are links: ${await flat(f.locator('.mlist'))}`);
  ok(await bar.getByRole('button', { name: 'Publish' }).getAttribute('aria-disabled') === 'true' && (await txt(bar)).includes('2 things'), `${tag} r3b Publish disabled, bar says how many things are missing`);
  await svgs('check missing'); await t44('check missing'); await stampsOk('check missing'); await shot('r3b-10-check-missing');
  await f.locator('.mlist .link', { hasText: 'care' }).click();
  ok(await stepNow() === 2 && await pg.evaluate(() => document.activeElement.dataset.o2) === 'care' && await f.locator('.sect.flash').count() === 1, `${tag} r3b a missing link jumps to the step and field and flashes the section`); await shot('r3b-11-jump');
  await fid('o2-care').fill('Wipe with a soft dry cloth.'); await f.locator('.stp', { hasText: 'Check' }).click(); await sheetBtn('Discard').click();
  ok(await stepNow() === 4 && (await prod('EAR-0031')).care === '', `${tag} r3b Discard drops the step's changes and goes on`);

  // ----- edit an existing product: opens on Check, Change, Save and go -----
  await open('RNG-0012'); ok(await stepNow() === 4 || await title() === 'Ready to publish', `${tag} r3b editing opens on Check`);
  await f.locator('.o2card').nth(1).getByRole('button', { name: 'Change' }).click(); ok(await stepNow() === 2, `${tag} r3b Change on Basics jumps to step 2`);
  await fid('o2-desc').fill('Adjustable toe rings, a pair.'); await f.locator('.stp', { hasText: 'Check' }).click(); await sheetBtn('Save and go').click();
  ok(await stepNow() === 4 && (await prod('RNG-0012')).desc === 'Adjustable toe rings, a pair.', `${tag} r3b Save and go saved, then moved`);

  // ----- offline, conflict, sign-in ended, failure on Save and next -----
  await f.locator('.o2card').nth(1).getByRole('button', { name: 'Change' }).click();
  await pg.locator('#n-offline').check({ force: true }); await f.locator('.netband').waitFor();
  await fid('o2-care').fill('Care changed while offline');
  ok((await txt(bar)).includes('You are offline') && await bar.getByRole('button', { name: 'Save when back online' }).count() === 1, `${tag} r3b offline: the button says Save when back online`);
  await bar.getByRole('button', { name: 'Save when back online' }).click();
  ok((await txt(f.locator('.toast'))).includes('Kept on this phone') && (await txt(f.locator('[data-o2status]'))).includes('Waiting to save') && await stepNow() === 2 && await fid('o2-care').inputValue() === 'Care changed while offline', `${tag} r3b offline: kept on this phone, status says Waiting to save, fields kept`);
  await t44('offline'); await shot('r3b-12-offline');
  await pg.locator('#n-online').check({ force: true }); await f.locator('.toast', { hasText: 'Back online. Saved 1 step.' }).waitFor();
  ok((await prod('RNG-0012')).care === 'Care changed while offline' && await stepNow() === 3, `${tag} r3b back online: the step saved and moved on`);
  await f.locator('.stp', { hasText: 'Basics' }).click();
  await st('ravi'); ok(await stepNow() === 2 && (await txt(f.locator('.note'))).includes('Ravi changed Care 2 min ago'), `${tag} r3b "Ravi edits this now" shows the note on step 2`);
  await fid('o2-care').fill('Care edited by me today'); await go(); await f.locator('.sheet').waitFor();
  ok((await txt(f.locator('.sheet'))).includes('Ravi changed this 2 min ago') && await f.locator('.cb u').count() > 0 && await sheetBtn('Keep mine').count() === 1 && await sheetBtn('Use theirs').count() === 1 && await sheetBtn('Copy mine').count() === 1, `${tag} r3b conflict sheet on Save and next`); await svgs('conflict'); await t44('conflict'); await shot('r3b-13-conflict');
  await sheetBtn('Keep mine').click(); await f.locator('[data-sec="sizes"]').waitFor(); ok((await prod('RNG-0012')).care === 'Care edited by me today' && await stepNow() === 3, `${tag} r3b Keep mine saves my text and moves on`);
  await f.locator('.stp', { hasText: 'Basics' }).click();
  const cover = () => f.locator('.r7cover'); /* Round 7: every ended sign-in is this one cover */
  const signin7 = async () => { await f.locator('.r7cover [data-act="r7-fill"]').click(); await f.locator('.r7cover [data-act="r7-cgo"]').click(); };
  await st('signout'); await fid('o2-name').fill('Toe ring pair II'); await go(); await cover().waitFor();
  ok((await txt(cover())).includes('Your sign-in ended.') && (await txt(cover())).includes('Your 1 change is kept.') && await stepNow() === 2, `${tag} r3b sign-in ended on Save and next`); await shot('r3b-14-signout');
  await signin7(); await f.locator('.note.ok').waitFor();
  ok((await txt(f.locator('.note.ok'))).includes('kept and saved') && (await prod('RNG-0012')).name === 'Toe ring pair II' && await stepNow() === 3, `${tag} r3b after sign-in the step was saved and moved on`);
  await f.locator('.stp', { hasText: 'Basics' }).click(); await fid('o2-name').fill('Toe ring pair'); await go(); await f.locator('[data-sec="sizes"]').waitFor();
  await f.locator('.stp', { hasText: 'Basics' }).click(); await st('fail'); await fid('o2-desc').fill('Text that will not save once'); await go();
  await f.locator('.note.bad').waitFor(); ok(await fid('o2-desc').inputValue() === 'Text that will not save once' && (await txt(f.locator('.toast'))).includes('Could not save this step') && await stepNow() === 2, `${tag} r3b failure: text kept, plain message, stays on the step`); await t44('failed'); await shot('r3b-15-failed');
  await f.locator('.note.bad .link').click(); await f.locator('[data-sec="sizes"]').waitFor(); ok(await stepNow() === 3 && (await prod('RNG-0012')).desc === 'Text that will not save once', `${tag} r3b Try again saves and moves on`);

  // ----- four sizes, pieces, errors on step 3 -----
  await st('newdraft'); await f.locator('[data-sec="sizes"]').waitFor(); ok(await stepNow() === 3, `${tag} r3b "New draft with no stock" opens step 3`);
  await f.getByRole('button', { name: 'Ring sizes 7 to 12' }).click();
  for (const n of ['7', '8', '9', '10']) await f.locator(`.tickbtn[aria-label^="Size ${n}"]`).click();
  await fid('pg-same').fill('450'); if (phone) await f.locator('.szsum').nth(2).click(); await fid('pg-2-price').fill('50'); if (phone) await f.locator('.szsum').nth(0).click(); await fid('pg-0-qty').fill('2');
  await go(); ok((await txt(f.locator('.toast'))).includes('Size 9 not saved: price too low') && await f.locator('.szrow.bad').count() === 1 && await stepNow() === 3, `${tag} r3b a row error keeps you on step 3 and names the row`); await t44('sizes'); await svgs('sizes'); await shot('r3b-16-step3-sizes');
  if (phone) await f.locator('.szsum').nth(2).click(); await fid('pg-2-price').fill('450'); await go();
  await f.locator('.o2miss, .o2ok').first().waitFor(); ok(await stepNow() === 4 && (await txt(f.locator('.o2cards'))).includes('4 sizes'), `${tag} r3b four sizes saved with one button: ${(await flat(f.locator('.o2cards'))).slice(0, 160)}`);
  await st('pieces'); ok(await stepNow() === 3 && await f.locator('.pcr').count() >= 1 && await f.locator('[data-readback]').innerText() === '3 pieces: 4.2 g, 4.5 g, 3.9 g', `${tag} r3b step 3 pieces table with the read-back`); await stampsOk('pieces'); await t44('pieces'); await f.locator('[data-sec="sizes"]').scrollIntoViewIfNeeded(); await shot('r3b-17-step3-pieces');

  // ----- roles -----
  await pg.locator('#r-manager').check({ force: true }); await open('ANK-0143');
  await f.locator('.o2card').nth(2).getByRole('button', { name: 'Change' }).click(); if (phone) { /* one size row is closed on the phone: price field is separate */ }
  await fid('pg-price-0').fill('2900'); ok(await bar.getByRole('button', { name: 'Send and next' }).count() === 1 && (await txt(f.locator('.sect[data-sect=price]'))).includes('Price'), `${tag} r3b Manager step 3: Send and next`); await shot('r3b-18-manager-step3');
  await go(); await f.locator('.o2ok, .o2miss').first().waitFor();
  ok((await txt(f.locator('.pgh'))).includes('WAITING') && (await txt(f.locator('.o2cards'))).includes('waiting for Asha') && await bar.getByRole('button', { name: 'Publish' }).getAttribute('aria-disabled') === 'true' && (await txt(bar)).includes('Waiting for Asha to approve the price'), `${tag} r3b Manager Check: WAITING, price waiting for Asha, Publish blocked`); await stampsOk('manager check'); await svgs('manager'); await shot('r3b-19-manager-check');
  await pg.locator('#r-editor').check({ force: true }); await f.locator('.ready').waitFor();
  await open('RNG-0012'); await f.locator('.o2card').nth(2).getByRole('button', { name: 'Change' }).click();
  ok(await f.locator('[data-fid="pg-price-0"]').count() === 0 && (await txt(f.locator('.sect[data-sect=price]'))).includes('Price is set by Asha or Ravi') && await bar.getByRole('button', { name: 'Save and next' }).count() === 1, `${tag} r3b Editor step 3: stock only, no price field`); await shot('r3b-20-editor-step3');
  await go(); await f.locator('.o2ok, .o2miss').first().waitFor(); ok(await bar.getByRole('button', { name: 'Publish' }).count() === 0, `${tag} r3b Editor Check has no Publish: ${await flat(bar)}`); await shot('r3b-21-editor-check');
  await open('ANK-0142'); ok(await title() === 'This product is live', `${tag} r3b Editor on a live product: Check`);
  await f.locator('.o2card').nth(1).getByRole('button', { name: 'Change' }).click();
  ok(await f.locator('.lock').count() === 1 && await f.locator('[data-o2="name"]').count() === 0 && await bar.getByRole('button', { name: 'Next', exact: true }).count() === 1, `${tag} r3b Editor on a live product: details read only`); await shot('r3b-22-editor-live');
  await f.locator('.stp', { hasText: 'Price and stock' }).click(); ok(await f.locator('[data-save="table"]').count() === 0 && await f.locator('[data-fid="pg-0-qty"], .szsum').count() >= 1, `${tag} r3b Editor on a live product: stock still editable`);
  await addBtn.click(); await f.locator('.stepbar').waitFor(); await go(); await go().catch(() => {});
  await pg.locator('#r-owner').check({ force: true }); await f.locator('.ready').waitFor();

  // ----- menu: Preview, Copy, Archive; Practice; skeleton; empty -----
  await open('RNG-0012'); await f.locator('[data-act="pmore"]').click(); ok(await f.locator('.sheet').getByRole('button', { name: 'Preview' }).count() === 1 && await f.locator('.sheet').getByRole('button', { name: 'Copy product' }).count() === 1 && await f.locator('.sheet').getByRole('button', { name: 'Archive' }).count() === 1, `${tag} r3b "…" menu has Preview, Copy, Archive`); await shot('r3b-23-menu');
  await f.locator('.sheet').getByRole('button', { name: 'Preview' }).click(); ok((await txt(f.locator('.pband'))).includes('Preview.'), `${tag} r3b Preview from the menu`); await f.getByRole('button', { name: 'Close preview' }).click();
  const before = await pg.evaluate(() => window.__mock.S.products.length);
  await f.locator('[data-act="pmore"]').click(); await f.getByRole('button', { name: 'Copy product' }).click(); await f.getByRole('button', { name: 'Make a copy' }).click(); await f.getByRole('button', { name: 'Copying…' }).click({ force: true, timeout: 500 }).catch(() => {});
  await f.locator('.toast', { hasText: 'Copied as' }).waitFor(); ok((await pg.evaluate(() => window.__mock.S.products.length)) === before + 1 && (await txt(f.locator('.pgh'))).includes('DRAFT'), `${tag} r3b double tap on Copy makes one copy, a draft`);
  await open('RNG-0007'); await f.locator('[data-act="pmore"]').click(); await f.locator('.sheet').getByRole('button', { name: 'Archive' }).click(); ok((await txt(f.locator('.toast'))).includes('Archived') && await f.locator('.toast button', { hasText: 'Undo' }).count() === 1, `${tag} r3b Archive with Undo`); await f.locator('.toast button', { hasText: 'Undo' }).click();
  await pg.locator('#t-prac').check({ force: true }); await f.locator('.band').waitFor(); await addBtn.click(); await f.locator('.stepbar').waitFor(); ok(await f.locator('.band').count() === 1, `${tag} r3b Practice: step with the band`); await shot('r3b-24-practice');
  await f.locator('[data-act="back"]').first().click(); await pg.locator('#t-prac').uncheck({ force: true });
  await open('RNG-0012'); await pg.locator('#t-load').check({ force: true }); await f.locator('.pgskel').waitFor(); ok(await f.locator('.pgskel .bar').count() >= 10, `${tag} r3b loading skeleton`); await shot('r3b-25-skeleton'); await pg.locator('#t-load').uncheck({ force: true });
  await st('priceerr'); ok(await stepNow() === 3 && (await txt(f.locator('.sect[data-sect=price]'))).includes('Could not load Price'), `${tag} r3b section error on step 3`); await st('priceerr');
  await f.locator('.nav-btn, .rail-btn').filter({ hasText: 'Today' }).first().click(); await st('nocats'); await addBtn.click(); ok((await txt(f.locator('.sheet'))).includes('Add a category first'), `${tag} r3b no categories: empty state`); await f.locator('.sheet-head [aria-label="Close"]').click(); await st('nocats');

  // ----- Compare page -----
  await pg.locator('#go-cmp').click(); await f.locator('.cmptask').first().waitFor();
  ok(await f.locator('.cmptask').count() === 3 && (await txt(f.locator('main'))).includes('4 taps and 6 entries') && (await txt(f.locator('main'))).includes('12 taps and 10 entries') && await f.locator('.cmpscript li').count() === 12, `${tag} r3b Compare: 3 tasks, 12-step checklist`);
  await svgs('compare'); await words('compare'); await t44('compare'); await shot('r3b-26-compare');
  await f.locator('.cmpscript li').nth(2).scrollIntoViewIfNeeded(); await f.locator('[data-act="cmp-tick"][data-arg="0"]').click(); ok(await f.locator('[data-act="cmp-tick"][data-arg="0"]').getAttribute('aria-checked') === 'true' && (await txt(f.locator('main'))).includes('1 of 12 done'), `${tag} r3b checklist tick`); await shot('r3b-27-compare-script');
  await f.getByRole('button', { name: 'Start in Option 2' }).click(); await f.locator('.stepbar').waitFor(); ok(await pg.locator('#o-2').isChecked() && await title() === 'Step 1 of 4: Photo', `${tag} r3b Start opens Option 2 step 1`); await f.locator('[data-act="back"]').first().click();
  await pg.locator('#go-cmp').click(); await f.getByRole('button', { name: 'Start in Option 1' }).click(); await f.locator('.qaform').waitFor(); ok(await pg.locator('#o-1').isChecked(), `${tag} r3b Start opens Option 1 Quick add`); await f.locator('.sheet-head [aria-label="Close"]').click();
  await stampsOk('r3b end'); await words('r3b end');
  await pg.locator('#go-reset').click();
}
