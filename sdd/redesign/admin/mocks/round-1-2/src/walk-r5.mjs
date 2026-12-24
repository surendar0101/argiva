// Round 5: Today, Approvals, Categories and silver types, Settings (part A). Called from walk.mjs after the Round 4 walk, in all four passes.
// Part B: add its checks as more blocks at the end of r5walk, before the Practice block, using the same helpers.
export async function r5walk({ pg, f, frame, tag, ok, shot, noBigSvg, stampsOk }) {
  const phone = frame === 'phone';
  const txt = async (l) => (await l.innerText()).replace(/\s+/g, ' ');
  const ev = (fn, a) => pg.evaluate(fn, a);
  const role = async (r) => { await pg.locator('#r-' + r).check({ force: true }); };
  const net = async (n) => { await pg.locator('#n-' + n).check({ force: true }); };
  const st = async (s) => { await pg.locator('.r5menu summary').click(); await pg.locator(`[data-r5state="${s}"]`).click(); await pg.locator('.r5menu summary').click(); await pg.waitForTimeout(60); };
  const st4 = async (s) => { await pg.locator('.r4menu summary').click(); await pg.locator(`[data-r4state="${s}"]`).click(); await pg.locator('.r4menu summary').click(); await pg.waitForTimeout(60); };
  const nav = async (name) => {
    if (name === 'Today' || name === 'Products' || name === 'Prices') { await f.locator(phone ? '.nav-btn' : '.rail-btn').filter({ hasText: name }).first().click(); return; }
    if (phone) { await f.locator('.nav-btn', { hasText: 'More' }).click(); await f.locator('.sheet .menu-item', { hasText: name }).first().click(); }
    else await f.locator('.rail-btn', { hasText: name }).first().click();
  };
  const today = async () => { await nav('Today'); await f.locator('h1', { hasText: 'Today' }).waitFor(); };
  const main = () => f.locator('main');
  const sheet = () => f.locator('.sheet');
  const cover = () => f.locator('.r7cover'); /* Round 7: every ended sign-in is this one cover */
  const signin7 = async () => { await f.locator('.r7cover [data-act="r7-fill"]').click(); await f.locator('.r7cover [data-act="r7-cgo"]').click(); };
    const sbtn = (n) => f.locator('.sheet').getByRole('button', { name: n, exact: true });
  const btn = (n) => f.getByRole('button', { name: n, exact: true });
  const toast = async (re) => { await f.locator('.toast', { hasText: re }).waitFor(); return txt(f.locator('.toast')); };
  const writes = () => ev(() => window.__mock.S.r4.writes);
  const prices = () => ev(() => JSON.stringify(window.__mock.S.products.map((p) => [p.code, p.price, (p.sizes || []).map((r) => r.price)])));
  const reset = async () => { await net('online'); await role('owner'); await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor(); await f.locator('.r5needs:not(.skel)').waitFor(); };
  const BANNED = /\b(calculator|piece rate|composition|by piece|by count|dashboard|playground|reject(ed)?)\b/i;
  /* every screen: no sideways scroll, 44px targets, one status line at most, no banned words */
  const screenOk = async (label) => {
    const r = await f.evaluate((fr) => {
      const c = [...fr.querySelectorAll('.content, .sheet-body')];
      const small = [...fr.querySelectorAll('button, a[href], select, input:not([type=checkbox]):not([type=radio]), .r5sw label')].filter((e) => e.offsetParent !== null && !e.closest('.toasts') && (e.offsetWidth < 44 || e.offsetHeight < 44)).map((e) => (e.textContent || e.getAttribute('data-r5') || '').trim().slice(0, 20) + ' ' + e.className);
      return { wide: c.filter((e) => e.scrollWidth > e.clientWidth + 1).length + [...fr.querySelectorAll('.r5chips .chip')].filter((e) => e.scrollWidth > e.clientWidth + 1).length, small, status: fr.querySelectorAll('[role=status]:not(.toasts)').length, text: [...fr.querySelectorAll('main, .sheet')].map((e) => e.innerText).join(' ') };
    });
    ok(r.wide === 0 && !r.small.length && r.status <= 1 && !BANNED.test(r.text) && !/undefined|NaN/.test(r.text), `${tag} r5 ${label}: no sideways scroll, targets >= 44px, one status line, no banned words ${JSON.stringify({ wide: r.wide, small: r.small.slice(0, 4), status: r.status, banned: (r.text.match(BANNED) || [''])[0] })}`);
    await noBigSvg('r5 ' + label);
  };
  const rowsText = async () => (await f.locator('.r5needs .need').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());

  // ============ Today ============
  await reset();
  await nav('Products'); await today();
  const owner = await rowsText();
  ok(owner.join(' | ') === '3 approvals waiting | 12 prices out of date | 2 drafts ready to publish | 4 drafts missing something | 5 low stock | 3/5 Getting started: 3 of 5', `${tag} r5 t-01 Owner rows ranked: ${owner.join(' | ')}`);
  ok((await txt(main())).includes('Tue 23 Dec') && await f.locator('.pick').count() === 3 && await f.locator('main [data-act="copylast"]').count() === 1, `${tag} r5 t-01 date, three recent products, Copy last product`);
  const words = await main().evaluate((m) => { const c = m.cloneNode(true); c.querySelectorAll('.nm,.num,.stamp,.avatar,.mono,.price').forEach((e) => e.remove()); document.body.appendChild(c); const t = c.innerText; c.remove(); return t.split(/\s+/).filter((x) => x && !/^[\d·:/→+−().,%]+$/.test(x)).length; });
  console.log('note', tag, 'r5 Today owner interface words', words);
  ok(words <= 60, `${tag} r5 Today words ${words} <= 60`);
  await screenOk('today'); await stampsOk('r5 today'); await shot('r5-t01-owner');
  await ev(() => { document.querySelectorAll('[data-frame]').forEach((e) => { e.dataset.seen = ''; }); window.__mock.F.phone.seen = false; window.__mock.F.computer.seen = false; });
  await nav('Products'); await nav('Today');
  ok(await f.locator('.r5wait .skel-stamp').count() >= 1 && await f.locator('.r5needs[aria-busy="true"]').count() === 1, `${tag} r5 t-07 rows load one by one (stamp outlines, no whole-screen spinner)`);
  await f.locator('.r5needs:not(.skel)').waitFor();
  await st('tile'); const failed = await rowsText();
  ok(failed[0].includes('Approvals: could not load. Try again') && failed.length === 6, `${tag} r5 t-07 one row failed, the others show`); await shot('r5-t07-tilefail');
  await f.locator('[data-act="r5-retrytile"]').click(); ok((await rowsText())[0] === '3 approvals waiting', `${tag} r5 t-07 Try again brings the row back`);
  await net('offline'); ok((await txt(main())).includes('Offline. Counts from 10:42.') && await f.locator('.need').count() === 6, `${tag} r5 t-08 offline note, rows still there`); await shot('r5-t08-offline'); await net('online');
  await pg.locator('#t-clear').check({ force: true }); ok(await f.locator('.need').count() === 0 && (await txt(main())).includes('Nothing waiting.'), `${tag} r5 t-06 all clear`); await shot('r5-t06-clear'); await pg.locator('#t-clear').uncheck({ force: true });
  await role('manager'); await today(); await f.locator('.r5needs:not(.skel)').waitFor();
  const mr = await rowsText();
  ok(mr[0] === '1 sent back' && mr[1] === '12 prices out of date' && mr[2] === '2 waiting for Asha', `${tag} r5 t-02 Manager: ${mr.join(' | ')}`); await screenOk('today manager'); await shot('r5-t02-manager');
  await role('editor'); await today(); await f.locator('.r5needs:not(.skel)').waitFor();
  const er = await rowsText();
  ok(er[0] === '1 sent back' && er[1] === '4 drafts to finish' && er[2] === '5 low stock to count' && !/price|approval/i.test(er.join(' ')), `${tag} r5 t-03 Editor, no price rows: ${er.join(' | ')}`); await screenOk('today editor'); await shot('r5-t03-editor');
  await role('owner'); await pg.locator('#t-new').check({ force: true }); await today();
  let gs = await txt(main());
  ok(await f.locator('.checklist li').count() === 5 && await f.locator('.checklist .tick.on').count() === 0 && /Add a silver type.*Check the size lists.*Add your first product.*Set its price.*Publish it/.test(gs) && gs.includes('Rounding: nearest ₹1 · GST off. Change') && gs.includes('Try it in Practice first.'), `${tag} r5 t-04 Owner brand-new: 0 of 5, rounding line`); await screenOk('brand new'); await shot('r5-t04-new-owner');
  await role('manager'); await today(); gs = await txt(main());
  ok(/Ask for a silver type/.test(gs) && /Send its price to Asha/.test(gs) && !/Rounding:/.test(gs), `${tag} r5 t-04 Manager brand-new`); await shot('r5-t04-new-manager');
  await role('editor'); await today(); gs = await txt(main());
  ok(gs.includes('No silver types yet. Asha adds them first.') && await f.locator('.checklist').count() === 0 && !/price/i.test(gs), `${tag} r5 t-04 Editor brand-new`); await shot('r5-t04-new-editor');
  await role('owner'); await today(); await f.locator('[data-act="r5-gshide"]').click(); ok(await f.locator('.checklist').count() === 0 && (await txt(main())).includes('Getting started is hidden'), `${tag} r5 t-05 Hide this`);
  await f.locator('[data-act="r5-gsshow"]').click(); await f.locator('[data-act="check"][data-arg="gs-lists|lists"]').click(); await today();
  ok(await f.locator('.checklist .tick.on').count() === 1, `${tag} r5 t-05 a visited step ticks`); await shot('r5-t05-ticked');
  await pg.locator('#t-new').uncheck({ force: true });

  // ============ Approvals ============
  await reset(); await nav('Approvals'); await f.locator('h1', { hasText: 'Approvals' }).waitFor();
  const chips = await txt(f.locator('.r5chips'));
  ok(chips === 'All 3 Prices 2 Silver types 1 Offers 0', `${tag} r5 a-01 chips: ${chips}`);
  const order = await f.locator('.r5ap .req .who').allInnerTexts();
  ok(order.map((t) => t.replace(/.*· /s, '')).join() === '09:58,10:31,10:42', `${tag} r5 a-01 waiting longest first: ${order.join(' / ').replace(/\n/g, ' ')}`);
  ok((await txt(f.locator('.r5ap'))).includes('New silver type "Oxidised 92.5%" ₹86 a gram, 92.5%, oxidised, 3 charges'), `${tag} r5 a-01 silver type card`);
  await screenOk('approvals'); await shot('r5-a01-owner');
  await f.locator('[data-act="r5-chip"][data-arg="types"]').click(); ok(await f.locator('.r5ap .req').count() === 1 && await btn('Approve all shown (1)').count() === 1, `${tag} r5 a-01 a chip filters, Approve all follows what is shown`);
  await f.locator('[data-act="r5-chip"][data-arg="all"]').click();
  await f.locator('.r5ap .req', { hasText: 'GFT-0004' }).locator('[data-act="r5-back"]').click();
  ok((await txt(sheet())).includes('Send back to Ravi?') && (await txt(sheet())).includes('Reason (optional)') && await f.locator('[data-r5="reason"]').getAttribute('maxlength') === '500', `${tag} r5 a-02 send back sheet, reason capped at 500`);
  await f.locator('[data-r5="reason"]').fill('x'.repeat(480)); ok((await txt(sheet())).includes('480 of 500'), `${tag} r5 a-02 counter shows near the end`);
  await f.locator('[data-r5="reason"]').fill('Check weight'); await screenOk('send back sheet'); await shot('r5-a02-sendback');
  await sbtn('Send back').click(); await toast('Sent back.');
  ok(await ev(() => window.__mock.S.approvals.find((a) => a.code === 'GFT-0004').note) === 'Check weight' && await f.locator('.toast button').count() === 0, `${tag} r5 a-02 reason kept, no Undo`);
  await f.locator('.r5ap .req', { hasText: 'GFT-0004' }).waitFor({ state: 'detached' }); ok(true, `${tag} r5 a-02 the sent-back card leaves the list`);
  const w0 = await writes();
  const pB = await prices(), ap0 = await ev(() => JSON.stringify(window.__mock.S.approvals));
  await f.locator('.r5ap .req', { hasText: 'RNG-0007' }).locator('[data-act="r5-approve"]').click();
  let one = await txt(sheet());
  ok(one.includes('Approve ₹1,290 for RNG-0007') && one.includes('Customers see it at once.') && await sbtn('Approve').count() === 1 && await sbtn('Go back').count() === 1 && await prices() === pB && await writes() === w0, `${tag} r5 B7 a single Approve asks first, nothing live yet: ${one}`); await screenOk('single approve'); await shot('r5-a01-confirm');
  await sbtn('Go back').click();
  ok(await sheet().count() === 0 && await prices() === pB && await ev(() => JSON.stringify(window.__mock.S.approvals)) === ap0 && await writes() === w0, `${tag} r5 B7 Go back changes nothing`);
  await f.locator('[data-ap="1"] [data-act="r5-approve"]').click(); await net('offline');
  ok(await sbtn('Approve').getAttribute('aria-disabled') === 'true', `${tag} r5 B7 the confirm is off when offline`); await sbtn('Approve').click({ force: true }); ok(await writes() === w0 && await prices() === pB, `${tag} r5 B7 offline tap writes nothing`); await net('online');
  await sbtn('Approve').evaluate((e) => { e.click(); e.click(); });
  ok((await txt(f.locator('[data-ap="1"]'))).includes('Approving…'), `${tag} r5 a-01 button reads Approving…`);
  const t1 = await toast('Approved.');
  ok(t1.includes('Approved. RNG-0007 is ₹1,290 now.') && !/Undo/.test(t1) && await writes() - w0 === 1, `${tag} r5 a-01 approved once on a double tap, no Undo: ${t1} (writes +${await writes() - w0})`);
  ok((await txt(f.locator('[data-ap="1"]'))).includes('APPROVED') && await f.locator('[data-ap="1"] .stamp').count() === 0, `${tag} r5 a-01 card strikes to an APPROVED line, no stamp`); await shot('r5-a01-approved');
  await f.locator('[data-ap="1"]').waitFor({ state: 'detached' }); ok(true, `${tag} r5 a-01 approved card leaves after 2 s`);
  await reset(); await st4('batch'); await nav('Approvals');
  ok(await btn('Approve all shown (3)').count() === 1 && await f.locator('.r4batch').count() === 1, `${tag} r5 a-03 Approve all shown leaves the batch out`);
  await btn('Approve all shown (3)').click(); let s = await txt(sheet());
  ok(s.includes('Approve 3 changes?') && s.includes('2 prices go live at once.') && s.includes('1 silver type is added or changed.') && s.includes('Batches have their own button.') && await sbtn('Approve 3').count() === 1, `${tag} r5 a-03 sheet: ${s.slice(0, 160)}`); await screenOk('approve all sheet'); await shot('r5-a03-all');
  await sbtn('Go back').click(); await st('stale'); await st('invalid'); await st('ravioff');
  s = await txt(main());
  const rng = f.locator('[data-ap="1"]'), typ = f.locator('[data-ap="2"]');
  ok((await txt(rng)).includes('The price changed at 10:40 (Asha) after Ravi sent this.') && await rng.getByRole('button', { name: 'Approve' }).count() === 0 && await rng.getByRole('button', { name: 'Open product' }).count() === 1, `${tag} r5 a-04 stale: only Send back and Open product`);
  ok((await txt(typ)).includes('This can no longer be approved: the name is used by another silver type.') && (await typ.getByRole('button').allInnerTexts()).join() === 'Send back', `${tag} r5 a-04 no longer valid: only Send back`);
  ok(s.includes('Ravi is switched off.'), `${tag} r5 a-04 switched-off line`); await shot('r5-a04-problems');
  await f.locator('[data-ap="3"] [data-act="r5-approve"]').click(); ok((await txt(sheet())).includes('Ravi is switched off.'), `${tag} r5 a-04 the confirm says Ravi is switched off`); await sbtn('Go back').click(); await st('ravioff');
  await net('offline'); ok(await f.locator('[data-ap="3"] [data-act="r5-approve"]').getAttribute('aria-disabled') === 'true' && await f.locator('[data-ap="3"] [data-act="r5-back"]').getAttribute('aria-disabled') === 'true' && (await txt(f.locator('[data-ap="3"]'))).includes('Needs a connection'), `${tag} r5 a-06 offline: decisions disabled`); await shot('r5-a06-offline'); await net('online');
  await st('apfail'); ok((await txt(main())).includes('Could not load approvals. Try again.'), `${tag} r5 a-06 error`); await shot('r5-a06-error'); await btn('Try again').click(); ok(await f.locator('.r5ap .req').count() === 3, `${tag} r5 a-06 Try again`);
  await pg.locator('#t-load').check({ force: true }); ok(await f.locator('main .skel .srow').count() === 3, `${tag} r5 a-06 three card skeletons`); await pg.locator('#t-load').uncheck({ force: true });
  await pg.locator('#t-clear').check({ force: true }); ok((await txt(main())).includes('Nothing to approve.'), `${tag} r5 a-06 empty`); await pg.locator('#t-clear').uncheck({ force: true });
  await reset(); await role('manager'); await nav('Sent for approval'); await f.locator('h1', { hasText: 'Sent for approval' }).waitFor();
  ok(await txt(f.locator('.r5chips')) === 'Sent back 1 Waiting 2 Approved 7 days', `${tag} r5 a-05 Manager chips: ${await txt(f.locator('.r5chips'))}`);
  ok((await txt(main())).includes('Sent back: Check the price') && await btn('Open').count() === 1 && await btn('Remove').count() === 1 && await f.locator('[data-act="r5-approve"]').count() === 0, `${tag} r5 a-05 sent back with reason, Open and Remove, no Approve`); await screenOk('manager sent back'); await shot('r5-a05-back');
  await f.locator('[data-act="r5-mchip"][data-arg="wait"]').click(); ok((await txt(main())).includes('Waiting for Asha since 10:42') && await btn('Take back').count() === 2, `${tag} r5 a-05 waiting with Take back`); await shot('r5-a05-waiting');
  await f.locator('[data-ap="1"] [data-act="r5-take"]').click(); ok((await txt(sheet())).includes('Asha no longer sees this request.'), `${tag} r5 a-05 Take back asks first`); await sbtn('Take back').click(); await toast('Taken back.'); ok(await btn('Take back').count() === 1, `${tag} r5 a-05 taken back`);
  await f.locator('[data-act="r5-mchip"][data-arg="back"]').click(); await btn('Open').click(); await f.locator('main', { hasText: 'Coin pendant' }).waitFor(); ok(true, `${tag} r5 a-05 Open goes to the product`);
  await role('editor'); await today(); if (phone) { await f.locator('.nav-btn', { hasText: 'More' }).click(); ok(!/Approval|Settings|Staff|People|History/.test(await txt(sheet())), `${tag} r5 Editor menu has no Approvals or Settings`); await f.locator('.sheet-head [aria-label="Close"]').click(); } else ok(!/Approval|Settings|Staff|People|History/.test(await txt(f.locator('.rail'))), `${tag} r5 Editor menu has no Approvals or Settings`);

  // ============ Categories ============
  await reset(); await nav('Categories'); await f.locator('h1', { hasText: 'Categories' }).waitFor();
  ok(await f.locator('.r5row').count() === 7 && await f.locator('button.r5row').count() === 0 && (await txt(main())).includes('Shop categories come from the shop\'s set-up. To add one, ask the developer.') && await f.locator('[data-future=shopcat]:visible').count() === 0, `${tag} r5 c-01 shop categories are read only, Add category hidden`); await screenOk('shop categories'); await shot('r5-c01-shop');
  await st('future'); ok(await f.locator('[data-future=shopcat]:visible').count() === 1, `${tag} r5 f-01 Show future reveals Add category`); await st('future');
  await f.locator('[data-act="r5-part"][data-arg="types"]').click();
  s = await txt(main());
  ok(/92\.5% plain ₹86 a gram · 92\.5% · Plain · 3 charges/.test(s) && s.includes('Switched off') && s.includes('Purity not checked') && s.includes('New type waiting for Asha') && await btn('Add silver type').count() === 1, `${tag} r5 c-02 silver types list`); await screenOk('silver types'); await shot('r5-c02-types');
  const plain = () => f.locator('button.r5row', { hasText: '92.5% plain' });
  await plain().click();
  ok(await f.locator('[data-r5="rate"]').count() === 0 && (await txt(sheet())).includes('₹86 since 2 Dec. Change in Prices'), `${tag} r5 c-03 rate is read only after creation, with a link to Prices`);
  ok(await sbtn('Save').getAttribute('aria-disabled') === 'true', `${tag} r5 c-03 Save off until something changes`); await screenOk('type sheet'); await shot('r5-c03-existing');
  await f.locator('[data-r5="copy"]').selectOption('80% plain'); ok((await txt(sheet())).includes('Replace the 3 charges here with those of 80% plain?'), `${tag} r5 c-03 Copy charges asks before replacing`); await shot('r5-c03-copy'); await sbtn('Keep mine').click();
  ok(await f.locator('.r5charge').count() === 3, `${tag} r5 c-03 Keep mine keeps the rows`);
  await btn('Add charge').click(); await f.locator('[data-fid="r5-cn3"]').fill('Polish'); await f.locator('[data-fid="r5-ca3"]').fill('5'); await f.locator('[data-fid="r5-ck3"]').selectOption('fixed');
  await f.locator('.sheet-head [aria-label="Close"]').click(); ok((await txt(sheet())).includes('Charges not saved.') && await sbtn('Leave').count() === 1 && await sbtn('Stay').count() === 1, `${tag} r5 c-03 unsaved guard`); await sbtn('Stay').click();
  const p0 = await prices(), w1 = await writes();
  await sbtn('Save').click(); const t2 = await toast('Saved.');
  ok(/Saved\. No price has changed yet\. \d+ products? to review\./.test(t2) && await f.locator('.toast button', { hasText: 'Review' }).count() === 1 && await prices() === p0 && await writes() - w1 === 1, `${tag} r5 c-03 saved, no price changed: ${t2}`);
  ok((await txt(plain())).includes('4 charges'), `${tag} r5 c-03 the list shows 4 charges`);
  await plain().click(); await f.locator('.sheet-body [data-act="r5-toprices"]').click(); await f.locator('h1', { hasText: 'Prices' }).waitFor(); ok(true, `${tag} r5 c-03 Change in Prices lands on Prices`);
  await nav('Categories'); await f.locator('[data-act="r5-part"][data-arg="types"]').click();
  await plain().click(); await f.locator('[data-r5="on"]').uncheck(); await sbtn('Save').click(); s = await txt(sheet());
  ok(/\d+ products use it\. They keep their prices\. It can't be picked for new products\./.test(s), `${tag} r5 c-04 switch off an in-use type confirms`); await shot('r5-c04-off');
  const p1 = await prices(); await sbtn('Switch off').click(); await toast('Saved.');
  ok((await txt(plain())).includes('Switched off') && await prices() === p1 && await ev(() => window.__mock.S.r5.types.length) === 7, `${tag} r5 c-04 switched off, not deleted, prices kept`);
  await btn('Add silver type').click(); await f.locator('[data-r5="name"]').fill('92.5% PLAIN'); await sbtn('Save').click(); ok((await txt(sheet())).includes("Already used by '92.5% plain'") && (await txt(sheet())).includes('Type the rate per gram.'), `${tag} r5 c-03 name is unique, rate required when creating`);
  await f.locator('[data-r5="name"]').fill('92.5% satin'); await f.locator('[data-r5="rate"]').fill('90'); await f.locator('[data-r5="copy"]').selectOption('92.5% oxidised'); ok(await f.locator('.r5charge').count() === 2, `${tag} r5 c-03 new type copies charges`); await shot('r5-c03-new');
  await sbtn('Save').click(); await toast('Saved.'); ok((await txt(f.locator('button.r5row', { hasText: '92.5% satin' }))).includes('₹90 a gram'), `${tag} r5 c-03 new type is listed`);
  await plain().click(); ok(await f.locator('[data-r5="rate"]').count() === 0, `${tag} r5 c-03 rate stays read only`); await f.locator('.sheet-head [aria-label="Close"]').click();
  await reset(); await role('manager'); await nav('Categories'); await f.locator('[data-act="r5-part"][data-arg="types"]').click();
  ok(await btn('Ask for a silver type').count() === 1, `${tag} r5 c-04 Manager asks for a type`);
  await plain().click(); await f.locator('[data-fid="r5-ca0"]').fill('15'); const w2 = await writes();
  await sbtn('Send for approval').click(); await toast('Sent for approval.');
  ok((await txt(plain())).includes('Change waiting for Asha') && await ev(() => window.__mock.S.r5.types[0].charges[0].a) === '12', `${tag} r5 c-04 Manager's change waits, the type is unchanged`); await shot('r5-c04-manager');
  await role('owner'); await nav('Approvals'); ok((await txt(f.locator('.r5ap'))).includes('Making: ₹12 a gram → ₹15 a gram'), `${tag} r5 a-01 silver type change card shows old and new`);
  await f.locator('.r5ap .req', { hasText: 'Change to silver type' }).locator('[data-act="r5-approve"]').click();
  ok((await txt(sheet())).includes('Change silver type "92.5% plain"?') && (await txt(sheet())).includes('No saved price changes.') && await ev(() => window.__mock.S.r5.types[0].charges[0].a) === '12', `${tag} r5 B7 a silver type request has its own confirm`); await shot('r5-a01-confirmtype'); await sbtn('Approve').click(); await toast('Approved.');
  ok(await ev(() => window.__mock.S.r5.types[0].charges[0].a) === '15', `${tag} r5 c-04 Owner approves and it applies`);
  await role('editor'); await nav('Categories'); await f.locator('[data-act="r5-part"][data-arg="types"]').click(); ok(await f.locator('[data-act="r5-type"][data-arg=""]').count() === 0, `${tag} r5 c-04 Editor has no add button`);
  await plain().click(); ok(await f.locator('.sheet input:not([disabled]), .sheet select:not([disabled])').count() === 0 && await f.locator('.sheet input.price').count() === 0 && await f.locator('.sheet-foot').count() === 0, `${tag} r5 c-04 Editor looks only, no price field`); await screenOk('editor type sheet'); await shot('r5-c04-editor');
  await f.locator('.sheet-head [aria-label="Close"]').click();

  // ============ Settings ============
  await reset(); await nav('Settings'); await f.locator('h1', { hasText: 'Settings' }).waitFor();
  ok(await f.locator('[data-act="r5-setsave"]').count() === 1 && await f.locator('[data-act="r5-setsave"]').getAttribute('aria-disabled') === 'true' && await f.locator('.r5sect').count() === 5 && await f.locator('.r5look').count() === 4, `${tag} r5 s-01 five sections, one Save, off until changed`);
  ok((await txt(main())).includes('₹1,234.40 becomes ₹1,230'), `${tag} r5 s-01 rounding read-back`); await screenOk('settings'); await shot('r5-s01-settings');
  const p2 = await prices();
  await f.locator('[data-act="r5-opt"][data-arg="round|1"]').click(); ok((await txt(main())).includes('₹1,234.40 becomes ₹1,234'), `${tag} r5 s-01 read-back follows ₹1`);
  await f.locator('[data-r5="gst"]').check(); s = await txt(main());
  ok(/\d+ prices? will show with GST added\. You review them in Prices before customers see them\./.test(s) && s.includes('₹1,234 shows as ₹1,271 with GST') && await btn('Save 2 changes').count() === 1, `${tag} r5 s-02 GST warning before Save, Save names the count`); await shot('r5-s02-gst');
  await btn('Save 2 changes').click(); ok((await txt(main())).includes('Type the 15-character GST number.'), `${tag} r5 s-02 GST number shape checked`);
  await f.locator('[data-r5="gstNo"]').fill('33ABCDE1234F1Z5');
  await nav('Today'); ok((await txt(sheet())).includes('3 changes not saved'), `${tag} r5 s-05 leaving asks first`); await shot('r5-s05-guard'); await sbtn('Stay').click();
  await net('offline'); ok(await f.locator('[data-act="r5-setsave"]').getAttribute('aria-disabled') === 'true' && await f.locator('[data-r5="gstNo"]').inputValue() === '33ABCDE1234F1Z5', `${tag} r5 s-05 offline: Save off, typing kept`); await shot('r5-s05-offline'); await net('online');
  const w3 = await writes(); await btn('Save 3 changes').click(); const t3 = await toast('Saved.');
  ok(/Saved\. No price has changed yet\. \d+ prices to review\./.test(t3) && await prices() === p2 && await writes() - w3 === 1, `${tag} r5 s-03 saved, no saved price changed: ${t3}`); await shot('r5-s03-saved');
  await today(); ok((await txt(f.locator('.need', { hasText: 'out of date' }))).includes('GST switched on'), `${tag} r5 t-01 Today names the cause`); await shot('r5-t01-cause');
  await nav('Prices'); await f.locator('h1', { hasText: 'Prices' }).waitFor(); ok(/no longer match/.test(await txt(main())), `${tag} r5 s-03 Prices lists the out-of-date prices for review`);
  await reset(); await nav('Settings'); await f.locator('[data-act="r5-opt"][data-arg="round|50"]').click(); await btn('Save 1 change').click(); await toast('Saved.'); await f.locator('.toast button', { hasText: 'Review' }).click(); await f.locator('h1', { hasText: 'Prices' }).waitFor(); ok(true, `${tag} r5 s-03 Review opens Prices`);
  await today(); ok((await txt(f.locator('.need', { hasText: 'out of date' }))).includes('Rounding changed'), `${tag} r5 t-01 cause line: Rounding changed`);
  await reset(); await nav('Settings');
  await f.locator('[data-act="r5-look"][data-arg="warm"]').click(); await f.locator('.pband').waitFor(); ok((await txt(f.locator('.pband'))).includes('Preview of a look: Warm craft. Customers still see Chandni.'), `${tag} r5 s-04 preview band`); await shot('r5-s04-preview'); await f.locator('.pband').getByRole('button', { name: 'Close preview' }).click(); await f.locator('[data-act="r5-use"]').first().waitFor();
  await f.locator('[data-act="r5-use"][data-arg="warm"]').click(); ok(await ev(() => window.__mock.S.r5.look) === 'chandni', `${tag} r5 s-04 nothing changes before the confirm`); await shot('r5-s04-confirm'); await sbtn('Use this look').click(); await toast('Customers see Warm craft now.'); ok(true, `${tag} r5 s-04 look changed after confirm`);
  await role('manager'); ok((await txt(main())).includes('Tue 23 Dec') || (await txt(main())).includes('This is for the Owner.'), `${tag} r5 Manager is not left on Settings`);
  if (phone) { await f.locator('.nav-btn', { hasText: 'More' }).click(); ok(!/Settings/.test(await txt(sheet())), `${tag} r5 Manager has no Settings`); await f.locator('.sheet-head [aria-label="Close"]').click(); } else ok(!/Settings/.test(await txt(f.locator('.rail'))), `${tag} r5 Manager has no Settings`);

  // ============ Part B: Size lists and tags ============
  const st3 = async (s) => { await pg.locator('.statesmenu:not(.r4menu):not(.r5menu):not(.r7menu) summary').click(); await pg.locator(`[data-state="${s}"]`).click(); await pg.locator('.statesmenu:not(.r4menu):not(.r5menu):not(.r7menu) summary').click(); await pg.waitForTimeout(60); };
  const r5s = () => ev(() => window.__mock.S.r5);
  const close = async () => { await f.locator('.sheet-head [aria-label="Close"]').click(); };
  const open = async (name) => { await nav(name); await f.locator('h1', { hasText: name }).waitFor(); };
  const listBtn = (id) => f.locator(`main [data-act="r5-list"][data-arg="${id}"]`);
  const values = () => f.locator('.sheet .r5val input').evaluateAll((els) => els.map((e) => e.value));
  await reset(); await open('Size lists and tags');
  ok((await txt(main())).includes('Used by 24 products') && await f.locator('main .r5jumps .chip').count() === 3 && await f.locator('main .r5tags').count() === 2, `${tag} r5 l-01 size lists, jump links, occasion and style chips`); await screenOk('lists'); await shot('r5-l01-lists');
  await listBtn('ring').click();
  await f.locator('[data-r5="ladd"]').fill('13'); await sbtn('Add size').click();
  await f.locator('.sheet [aria-label="Move 13 up"]').click();
  ok((await values()).join(',') === '7,8,9,10,11,13,12', `${tag} r5 l-01 add 13 and move it up: ${(await values()).join(',')}`);
  await f.locator('.sheet [aria-label="Move 13 down"]').click(); ok((await values()).join(',') === '7,8,9,10,11,12,13', `${tag} r5 l-01 move down`);
  ok(await f.locator('.sheet [aria-label="Remove 7"]').count() === 0 && await f.locator('.sheet [aria-label="Remove 12"]').count() === 1, `${tag} r5 l-01 a used value can only be retired; an unused one has Remove`);
  await f.locator('.sheet [aria-label="Retire 7"]').click();
  ok((await txt(sheet())).includes("Used by 6 products. They keep it; new products can't pick it."), `${tag} r5 l-01 retire line for a used value`); await screenOk('list sheet'); await shot('r5-l01-sheet');
  await f.locator('[data-r5="ladd"]').fill('8'); await sbtn('Add size').click(); ok((await txt(sheet())).includes('"8" is already in this list.'), `${tag} r5 l-01 duplicate refused`); await shot('r5-l01-duplicate');
  await f.locator('[data-r5="ladd"]').fill('');
  await close(); ok((await txt(sheet())).includes('List not saved.'), `${tag} r5 l-01 unsaved guard`); await sbtn('Stay').click();
  await net('offline'); ok(await sbtn('Save list').getAttribute('aria-disabled') === 'true' && (await txt(sheet())).includes('Needs a connection'), `${tag} r5 l-01 offline: Save list off`); await net('online');
  const lw = await writes(); await sbtn('Save list').click(); await toast('Saved Ring sizes.');
  ok(await writes() - lw === 1 && await ev(() => window.__mock.S.r5.lists[0].values.filter((v) => v.v === '7' && v.retired).length) === 1, `${tag} r5 l-01 saved once; 7 is retired, not deleted`);
  await listBtn('occ').click(); ok((await txt(sheet())).includes('Retired (2)') && await f.locator('.sheet [data-act="r5-ldel"]').count() === 0, `${tag} r5 l-02 retired values listed; tags are only retired`);
  await f.locator('.sheet [aria-label="Bring back Office"]').click(); ok((await txt(sheet())).includes('Retired (1)'), `${tag} r5 l-02 bring back`);
  await f.locator('.sheet [data-fid="r5-lv0"]').fill('Weddings'); await shot('r5-l02-occasions');
  await st('listclash'); await sbtn('Save list').click(); s = await txt(sheet());
  ok(s.includes('Ravi saved this list at 10:41. Look again.') && await sbtn('Use theirs').count() === 1 && await sbtn('Keep mine').count() === 1 && await ev(() => window.__mock.S.r5.lists[2].values[0].v) === 'Wedding', `${tag} r5 l-02 clash: nothing overwritten`); await screenOk('list clash'); await shot('r5-l02-clash');
  await sbtn('Keep mine').click(); await toast('Saved Occasions.'); ok(await ev(() => window.__mock.S.r5.lists[2].values[0].v) === 'Weddings', `${tag} r5 l-02 Keep mine saves mine`);
  ok(await ev(() => window.__mock.S.r5.lists[2].values.filter((v) => v.v === 'Party').length) === 1, `${tag} r5 l-02 Keep mine also keeps the value Ravi added`);
  await role('manager'); await open('Size lists and tags'); await listBtn('sty').click(); ok(await sbtn('Save list').count() === 1, `${tag} r5 l-01 Manager edits lists`); await close();
  await role('editor'); if (phone) { await f.locator('.nav-btn', { hasText: 'More' }).click(); ok(!/Size lists|People|History/.test(await txt(sheet())), `${tag} r5 l-01 Editor has no Size lists, People, History`); await close(); } else ok(!/Size lists|People|History/.test(await txt(f.locator('.rail'))), `${tag} r5 l-01 Editor has no Size lists, People, History`);

  // ============ People ============
  const pmenu = async (id) => { await f.locator(`[data-person="${id}"] [data-act="r5-person"]`).click(); };
  const pdo = async (k) => { await f.locator(`.sheet [data-act="r5-pdo"][data-arg="${k}"]`).click(); };
  await reset(); await open('People');
  s = await txt(main());
  ok(await f.locator('.r5person').count() === 5 && /Active · last in 10:42/.test(s) && s.includes('Temporary password, not used yet') && s.includes('Switched off') && (await txt(f.locator('[data-person="asha"]'))).includes('You'), `${tag} r5 u-01 people with every state and the You row`); await screenOk('people'); await shot('r5-u01-people');
  await pmenu('asha'); s = await txt(sheet());
  ok(await f.locator('.sheet [data-arg="role"], .sheet [data-arg="off"]').count() === 0 && s.includes("You can't change your own role or switch yourself off."), `${tag} r5 u-03 no self role change or switch-off`);
  ok(s.includes('Asha is the only Owner. Add another Owner first.'), `${tag} r5 u-03 last Owner kept`); await screenOk('own row menu'); await shot('r5-u03-lastowner'); await close();
  await f.locator('[data-act="r5-padd"]').click(); await f.locator('[data-r5="pname"]').fill('Kiran'); await f.locator('[data-r5="pemail"]').fill('RAVI@example.com'); await sbtn('Add Kiran').click();
  ok((await txt(sheet())).includes('Already used by another person.'), `${tag} r5 u-02 email is unique, case ignored`);
  await f.locator('[data-r5="pemail"]').fill('Kiran@Example.com'); await screenOk('add person'); await shot('r5-u02-add');
  const uw = await writes(); await sbtn('Add Kiran').click(); await f.locator('[data-pw5]').waitFor();
  const pw = await f.locator('[data-pw5]').innerText();
  ok((await txt(sheet())).includes('Give Kiran this temporary password. It shows once.') && /^SAMPLE-made-up-\d+$/.test(pw) && await writes() - uw === 1, `${tag} r5 u-02 one-time sample password`); await screenOk('password sheet'); await shot('r5-u02-password');
  await sbtn('Copy').click(); await sbtn('Done').click();
  const leak = await ev((p) => [document.querySelector('.stage').innerHTML.includes(p), JSON.stringify(window.__mock.S).includes(p), JSON.stringify({ ...sessionStorage }).includes(p), JSON.stringify({ ...localStorage }).includes(p)], pw);
  ok(leak.every((x) => !x), `${tag} r5 u-02 password gone after Done: page, state, storage ${JSON.stringify(leak)}`);
  ok(await ev(() => window.__mock.S.r5.people.at(-1).email === 'kiran@example.com' && window.__mock.S.r5.people.at(-1).role === 'editor'), `${tag} r5 u-02 email lower-cased, Catalog Editor`);
  await pmenu('ravi'); await pdo('role'); await f.locator('.sheet [data-act="r5-prole"][data-arg="editor"]').click();
  ok((await txt(sheet())).includes('Ravi is signed out everywhere.'), `${tag} r5 u-03 role change says signed out everywhere`); await screenOk('change role'); await shot('r5-u03-role');
  await st('roleclash'); await sbtn('Change role').click(); ok((await txt(sheet())).includes("Ravi's role changed at 10:41. Look again."), `${tag} r5 u-03 role clash refused`); await shot('r5-u03-roleclash');
  await f.locator('.sheet [data-act="r5-prole"][data-arg="manager"]').click(); await sbtn('Change role').click(); await toast('signed out everywhere');
  await pmenu('ravi'); await pdo('off'); ok((await txt(sheet())).includes('Ravi is signed out everywhere.'), `${tag} r5 u-03 switch off says signed out everywhere`); await shot('r5-u03-off'); await sbtn('Switch off').click(); await toast('Switched Ravi off.');
  ok((await txt(f.locator('[data-person="ravi"]'))).includes('Switched off') && (await r5s()).raviOff === true, `${tag} r5 u-01 Ravi is off, approvals know it`);
  await pmenu('meena'); await pdo('reset'); await sbtn('Make a new one').click(); await f.locator('[data-pw5]').waitFor(); const pw2 = await f.locator('[data-pw5]').innerText(); await close();
  ok(!(await ev((p) => JSON.stringify(window.__mock.S).includes(p) || document.querySelector('.stage').innerHTML.includes(p), pw2)), `${tag} r5 u-02 closing the sheet also wipes it`);
  ok(!(await ev((l) => l.some((p) => JSON.stringify(window.__mock.S.r5.hist).includes(p)), [pw, pw2])), `${tag} r5 h-01 History never holds a password`);
  await pmenu('meena'); await pdo('auth'); await sbtn('Reset code app').click(); await toast('Code app reset.');
  await net('offline'); ok(await f.locator('[data-act="r5-padd"]').getAttribute('aria-disabled') === 'true', `${tag} r5 u-01 offline: Add person off`); await net('online');

  // ============ History ============
  await open('History');
  ok(await f.locator('.r5ev').count() === 50 && (await txt(f.locator('.r5ev').first())).includes('Asha reset the code app for Meena.'), `${tag} r5 h-01 50 rows a page, the latest action first`);
  await reset(); await open('History');
  ok(await f.locator('.r5ev').count() === 50 && await f.locator('main input, main [data-act*="del"], main [data-act*="edit"]').count() === 0, `${tag} r5 h-01 read only, 50 rows`); await screenOk('history'); await shot('r5-h01-history');
  await btn('Show 50 more').click(); ok(await f.locator('.r5ev').count() === 100, `${tag} r5 h-01 Show 50 more`);
  const inF = async (fn) => { if (phone) await f.locator('main [data-act="r5-hfil"]').click(); await fn(); if (phone) await close(); }; /* r5 fix B5 */
  const hf = async (k) => { await inF(() => f.locator(`[data-act="r5-hf"][data-arg="${k}"]`).click()); };
  await hf('when|today'); ok(await f.locator('.r5ev').count() === 6, `${tag} r5 h-01 Today`);
  ok(await f.locator('.r5batch').count() === 0, `${tag} r5 h-01 batch collapsed`);
  await btn('Show 38').click(); ok(await f.locator('.r5batch span').count() === 38, `${tag} r5 h-01 batch opens`); await shot('r5-h01-batch');
  await hf('who|Ravi'); ok(await f.locator('.r5ev').count() === 2 && (await f.locator('.r5ev .avatar').allInnerTexts()).every((x) => x === 'R'), `${tag} r5 h-01 Who Ravi, Today`); await shot('r5-h01-ravi');
  await hf('what|settings'); ok((await txt(main())).includes('Nothing in this period.'), `${tag} r5 h-02 empty`); await screenOk('history empty'); await shot('r5-h02-empty');
  await hf('what|all'); await hf('who|all'); await hf('when|pick'); await inF(async () => { await f.locator('[data-r5="hfrom"]').fill('2026-12-22'); await f.locator('[data-r5="hto"]').fill('2026-12-22'); });
  ok(await f.locator('.r5ev').count() === 7 && (await txt(main())).includes('22 Dec'), `${tag} r5 h-01 pick dates: ${await f.locator('.r5ev').count()} rows`);
  await inF(() => f.locator('[data-r5="hfrom"]').fill('2026-12-23')); ok((await txt(main())).includes('"From" must be on or before "To".'), `${tag} r5 h-02 dates validated`);
  await st('scrfail'); ok((await txt(main())).includes('Could not load history. Try again.'), `${tag} r5 h-02 error`); await shot('r5-h02-error'); await btn('Try again').click();
  await role('manager'); await open('History'); ok(await f.locator('.r5ev').count() === 50, `${tag} r5 h-01 Manager sees all History`);

  // ============ Help and the guide ============
  await reset(); await open('Help');
  ok(await f.locator('main .checklist li').count() === 5 && await f.locator('main [data-act="r5-topic"]').count() >= 12, `${tag} r5 e-01 search, 5 steps, topics`); await screenOk('help'); await shot('r5-e01-help');
  await f.locator('[data-r5="helpq"]').fill('price'); ok(await f.locator('main [data-act="r5-topic"]').count() >= 2, `${tag} r5 e-01 search finds`);
  await f.locator('[data-r5="helpq"]').fill('zzzz'); ok((await txt(main())).includes("Nothing found. Try 'price' or 'photo'."), `${tag} r5 e-01 nothing found`); await shot('r5-e01-nothing');
  await f.locator('[data-r5="helpq"]').fill('');
  let over = 0; const ids = await f.locator('main [data-act="r5-topic"]').evaluateAll((els) => els.map((e) => e.dataset.arg));
  for (const id of ids) { await f.locator(`main [data-act="r5-topic"][data-arg="${id}"]`).click(); if ((await f.locator('.r5topic').innerText()).split(/\s+/).length > 120) over++; await close(); }
  ok(over === 0, `${tag} r5 e-01 every topic is at most 120 words`);
  await btn('Skip for now').click(); ok((await r5s()).gsHide === true, `${tag} r5 e-01 guide can be skipped`);
  await today(); await f.locator('.r5needs:not(.skel)').waitFor(); ok(await f.locator('.need', { hasText: 'Getting started' }).count() === 0, `${tag} r5 e-01 skipped: no Today row`);
  await open('Help'); await btn('Show again on Today').click(); await today(); await f.locator('.r5needs:not(.skel)').waitFor(); ok(await f.locator('.need', { hasText: 'Getting started' }).count() === 1, `${tag} r5 e-01 replay: the row is back`);
  for (const [r, step] of [['manager', 'Ask for a silver type'], ['editor', 'Asha or Ravi publishes it']]) { await role(r); await open('Help'); ok((await txt(main())).includes(step), `${tag} r5 e-01 ${r} has own steps`); await shot('r5-e01-help-' + r); }
  await reset(); await open('Settings');
  if (phone) await f.locator('[data-act="openhelp"]').first().click(); else await f.locator('main [data-act="openhelp"]').click();
  ok((await txt(sheet())).includes('Settings holds rounding, GST') && (await txt(sheet())).startsWith('Settings'), `${tag} r5 B6 "?" on Settings opens the Settings topic`); await screenOk('topic sheet'); await shot('r5-e01-topic');
  await sbtn('Try it in Practice').click(); await f.locator('h1', { hasText: 'Settings' }).waitFor(); ok(await f.locator('.band').count() === 1, `${tag} r5 e-01 Try it in Practice enters Practice on that screen`);
  await f.getByRole('button', { name: 'Exit practice' }).click();

  // ============ Refused and hidden slots ============
  await reset(); await role('editor'); await st('refused');
  ok((await txt(main())).includes('This is for the Owner. Ask Asha.') && await f.locator('.r5refused').count() === 1 && await f.locator('.r5person').count() === 0, `${tag} r5 e-02 Editor refused on People`); await screenOk('refused'); await shot('r5-e02-editor');
  await btn('Back to Today').click(); await f.locator('h1', { hasText: 'Today' }).waitFor();
  await role('manager'); await st('refused'); ok((await txt(main())).includes('This is for the Owner. Ask Asha.') && await f.locator('.r5sect').count() === 0, `${tag} r5 e-02 Manager refused on Settings`); await shot('r5-e02-manager');
  await reset(); ok(await f.locator('[data-future="orders"]:visible').count() === 0, `${tag} r5 f-01 Orders slots hidden by default`);
  await st('future'); ok(await f.locator('[data-future="orders"]:visible').count() >= 1, `${tag} r5 f-01 Orders slots shown by Show future`); await shot('r5-f01-orders'); await st('future');

  // ============ Part A gaps: Settings clash, sheet kept after sign-out ============
  await reset(); await open('Settings'); await f.locator('[data-r5="low"]').fill('4'); await st('setclash'); await btn('Save 1 change').click();
  ok((await txt(f.locator('.actionbar'))).includes('Stock alert was saved at 10:41 on another device. Look again.') && (await r5s()).low === 3, `${tag} r5 s-06 settings clash: nothing overwritten`); await screenOk('settings clash'); await shot('r5-s06-clash');
  await btn('Keep mine').click(); await toast('Saved.'); ok((await r5s()).low === 4, `${tag} r5 s-06 Keep mine saves`);
  await reset(); await open('Categories'); await f.locator('[data-act="r5-part"][data-arg="types"]').click(); await f.locator('button.r5row', { hasText: '92.5% plain' }).click();
  await f.locator('[data-fid="r5-ca0"]').fill('17'); await st3('signout'); await sbtn('Save').click();
  ok((await txt(cover())).includes('Your sign-in ended.') && await ev(() => Object.keys(sessionStorage).some((k) => k.startsWith('argiva.mock.r5sheet.asha'))) && await ev(() => window.__mock.S.r5.types[0].charges[0].a) === '12', `${tag} r5 c-05 sign-in ended: typing kept for that person, nothing saved`); await shot('r5-c05-signin');
  await pg.keyboard.press('Escape'); ok(await cover().count() === 1 && await f.locator('[data-fid="r5-ca0"], .sheet').count() === 0, `${tag} r5 c-05 the cover does not close and hides the typing`);
  await signin7();
  ok(await f.locator('[data-fid="r5-ca0"]').inputValue() === '17' && (await txt(sheet())).includes('Your typing was kept.') && await ev(() => !Object.keys(sessionStorage).some((k) => k.startsWith('argiva.mock.r5sheet'))), `${tag} r5 c-05 sheet restored after sign-in`); await shot('r5-c05-restored');
  await sbtn('Save').click(); await toast('Saved.');

  // ============ Review fixes: silver type clash, stale and renamed requests, Settings draft, true counts ============
  const types = async () => { await open('Categories'); await f.locator('[data-act="r5-part"][data-arg="types"]').click(); };
  const plainRow = () => f.locator('button.r5row', { hasText: '92.5% plain' });
  const t0 = () => ev(() => window.__mock.S.r5.types[0]);
  await reset(); await types(); await plainRow().click(); await f.locator('[data-r5="checked"]').uncheck();
  await st('typeclash'); await sbtn('Save').click(); s = await txt(sheet());
  ok(s.includes('This silver type was saved at 10:41 by someone else. Look again.') && (await t0()).checked === true, `${tag} r5 c-06 silver type clash: nothing overwritten`); ok(await f.evaluate((fr) => { const q = fr.querySelector('.sheet .r5ask').getBoundingClientRect(), b = fr.querySelector('.sheet-body').getBoundingClientRect(); return q.top >= b.top - 1 && q.bottom <= b.bottom + 1; }), `${tag} r5 c-06 the clash question is in view`); await screenOk('silver type clash'); await shot('r5-c06-clash');
  await sbtn('Keep mine').click(); await sbtn('Save').click(); await toast('Saved.');
  ok((await t0()).checked === false && (await t0()).charges.some((c) => c.n === 'Polish'), `${tag} r5 c-06 Keep mine keeps my field and their new charge`);
  await reset(); await role('manager'); await types(); await plainRow().click(); await f.locator('[data-r5="name"]').fill('92.5% classic'); await sbtn('Send for approval').click(); await toast('Sent for approval.');
  await role('owner'); await open('Approvals'); await f.locator('.r5ap .req', { hasText: 'Change to silver type' }).locator('[data-act="r5-approve"]').click(); await sbtn('Approve').click(); await toast('Approved.');
  ok((await t0()).name === '92.5% classic' && await ev(() => !!window.__mock.S.r4.rates['92.5% classic'] && !window.__mock.S.r4.rates['92.5% plain']), `${tag} r5 c-06 an approved new name is applied and keeps its rate`);
  await reset(); await role('manager'); await types(); await plainRow().click(); await f.locator('[data-fid="r5-ca0"]').fill('15'); await sbtn('Send for approval').click(); await toast('Sent for approval.');
  await role('owner'); await st('typeclash'); await open('Approvals'); const late = f.locator('.r5ap .req', { hasText: 'Change to silver type' });
  ok((await txt(late)).includes('This silver type changed after Ravi sent this.') && await late.locator('[data-act="r5-approve"]').count() === 0 && await late.locator('[data-act="r5-back"]').count() === 1, `${tag} r5 a-04 stale silver type request can only be sent back`);
  await reset(); await open('Approvals'); await btn('Approve all shown (3)').click(); await st('stale'); await sbtn('Approve 3').click(); const tp = await toast('Approved 2 changes.');
  ok(tp.includes('1 changed meanwhile and stays waiting.'), `${tag} r5 a-03 the toast counts only what was approved: ${tp}`);
  await reset(); await open('Settings'); await st('setclash'); ok(await btn('Save').getAttribute('aria-disabled') === 'true' && await f.locator('[data-r5="low"]').inputValue() === '3', `${tag} r5 s-07 a field changed elsewhere is not my change`);
  await f.locator('[data-r5="low"]').fill('5'); await f.locator('[data-act="openhelp"]').click(); await sbtn('Try it in Practice').click();
  ok((await txt(sheet())).includes('1 change not saved') && await f.locator('.band').count() === 0, `${tag} r5 s-07 entering Practice asks about unsaved Settings`); await sbtn('Stay').click(); ok(await f.locator('[data-r5="low"]').inputValue() === '5', `${tag} r5 s-07 Stay keeps the typing`);
  await btn('Save 1 change').click(); await toast('Saved.'); await reset();

  // ============ Fix pass: sign-in ended on Settings, Approvals, People (B1) ============
  const snap1 = () => ev(() => { const S = window.__mock.S; return JSON.stringify([S.r5.look, S.r5.low, S.r5.people, S.approvals, S.r4.batches, S.r5.hist, S.r4.writes]); });
  const signed = async () => (await txt(cover())).includes('Your sign-in ended.');
  await reset(); await open('Settings'); await f.locator('[data-r5="low"]').fill('6'); await st3('signout'); const s1 = await snap1();
  await btn('Save 1 change').click(); ok(await signed() && await snap1() === s1, `${tag} r5 B1 Settings stops at the sign-in sheet, nothing written`); await shot('r5-b1-settings');
  await signin7(); ok(await sheet().count() === 0 && await f.locator('[data-r5="low"]').inputValue() === '6' && await snap1() === s1, `${tag} r5 B1 Settings typing kept, still unsaved after sign-in`);
  await btn('Save 1 change').click(); await toast('Saved.'); ok((await r5s()).low === 6, `${tag} r5 B1 Settings saves once signed in`);
  await reset(); await open('Approvals'); await f.locator('[data-ap="3"] [data-act="r5-back"], .r5ap .req:has-text("GFT-0004") [data-act="r5-back"]').first().click(); await f.locator('[data-r5="reason"]').fill('Weigh it again'); await st3('signout'); const s2 = await snap1();
  await sbtn('Send back').click(); ok(await signed() && await snap1() === s2, `${tag} r5 B1 Approvals stops at the sign-in sheet, nothing written`);
  await signin7(); ok(await f.locator('[data-r5="reason"]').inputValue() === 'Weigh it again' && await snap1() === s2, `${tag} r5 B1 the typed reason is kept`); await shot('r5-b1-reason'); await close();
  await f.locator('[data-ap="1"] [data-act="r5-approve"]').click(); await st3('signout'); const s3 = await snap1(); await sbtn('Approve').click(); ok(await signed() && await snap1() === s3, `${tag} r5 B1 a single approval writes nothing while signed out`);
  await signin7(); await sbtn('Approve').click(); await toast('Approved.');
  await reset(); await open('People'); await f.locator('[data-act="r5-padd"]').click(); await f.locator('[data-r5="pname"]').fill('Latha'); await f.locator('[data-r5="pemail"]').fill('latha@example.com'); await st3('signout'); const s4 = await snap1();
  await sbtn('Add Latha').click(); ok(await signed() && await snap1() === s4 && await f.locator('[data-pw5]').count() === 0, `${tag} r5 B1 People stops at the sign-in sheet, no person, no password`);
  await signin7(); ok(await f.locator('[data-r5="pname"]').inputValue() === 'Latha' && await f.locator('[data-r5="pemail"]').inputValue() === 'latha@example.com' && (await txt(sheet())).includes('Your typing was kept.'), `${tag} r5 B1 People typing kept`); await shot('r5-b1-people');
  await sbtn('Add Latha').click(); await f.locator('[data-pw5]').waitFor(); const pw1 = await f.locator('[data-pw5]').innerText();
  ok(!(await ev((p) => JSON.stringify(sessionStorage) .includes(p) || JSON.stringify(localStorage).includes(p), pw1)), `${tag} r5 B1 the temporary password is never kept`); await sbtn('Done').click();

  // ============ Fix pass: batch Send back has the same reason sheet (B3) ============
  await reset(); await st4('batch'); await open('Approvals'); const w5 = await writes();
  await f.locator('[data-act="r4-bback"]').click(); ok((await txt(sheet())).includes('Send back to Ravi?') && await f.locator('[data-r5="reason"]').count() === 1 && await writes() === w5 && await ev(() => window.__mock.S.r4.batches[0].st) === 'pending', `${tag} r5 B3 batch Send back asks for a reason first`); await screenOk('batch send back'); await shot('r5-b3-sheet');
  await sbtn('Go back').click(); ok(await ev(() => window.__mock.S.r4.batches[0].st) === 'pending' && await writes() === w5, `${tag} r5 B3 Go back keeps the batch waiting`);
  await f.locator('[data-act="r4-bback"]').click(); await f.locator('[data-r5="reason"]').fill('Rate is old'); await sbtn('Send back').evaluate((e) => { e.click(); e.click(); }); await toast('Sent back.');
  ok(await ev(() => window.__mock.S.r4.batches[0].st) === 'sent' && await writes() - w5 === 1, `${tag} r5 B3 sent back once`);
  await role('manager'); await open('Sent for approval'); await f.locator('[data-act="r5-mchip"][data-arg="back"]').click();
  ok((await txt(f.locator('.r4bl'))).includes('Sent back: Rate is old'), `${tag} r5 B3 Ravi sees the reason`); await shot('r5-b3-manager');

  // ============ Fix pass: History has product saves, Take back and Remove (B2) ============
  const hist = () => ev(() => window.__mock.S.r5.hist.filter((x) => x.day === 0).map((x) => x.text));
  const prod = async (code) => { await nav('Products'); await f.locator(`[data-act="product"][data-arg="${code}"]`).first().click(); await f.locator('.ready, .phead').first().waitFor(); };
  await reset(); await prod('ANK-0142'); await f.locator('[data-fid="pg-name"]').fill('Leaf anklet new'); await f.locator('[data-fid="pg-name"]').blur(); await pg.waitForTimeout(1500);
  ok((await hist())[0] === 'Asha edited ANK-0142.', `${tag} r5 B2 a product page save is in History: ${(await hist())[0]}`);
  await role('manager'); await open('Sent for approval'); await f.locator('[data-act="r5-mchip"][data-arg="wait"]').click(); await f.locator('.r5ap [data-act="r5-take"]').first().click(); await sbtn('Take back').click(); await toast('Taken back.');
  ok((await hist())[0].startsWith('Ravi took back '), `${tag} r5 B2 Take back is in History: ${(await hist())[0]}`);
  await f.locator('[data-act="r5-mchip"][data-arg="back"]').click(); await f.locator('[data-act="r5-remove"]').first().click(); await toast('Removed.');
  ok((await hist())[0].startsWith('Ravi removed the sent-back '), `${tag} r5 B2 Remove is in History: ${(await hist())[0]}`);
  await reset(); const h0 = await ev(() => JSON.stringify(window.__mock.S.r5.hist)); await pg.locator('#t-prac').check({ force: true }); await prod('ANK-0142'); await f.locator('[data-fid="pg-name"]').fill('Practice name'); await f.locator('[data-fid="pg-name"]').blur(); await pg.waitForTimeout(1500);
  ok((await hist())[0] === 'Asha edited ANK-0142.', `${tag} r5 B2 Practice keeps its own list`);
  await f.getByRole('button', { name: 'Exit practice' }).click(); ok(await ev(() => JSON.stringify(window.__mock.S.r5.hist)) === h0, `${tag} r5 B2 nothing from Practice reaches the real History`);

  // ============ Re-check of the fix pass: Practice and running saves, sizes in requests, sign-in on Prices and products ============
  const probe = (g, a) => pg.evaluate(async ([src, fr, a2]) => {
    const M = window.__mock, S = M.S, F = M.F[fr], wait = (ms) => new Promise((r) => setTimeout(r, ms)), P = (c) => S.products.find((p) => p.code === c);
    const tap = (act, arg) => { let e = [...F.el.querySelectorAll(`[data-act="${act}"]`)].find((x) => arg == null || x.dataset.arg === String(arg)), own = !e; if (own) { e = document.createElement('button'); e.dataset.act = act; if (arg != null) e.dataset.arg = arg; F.el.appendChild(e); } e.click(); if (own) e.remove(); };
    const type = (sel, v, blur) => { const e = F.el.querySelector(sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); if (blur) e.dispatchEvent(new Event('change', { bubbles: true })); };
    const real = () => JSON.stringify([S.products.map((p) => [p.code, p.name, p.status, p.sizes.map((r) => [r.n, r.price, r.pend])]), S.r4.rates, S.r5.hist, S.approvals.length]);
    return (0, eval)('(' + src + ')')({ M, S, F, wait, P, tap, type, real, sheet: () => F.sheet && F.sheet.t, signin: () => { F.el.querySelector('.r7cover [data-act="r7-fill"]').click(); F.el.querySelector('.r7cover [data-act="r7-cgo"]').click(); }, a: a2 });
  }, [g.toString(), frame, a]);
  await reset(); ok(await probe(async (x) => { x.tap('product', 'ANK-0142'); await x.wait(900); x.type('[data-fid="pg-name"]', 'New name', true); x.tap('practice-on'); x.tap('practice-on'); x.tap('nav', 'practice'); await x.wait(1300); const on = x.S.practice; x.tap('practice-off'); return on === true && !x.S.practice; }), `${tag} r5 re-check: more taps on Practice while a save runs do not switch it back`);
  await reset(); const lk = await probe(async (x) => {
    const r0 = x.real(), out = [];
    x.tap('practice-on'); x.tap('product', 'ANK-0142'); await x.wait(900); x.type('[data-fid="pg-name"]', 'Practice only'); x.tap('practice-off'); await x.wait(1600); out.push(!x.S.practice && x.real() === r0);
    x.tap('practice-on'); x.tap('product', 'ANK-0142'); await x.wait(900); x.tap('samplephoto', 'pg'); x.tap('practice-off'); await x.wait(1800); out.push(!x.S.practice && x.real() === r0);
    x.tap('practice-on'); x.tap('nav', 'prices'); x.tap('r4-part', 'many'); await x.wait(100); x.tap('r4-dir', 'raise'); x.F.screen.mn.unit = 'pct'; x.F.screen.mn.amt = '10'; x.tap('r4-mtall'); x.tap('r4-pubopen'); x.tap('r4-pub'); x.tap('closesheet'); x.tap('practice-off'); await x.wait(2500); out.push(!x.S.practice && x.real() === r0);
    return out; });
  ok(lk.every(Boolean), `${tag} r5 re-check: leaving Practice right after typing, during a photo upload, or after closing a running publish leaves the real shop as it was ${JSON.stringify(lk)}`);
  await reset(); const held = await probe(async (x) => { x.tap('product', 'ANK-0142'); await x.wait(900); x.S.r3.signedOut = true; x.type('[data-fid="pg-name"]', 'Kept name', true); const q = x.S.r3.queue.length, up = !!x.F.el.querySelector('.r7cover'), doors = x.F.el.querySelectorAll('[data-act="practice-on"], [data-act="nav"]').length; x.signin(); await x.wait(1200); return [q, up, doors, x.S.r3.queue.length, x.S.r5.hist[0].text]; });
  ok(JSON.stringify(held) === JSON.stringify([1, true, 0, 0, 'Asha edited ANK-0142.']), `${tag} r5 re-check: a field typed while signed out waits behind the cover (no way into Practice) and saves after sign-in ${JSON.stringify(held)}`);
  await reset(); await role('manager'); const sz = await probe(async (x) => {
    const p = x.S.products.find((q) => q.status === 'live' && q.mode === 'same' && q.sizes.filter((r) => r.on && r.price != null).length > 2), on = p.sizes.map((r, i) => (r.on && r.price != null ? i : -1)).filter((i) => i > -1);
    x.tap('product', p.code); await x.wait(900); p.pd = { [on[1]]: '5555', [on[2]]: '6666' }; x.tap('saveprice'); const ids = x.S.approvals.slice(-2).map((q) => q.id); return { code: p.code, i: on, was: p.sizes.map((r) => r.price), n: p.sizes[on[1]].n, ids }; });
  await role('owner'); const sz2 = await probe(async (x) => { x.tap('nav', 'approvals'); await x.wait(100); x.tap('r5-approve', x.a.ids[0]); const t = x.F.el.querySelector('.sheet').innerText; x.tap('r5-oneok'); await x.wait(700); const p = x.P(x.a.code), one = p.sizes.map((r) => r.price), pend = p.sizes[x.a.i[2]].pend; x.tap('r5-approve', x.a.ids[1]); x.tap('r5-oneok'); await x.wait(700); return { t, one, pend, two: p.sizes.map((r) => r.price) }; }, sz);
  const sw1 = sz.was.map((v, i) => (i === sz.i[1] ? 5555 : v)), sw2 = sw1.map((v, i) => (i === sz.i[2] ? 6666 : v));
  ok(sz2.t.includes('size ' + sz.n) && JSON.stringify(sz2.one) === JSON.stringify(sw1) && sz2.pend === 6666 && JSON.stringify(sz2.two) === JSON.stringify(sw2), `${tag} r5 re-check: approving one size changes that size only, and the other size keeps waiting ${JSON.stringify(sz2)}`);
  await reset(); const gate = await probe(async (x) => {
    const live = x.S.products.find((p) => p.status === 'live').code, out = [];
    const go = async (name, pre, act, arg) => { await pre(); x.S.r3.signedOut = true; const s = x.real(); x.tap(act, arg); await x.wait(500); if (x.real() !== s || !x.F.el.querySelector('.r7cover')) out.push(name); x.signin(); await x.wait(50); if (x.real() !== s) out.push(name + ' after sign-in'); x.F.sheet = null; };
    const page = async () => { x.tap('product', live); await x.wait(900); };
    await go('price', async () => { await page(); x.type('[data-fid="pg-price-0"]', '4321'); }, 'saveprice'); if (!x.P(live).pd || x.P(live).pd[0] !== '4321') out.push('typed price lost'); x.P(live).pd = null;
    await go('unpublish', page, 'unpublish'); await go('archive', page, 'archive'); await go('copy', async () => { await page(); x.tap('copy'); }, 'copy-go');
    await go('rate', async () => { x.tap('nav', 'prices'); await x.wait(50); x.tap('r4-part', 'rate'); x.type('[data-r4="rate"]', '99'); }, 'r4-next1'); x.F.screen.rc = null;
    await go('offer', async () => { x.tap('nav', 'products'); x.S.r4.ticks[live] = 1; x.tap('r4-bulkoffer'); }, 'r4-offgo'); return out; });
  ok(gate.length === 0, `${tag} r5 re-check: nothing on Prices or a product is saved while signed out ${JSON.stringify(gate)}`);
  await reset();

  // ============ Fix pass: History filters on a phone (B5), "?" on the title line (B8) ============
  await reset(); await open('History');
  if (phone) {
    ok(await f.locator('main [data-act="r5-hfil"]').count() === 1 && await f.locator('main [data-act="r5-hf"]').count() === 0, `${tag} r5 B5 one Filters button, no chip rows`); await shot('r5-b5-history');
    await f.locator('main [data-act="r5-hfil"]').click(); await f.locator('[data-act="r5-hf"][data-arg="who|Ravi"]').click(); await f.locator('[data-act="r5-hf"][data-arg="what|prices"]').click(); await screenOk('history filters'); await shot('r5-b5-sheet'); await close();
    ok((await txt(f.locator('main [data-act="r5-hfil"]'))).includes('Filters (2)') && /Prices.*Ravi/.test(await txt(f.locator('main .r4act'))), `${tag} r5 B5 the filters in use show under the button`); await screenOk('history filtered'); await shot('r5-b5-active');
    await f.locator('main [data-act="r5-hclear"][data-arg="who"]').click(); ok((await txt(f.locator('main [data-act="r5-hfil"]'))).includes('Filters (1)') && await f.locator('main [data-act="r5-hclear"]').count() === 1, `${tag} r5 B5 a filter is removed from its chip`);
  } else {
    ok(await f.locator('main [data-act="r5-hf"]').count() > 10 && await f.locator('[data-act="r5-hfil"]').count() === 0, `${tag} r5 B5 computer keeps the filters on the page`);
    for (const name of ['Settings', 'History', 'People', 'Approvals', 'Categories']) {
      await open(name); const q = await f.locator('main [data-act="openhelp"]').boundingBox(), h = await f.locator('main h1').boundingBox();
      ok(q && h && q.y < h.y + h.height && q.y + q.height > h.y && q.x > h.x + h.width - 1, `${tag} r5 B8 "?" is on the title line on ${name}`);
    }
    await shot('r5-b8-categories');
  }

  // ============ Part B in Practice writes nothing real ============
  await reset();
  const snapB = () => ev(() => { const S = window.__mock.S; return JSON.stringify([S.r5.lists, S.r5.people, S.r5.hist]); });
  const beforeB = await snapB(), wB = await writes();
  await pg.locator('#t-prac').check({ force: true });
  await open('Size lists and tags'); await listBtn('ring').click(); await f.locator('[data-r5="ladd"]').fill('14'); await sbtn('Add size').click(); await sbtn('Save list').click(); ok((await toast('saved ring sizes.')).startsWith('Practice:'), `${tag} r5 Practice list toast`);
  await open('People'); ok((await txt(f.locator('[data-person="ravi"]'))).includes('(practice)'), `${tag} r5 Practice people are marked made up`);
  await f.locator('[data-act="r5-padd"]').click(); await f.locator('[data-r5="pname"]').fill('Kiran'); await f.locator('[data-r5="pemail"]').fill('kiran@example.com'); await sbtn('Add Kiran').click(); await f.locator('[data-pw5]').waitFor();
  ok(await f.locator('[data-pw5]').innerText() === 'practice-only', `${tag} r5 Practice temporary password is "practice-only"`); await sbtn('Done').click();
  ok((await toast('added kiran')).startsWith('Practice:'), `${tag} r5 Practice person toast`);
  await pmenu('ravi'); await pdo('off'); await sbtn('Switch off').click(); ok((await toast('switched ravi')).startsWith('Practice:'), `${tag} r5 Practice switch off toast`);
  await open('History'); ok(await f.locator('.r5ev').count() === 3, `${tag} r5 Practice History lists practice actions only: ${await f.locator('.r5ev').count()}`); await shot('r5-h01-practice');
  await f.getByRole('button', { name: 'Exit practice' }).click();
  ok(await snapB() === beforeB && await writes() === wB, `${tag} r5 part B in Practice writes nothing real`);

  // ============ Practice writes nothing real ============
  await reset();
  const before = await ev(() => { const S = window.__mock.S; return JSON.stringify([S.r5.types, S.r5.look, S.r4.gst, S.r4.rates, S.approvals, S.counts]); });
  const p3 = await prices(), w4 = await writes();
  await pg.locator('#t-prac').check({ force: true }); await today(); ok(await f.locator('.band').count() === 1 && await f.locator('.need').count() >= 1, `${tag} r5 t-09 Today in Practice`); await f.locator('.r5needs:not(.skel)').waitFor(); await shot('r5-t09-practice');
  await nav('Approvals'); await f.locator('[data-ap="1"] [data-act="r5-approve"]').click(); await sbtn('Approve').click(); ok((await toast('approved.')).startsWith('Practice:'), `${tag} r5 Practice approve toast`);
  await nav('Categories'); await f.locator('[data-act="r5-part"][data-arg="types"]').click(); await btn('Add silver type').click(); await f.locator('[data-r5="name"]').fill('Practice silver'); await f.locator('[data-r5="rate"]').fill('50'); await sbtn('Save').click(); ok((await toast('saved.')).startsWith('Practice:'), `${tag} r5 Practice silver type toast`);
  await nav('Settings'); await f.locator('[data-act="r5-opt"][data-arg="round|50"]').click(); await f.locator('[data-act="r5-opt"][data-arg="way|up"]').click(); await btn('Save 2 changes').click(); ok((await toast('saved.')).startsWith('Practice:'), `${tag} r5 Practice settings toast`);
  await f.locator('[data-act="r5-use"][data-arg="bold"]').click(); await sbtn('Use this look').click(); ok((await toast('customers see')).startsWith('Practice:'), `${tag} r5 Practice look toast`);
  await f.locator('[data-act="r5-opt"][data-arg="way|near"]').click();
  await f.evaluate((fr) => { fr.querySelector('[data-act="r5-setsave"]').click(); fr.querySelector('.band [data-act="practice-off"]').click(); }); /* leave while it still says Saving… */
  await f.locator('.band').waitFor({ state: 'detached' }); await pg.waitForTimeout(500);
  const after = await ev(() => { const S = window.__mock.S; return JSON.stringify([S.r5.types, S.r5.look, S.r4.gst, S.r4.rates, S.approvals, S.counts]); });
  ok(after === before && await prices() === p3 && await writes() === w4, `${tag} r5 Practice writes nothing real (writes ${w4} -> ${await writes()}, state restored ${after === before})`);
  await today(); await nav('Settings'); ok((await txt(main())).includes('₹1,234.40 becomes ₹1,230'), `${tag} r5 rounding back to the real setting after Practice`);
  await reset();
}
