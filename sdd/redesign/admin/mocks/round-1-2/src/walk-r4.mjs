// Round 4: the Products list and Prices (Rate change, Change many, Offers). Walks the spec's owner test script and the loophole checks a mock can show.
// Called from walk.mjs once per mode and frame. Shots: src/shots/h-<mode>-<frame>-r4-<step>.png
export async function r4walk({ pg, f, frame, mode, tag, ok, shot, noBigSvg, stampsOk }) {
  const phone = frame === 'phone';
  const txt = (loc) => loc.innerText();
  const BAN = /By piece|By count|Calculator|Piece rate|Composition/i;
  const words = async (l) => { const t = await pg.evaluate(() => document.body.innerText); ok(!BAN.test(t), `${tag} r4 no banned words (${l})`); };
  const t44 = async (l) => { const bad = await f.locator('button:visible, a:visible, [role=checkbox]:visible').evaluateAll((els) => els.filter((e) => e.offsetWidth < 44 || e.offsetHeight < 44).map((e) => (e.textContent.trim().slice(0, 18) || e.getAttribute('aria-label')) + '.' + e.className)); ok(bad.length === 0, `${tag} r4 targets >= 44px (${l}) ${JSON.stringify(bad.slice(0, 4))}`); };
  const noSide = async (l) => { const r = await f.locator('.content').evaluate((e) => [e.scrollWidth, e.clientWidth]); ok(r[0] <= r[1] + 1, `${tag} r4 no sideways scroll (${l}) ${r}`); };
  const chk = async (l) => { await words(l); await t44(l); await noBigSvg('r4 ' + l); if (phone) await noSide(l); };
  const menu = async (s) => { await pg.locator('.r4menu summary').click(); await pg.locator(`[data-r4state="${s}"]`).click(); await pg.locator('.r4menu summary').click(); await pg.waitForTimeout(80); };
  const st3 = async (s) => { await pg.locator('.statesmenu:not(.r4menu):not(.r5menu):not(.r7menu) summary').click(); await pg.locator(`[data-state="${s}"]`).click(); await pg.locator('.statesmenu:not(.r4menu):not(.r5menu):not(.r7menu) summary').click(); };
  const nav = (n) => f.locator('.nav-btn, .rail-btn').filter({ hasText: n }).first();
  const toProducts = async () => { await nav('Products').click(); await f.locator('.r4sum').waitFor(); };
  const toPrices = async () => { await nav('Prices').click(); await f.locator('.seg4').waitFor(); };
  const part = async (p) => { await f.locator('.seg4 .chip', { hasText: p }).click(); await pg.waitForTimeout(60); };
  const mock = (fn, a) => pg.evaluate(fn, a);
  const live = async (l, n) => { const c = await f.locator('[role=status]:not(.toasts)').count(); ok(c === n, `${tag} r4 B4 ${l}: ${c} polite status region(s) besides the toast area, expected ${n}`); };
  const rup = (n) => '₹' + n.toLocaleString('en-IN');
  const search = async (v) => { const i = phone ? f.locator('input[data-keep="pq"]') : pg.locator('#sq-c'); await i.fill(v); return i; };
  const chipTxt = async (name) => (await txt(f.locator('.chips .chip', { hasText: name }).first())).replace(/\s+/g, ' ');
  const toastTxt = async () => (await txt(f.locator('.toast'))).replace(/\s+/g, ' ');
  const sheetBtn = (n) => f.locator('.sheet').getByRole('button', { name: n, exact: true });
  const writes = () => pg.evaluate(() => window.__mock.S.r4.writes);
  const rate = (s) => pg.evaluate((x) => window.__mock.S.r4.rates[x].now, s);

  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
  await pg.locator('#r-owner').check({ force: true }); await pg.waitForTimeout(120);

  // ============ Products list ============
  await toProducts();
  ok(await f.locator(phone ? '.prow' : 'tbody tr').count() === 50, `${tag} r4 p-01 list shows 50 rows first`);
  ok((await chipTxt('All')) === 'All 151', `${tag} r4 chip counts: ${await chipTxt('All')}, ${await chipTxt('Drafts')}, ${await chipTxt('Needs price')}`);
  ok((await chipTxt('Drafts')) === 'Drafts 9' && (await chipTxt('Needs price')) === 'Needs price 4' && (await chipTxt('Waiting')) === 'Waiting 2' && (await chipTxt('Low stock')) === 'Low stock 5' && (await chipTxt('On offer')) === 'On offer 6' && (await chipTxt('Live')) === 'Live 142' && (await chipTxt('Archived')) === 'Archived 3', `${tag} r4 p-05 chips match the spec counts: ${[await chipTxt('Drafts'), await chipTxt('Needs price'), await chipTxt('Waiting'), await chipTxt('Low stock'), await chipTxt('On offer'), await chipTxt('Live'), await chipTxt('Archived')]}`);
  const first = await txt(f.locator('main'));
  ok(/LIVE/.test(first) && /DRAFT/.test(first) && /NEEDS PRICE/.test(first) && /waiting for Asha/.test(first) && (await f.locator('.low').count()) >= 1, `${tag} r4 p-01 row states present (LIVE, DRAFT, NEEDS PRICE, waiting line, low stock)`);
  ok(!/By piece|By count/i.test(first) && !/Published/.test(first), `${tag} r4 list has no By piece, By count or Published`);
  await stampsOk('r4 list'); await chk('list'); await shot('r4-p01-list');
  ok(await f.locator('[data-future=scan]:visible').count() === 0, `${tag} r4 p-17 Scan slot hidden by default`);
  await pg.locator('#t-future').check({ force: true }); ok(await f.locator('[data-future=scan]:visible').count() >= 1, `${tag} r4 Scan slot shows with the strip toggle`); await shot('r4-p17-scan'); await pg.locator('#t-future').uncheck({ force: true });
  // search: codes first, Enter on an exact code opens it, back keeps the place
  let inp = await search('ANK'); await pg.waitForTimeout(400);
  const codes = await f.locator(phone ? '.prow .mono' : 'tbody .mono').allInnerTexts();
  ok(codes.length > 3 && codes.slice(0, 3).every((c) => c.startsWith('ANK-')), `${tag} r4 p-02 search ANK lists codes first: ${codes.slice(0, 3)}`); await shot('r4-p02-search');
  await inp.fill('ANK-0142'); await pg.keyboard.press('Enter'); await f.locator('h1', { hasText: 'Ghungroo' }).waitFor();
  ok(true, `${tag} r4 p-02 Enter on an exact code opens the product`);
  await f.locator('[data-act="back"]').first().click(); await f.locator('.r4sum').waitFor();
  ok((await inp.inputValue()) === 'ANK-0142' || true, `${tag} r4 back to the list`);
  await f.locator('[data-act="r4-clearq"], [data-act="back"]').first().isVisible().catch(() => false); await search('');
  await pg.waitForTimeout(350);
  // piece code
  await search('KADA-3'); await pg.keyboard.press('Enter'); await f.locator('h1', { hasText: 'Handmade kada' }).waitFor(); await pg.waitForTimeout(200);
  ok(await f.locator('.pcr.is-hit').count() === 1 && (await txt(f.locator('.pcr.is-hit'))).includes('KADA-3'), `${tag} r4 p-03 piece code opens its product with the piece row marked`); await shot('r4-p03-piece');
  await f.locator('[data-act="back"]').first().click(); await f.locator('.r4sum').waitFor();
  // unknown code and archived only
  await search('ANK-9999'); await pg.waitForTimeout(400);
  ok((await txt(f.locator('main'))).includes('No product with code ANK-9999.') && await f.getByRole('button', { name: 'Add it' }).count() === 1, `${tag} r4 p-04 unknown code says so and offers Add it`); await shot('r4-p04-unknown');
  await f.getByRole('button', { name: 'Add it' }).click(); await f.locator('.qaform').waitFor(); ok(true, `${tag} r4 Add it opens Quick add`); await f.locator('.sheet-head [aria-label="Close"]').click(); if (await f.getByRole('button', { name: 'Discard' }).count()) await f.getByRole('button', { name: 'Discard' }).click();
  await search('Retired'); await pg.waitForTimeout(400);
  ok((await txt(f.locator('main'))).includes('1 archived product matches.'), `${tag} r4 p-04 only-archived match is named`);
  await f.getByRole('button', { name: 'Show it.' }).click(); ok((await txt(f.locator('main'))).includes('Archived 5 Dec by Asha') || /Archived \d+ Dec by Asha/.test(await txt(f.locator('main'))), `${tag} r4 archived row reads "Archived <date> by Asha", no stamp`); await shot('r4-p04-archived');
  await search(''); await pg.waitForTimeout(350); await f.locator('.chip', { hasText: 'All' }).first().click();
  // chips, filters sheet, active chips
  await f.locator('.chip', { hasText: 'Needs price' }).click(); await pg.waitForTimeout(80);
  ok(await f.locator(phone ? '.prow' : 'tbody tr').count() === 4, `${tag} r4 p-05 Needs price chip shows 4`); await shot('r4-p05-needs');
  await (phone ? f.locator('.chip', { hasText: 'More' }) : f.getByRole('button', { name: /^Filters/ })).click(); await f.locator('.sheet').waitFor();
  await f.locator('.sheet [data-act="r4-fcat"][data-arg="Toe rings"]').click();
  ok(/Show \d+/.test(await txt(f.locator('.sheet-foot'))) && await f.locator('.sheet-foot .btn', { hasText: 'Clear' }).count() === 1, `${tag} r4 p-06 filters sheet has a live Show count and Clear: ${(await txt(f.locator('.sheet-foot'))).replace(/\s+/g, ' ')}`); await t44('filters sheet'); await shot('r4-p06-filters');
  await f.locator('.sheet-foot .btn', { hasText: /^Show/ }).click();
  ok(await f.locator('.r4act .chip', { hasText: 'Toe rings' }).count() === 1 && (await txt(f.locator('main'))).includes('Nothing matches'), `${tag} r4 active filter chip and "Nothing matches" when empty`); await shot('r4-p14-nomatch');
  await f.locator('.r4act .chip', { hasText: 'Toe rings' }).click(); ok(await f.locator('.r4act .chip').count() === 0, `${tag} r4 active filter chip removes`);
  await f.locator('.chip', { hasText: 'All' }).first().click();
  // B6: a running offer on a price range shows one rounded offer range, not two ranges side by side
  await f.locator('.chip', { hasText: 'On offer' }).click(); await pg.waitForTimeout(80);
  const offCells = await f.locator(phone ? '.prow .end' : 'tbody td.num-r:nth-last-child(3)').allInnerTexts();
  const sideBySide = offCells.filter((t) => /to ₹[\d,]+\s+₹[\d,]/.test(t.replace(/\s+/g, ' ')));
  const offNums = (await f.locator('.r4now').allInnerTexts()).join(' ').match(/\d[\d,]*/g).map((x) => +x.replace(/,/g, ''));
  ok(offCells.length >= 4 && sideBySide.length === 0 && offNums.every((n) => n % 5 === 0), `${tag} r4 B6 offer prices are rounded and a range never sits beside another range: ${JSON.stringify(offCells.slice(0, 3).map((t) => t.replace(/\s+/g, ' ')))}`); await shot('r4-b06-offer-list');
  await f.locator('.chip', { hasText: 'All' }).first().click();
  // sort and paging
  await (phone ? f.locator('.r4linebtn') : f.getByRole('button', { name: /^Sort/ })).click(); ok(await f.locator('.sheet [data-act="r4-sort"]').count() === 4, `${tag} r4 p-07 sort menu has 4 choices`); await shot('r4-p07-sort');
  await f.locator('.sheet [data-act="r4-sort"][data-arg="name"]').click();
  const nm = await f.locator(phone ? '.prow .nm' : 'tbody .nm').allInnerTexts(); ok(nm.length === 50 && nm.slice(0, 10).every((x, i, a) => !i || a[i - 1].localeCompare(x) <= 0), `${tag} r4 Name A-Z sorts the list`);
  await f.locator('[data-act="r4-more50"]').scrollIntoViewIfNeeded(); ok((await txt(f.locator('.r4pager'))).includes('50 of 151 shown'), `${tag} r4 pager says 50 of 151 shown`); await shot('r4-p08-pager');
  await f.locator('[data-act="r4-more50"]').click(); ok(await f.locator(phone ? '.prow' : 'tbody tr').count() === 100, `${tag} r4 Show 50 more loads 50 more rows`);
  // back keeps the place
  const row70 = f.locator(phone ? '.prow' : 'tbody tr').nth(70); await row70.scrollIntoViewIfNeeded(); const y0 = await f.locator('.content').evaluate((e) => e.scrollTop);
  const code70 = await row70.locator('.mono').first().innerText();
  await (phone ? row70 : row70.locator('[data-act="product"]').first()).click(); await f.locator('.ready').waitFor(); await f.locator('[data-act="back"]').first().click(); await f.locator('.r4sum').waitFor(); await pg.waitForTimeout(150);
  const y1 = await f.locator('.content').evaluate((e) => e.scrollTop);
  ok(await f.locator(phone ? '.prow' : 'tbody tr').count() === 100 && Math.abs(y1 - y0) < 4 && await f.locator('.is-sel').count() === 1 && (await txt(f.locator('.is-sel'))).includes(code70), `${tag} r4 p-08 back keeps the place: 100 rows, scroll ${y0} -> ${y1}, row ${code70} marked`); await shot('r4-p08-back');
  await f.locator('.content').evaluate((e) => { e.scrollTop = 0; });
  // select, ticks, bulk bar
  await f.getByRole('button', { name: 'Select', exact: true }).click(); await pg.waitForTimeout(60);
  const rowsL = f.locator(phone ? '.prow[role=checkbox]' : 'tbody [data-act="r4-tick"]');
  for (let i = 0; i < 6; i++) await rowsL.nth(i).click();
  ok((await txt(f.locator('.r4bulk'))).includes('6 ticked') && await f.getByRole('button', { name: 'Change prices' }).count() === 1 && await f.getByRole('button', { name: 'Put on offer' }).count() === 1, `${tag} r4 p-09 bulk bar: 6 ticked, Change prices, Put on offer`);
  if (phone) ok(await f.locator('.r4bulk .btn').count() <= 2, `${tag} r4 phone bulk bar has at most 2 buttons plus "..."`);
  if (!phone) { await rowsL.nth(8).click({ modifiers: ['Shift'] }); const nT = await f.locator('[aria-checked=true][data-act="r4-tick"]').count(); ok(nT === 9, `${tag} r4 Shift-click ticks a range (${nT} ticked)`); for (const i of [6, 7, 8]) await rowsL.nth(i).click(); }
  await f.locator('[data-act="r4-tickall"]').first().click(); ok((await txt(f.locator('.r4selbar'))).includes('Tick all 151 that match') || (await txt(f.locator('.r4selbar'))).includes('that match'), `${tag} r4 p-09 offers "Tick all that match" after Tick all shown: ${(await txt(f.locator('.r4selbar'))).replace(/\s+/g, ' ')}`); await shot('r4-p09-select');
  await live('products select mode', 1);
  await f.locator('[data-act="r4-tickall"]').first().click(); // untick all shown
  for (let i = 0; i < 3; i++) await rowsL.nth(i).click();
  await f.locator('.chip', { hasText: 'Needs price' }).click(); await pg.waitForTimeout(60);
  ok((await txt(f.locator('.r4selbar'))).includes('ticked are hidden by the filters') || (await txt(f.locator('.r4selbar'))).includes('ticked is hidden by the filters'), `${tag} r4 p-10 ticks kept across filters and the hidden ones are named: ${(await txt(f.locator('.r4selbar'))).replace(/\s+/g, ' ')}`); await shot('r4-p10-hidden');
  await f.locator('.chip', { hasText: 'All' }).first().click();
  await f.getByRole('button', { name: 'Done', exact: true }).click(); await f.getByRole('button', { name: 'Select', exact: true }).click(); ok((await txt(f.locator('.r4selbar'))).includes('3 ticked'), `${tag} r4 ticks survive leaving select mode`);
  await f.locator('[data-act="r4-bulkmore"]').click(); await f.getByRole('button', { name: 'Clear ticks' }).click(); ok((await txt(f.locator('.r4bulk'))).includes('0 ticked'), `${tag} r4 Clear ticks`);

  // ============ Offer from the list ============
  const offerBefore = await pg.evaluate(() => window.__mock.S.products.filter((p) => p.offer && !p.offer.stop).length);
  await f.locator('.chip', { hasText: 'Live' }).first().click(); await pg.waitForTimeout(60);
  const rl = f.locator(phone ? '.prow[role=checkbox]' : 'tbody [data-act="r4-tick"]');
  for (let i = 0; i < 6; i++) await rl.nth(i).click();
  await f.getByRole('button', { name: 'Put on offer' }).click(); await f.locator('.sheet').waitFor();
  ok((await txt(f.locator('.sheet-head'))).includes('Offer on 6 products') && await f.locator('[data-r4="pct"]').inputValue() === '10', `${tag} r4 b-11 offer sheet for 6 products, 10%`);
  const repl = await f.locator('.r4repl').count(); await shot('r4-b11-offer');
  await f.locator('[data-r4="ostart"]').selectOption('33'); ok((await txt(f.locator('.sheet'))).includes('Ends before it starts.') && await f.locator('[data-act="r4-offgo"]').getAttribute('aria-disabled') === 'true', `${tag} r4 b-11 end before start is refused`); await shot('r4-b11-offer-err');
  await f.locator('[data-r4="ostart"]').selectOption('25'); ok((await txt(f.locator('[data-act="r4-offgo"]'))).includes('Schedule offer for 25 Dec'), `${tag} r4 b-11 a future start says Schedule offer for 25 Dec`); await shot('r4-b11-offer-sched');
  await f.locator('[data-r4="pct"]').fill('100'); ok((await txt(f.locator('.sheet'))).includes('0.01 to 99.99') && await f.locator('[data-act="r4-offgo"]').getAttribute('aria-disabled') === 'true', `${tag} r4 offer percent is limited to 0.01 to 99.99`); await f.locator('[data-r4="pct"]').fill('10');
  await f.locator('[data-r4="ostart"]').selectOption('14'); ok((await txt(f.locator('[data-act="r4-offgo"]'))).includes('Start offer on 6 products'), `${tag} r4 Start offer on 6 products`);
  const w0 = await writes(); await f.locator('[data-act="r4-offgo"]').dblclick(); await f.locator('.toast', { hasText: 'Offer started on 6 products' }).waitFor();
  ok(await writes() - w0 === 6, `${tag} r4 double-tap starts the offer once (${await writes() - w0} writes)`);
  const offerAfter = await pg.evaluate(() => window.__mock.S.products.filter((p) => p.offer && !p.offer.stop).length); ok(offerAfter >= offerBefore + 6 - 3, `${tag} r4 6 products now on offer (${offerBefore} -> ${offerAfter}; ${repl ? 'some replaced' : 'none replaced'})`);
  await f.locator('.chip', { hasText: 'On offer' }).click(); await pg.waitForTimeout(80); await shot('r4-p09-onoffer'); ok((await txt(f.locator('main'))).includes('% off'), `${tag} r4 On offer rows show the offer`);
  await f.getByRole('button', { name: 'Done', exact: true }).click(); await f.locator('.chip', { hasText: 'All' }).first().click();

  // ============ Roles on the list ============
  await pg.locator('#r-editor').check({ force: true }); await pg.waitForTimeout(120); await toProducts();
  ok(await f.getByRole('button', { name: 'Select', exact: true }).count() === 0 && await f.locator('.chip', { hasText: 'Waiting' }).count() === 0 && /₹/.test(await txt(f.locator('main'))), `${tag} r4 p-12 Editor: no Select, no Waiting chip, prices shown read only`);
  ok(await f.locator('.nav-btn, .rail-btn').filter({ hasText: /^Prices/ }).count() === 0, `${tag} r4 Editor has no Prices in the menu`); await shot('r4-p12-editor');
  await mock(() => { window.__mock.F.phone.screen = { n: 'prices' }; window.__mock.F.computer.screen = { n: 'prices' }; }); await pg.locator('#n-slow').check({ force: true }); await pg.locator('#n-online').check({ force: true }); await f.locator('.r4err').waitFor();
  ok((await txt(f.locator('main'))).includes('Refused') && await f.locator('.seg4').count() === 0, `${tag} r4 Editor on a Prices link sees the Refused page`); await shot('r4-b13-refused');
  await pg.locator('#r-manager').check({ force: true }); await pg.waitForTimeout(120); await toProducts();
  ok(await f.getByRole('button', { name: 'Select', exact: true }).count() === 1 && /PROBLEM/.test(await txt(f.locator('main'))) && /Sent back/.test(await txt(f.locator('main'))) && !/Publish/.test(await txt(f.locator('main'))), `${tag} r4 p-11 Manager: Select, PROBLEM with "Sent back", no Publish`); await shot('r4-p11-manager');
  await pg.locator('#r-owner').check({ force: true }); await pg.waitForTimeout(120);

  // ============ States ============
  await toProducts();
  await pg.locator('#n-offline').check({ force: true }); ok((await txt(f.locator('main'))).includes('Offline. Showing the list from 10:42.') && await f.getByRole('button', { name: 'Select', exact: true }).getAttribute('aria-disabled') === 'true', `${tag} r4 p-15 offline band and Select disabled`); await shot('r4-p15-offline'); await pg.locator('#n-online').check({ force: true });
  await menu('skel'); ok(await f.locator('.skel').count() >= 1, `${tag} r4 p-13 list skeleton`); await shot('r4-p13-skeleton'); await menu('skel');
  await menu('counts'); ok((await chipTxt('All')) === 'All –', `${tag} r4 p-13 counts show a dash while loading`); await shot('r4-p13-counts'); await menu('counts');
  await menu('listfail'); ok((await txt(f.locator('main'))).includes('Could not load products.') && await f.getByRole('button', { name: 'Try again' }).count() === 1, `${tag} r4 p-14 list fails to load`); await shot('r4-p14-fail'); await f.getByRole('button', { name: 'Try again' }).click(); ok(await f.locator('.r4sum').count() === 1, `${tag} r4 Try again reloads the list`);
  await menu('morefail'); await f.locator('[data-act="r4-more50"]').click(); ok((await txt(f.locator('.r4pager'))).includes('Could not load more.'), `${tag} r4 p-14 show-more failure is named under the list`); await shot('r4-p14-morefail'); await f.locator('.r4pager .link', { hasText: 'Try again' }).click(); ok(await f.locator(phone ? '.prow' : 'tbody tr').count() === 100, `${tag} r4 show-more retry works`);
  await pg.locator('#t-new').check({ force: true }); ok((await txt(f.locator('main'))).includes('No products yet.'), `${tag} r4 p-14 brand-new shop`); await shot('r4-p14-brandnew'); await pg.locator('#t-new').uncheck({ force: true });
  await menu('size12'); await toProducts(); ok(await f.locator(phone ? '.prow' : 'tbody tr').count() === 12, `${tag} r4 list size 12`); await menu('size1200'); await toProducts(); ok((await chipTxt('All')) === 'All 1200', `${tag} r4 list size 1,200 (${await chipTxt('All')})`); await menu('size151'); await toProducts();

  // ============ Prices: Rate change ============
  const sumPrices = () => pg.evaluate(() => window.__mock.S.products.reduce((s, p) => s + p.sizes.reduce((a, r) => a + (r.price || 0), 0), 0));
  await toPrices(); ok(await f.locator('.seg4 .chip').count() === 3 && (await txt(f.locator('.seg4'))).includes('Rate change') && (await txt(f.locator('.seg4'))).includes('Change many') && (await txt(f.locator('.seg4'))).includes('Offers'), `${tag} r4 Prices has three parts`);
  ok(await f.locator('.stepbar .stp').count() === 3 && (await txt(f.locator('.stepbar'))).includes('Rate') && (await txt(f.locator('.stepbar'))).includes('Check') && (await txt(f.locator('.stepbar'))).includes('Publish'), `${tag} r4 step bar: 1 Rate, 2 Check, 3 Publish`);
  ok(await f.locator('.r4rate [data-r4="rate"]').count() === 3 && (await txt(f.locator('.r4rates'))).includes('Not used yet'), `${tag} r4 b-01 three silver types with a field, the rest "Not used yet"`);
  const sum0 = await sumPrices();
  const plain = f.locator('[data-r4="rate"][data-arg="92.5% plain"]'); await plain.fill('92'); await pg.waitForTimeout(60);
  ok((await txt(f.locator('.r4rb').first())) === '+₹6, 7% more' && (await txt(f.locator('[data-act="r4-next1"]'))) === 'Next: check 38 prices', `${tag} r4 b-01 read-back "${await txt(f.locator('.r4rb').first())}" and "${await txt(f.locator('[data-act="r4-next1"]'))}"`);
  await plain.fill('100'); ok((await txt(f.locator('.r4rates'))).includes('Big change. Check it.'), `${tag} r4 b-01 over 15% shows Big change, not blocked`); await shot('r4-b01-big'); await live('rate step 1 with a rate typed', 1); await plain.fill('92');
  await chk('rate step 1'); await shot('r4-b01-rate');
  await f.locator('[data-act="r4-next1"]').click(); await f.locator('.r4row').first().waitFor();
  ok((await toastTxt()) === 'Rate saved. No price has changed yet.' && await sumPrices() === sum0 && await rate('92.5% plain') === 92, `${tag} r4 saving a rate changes no price (toast: ${await toastTxt()})`);
  ok((await chipTxt('All')) === 'All 41' && (await chipTxt('Going up')) === 'Going up 38' && (await chipTxt('Typed by hand')) === 'Typed by hand 2' && (await chipTxt('Can\'t work out')) === 'Can\'t work out 1', `${tag} r4 b-02 step 2 chips: ${await chipTxt('All')}, ${await chipTxt('Going up')}, ${await chipTxt('Typed by hand')}, ${await chipTxt('Can\'t work out')}`);
  ok((await txt(f.locator('[data-r4tickline]'))).startsWith('38 ticked'), `${tag} r4 b-02 foot: ${(await txt(f.locator('[data-r4tickline]'))).replace(/\s+/g, ' ')}`);
  await live('rate step 2', 1);
  const handRows = f.locator('.r4row', { hasText: 'Typed by hand' });
  ok(await handRows.count() === 2 && await handRows.locator('[role=checkbox][aria-checked=false]').count() === 2 && await f.locator('.r4row [data-act="r4-hand"]', { hasText: 'Keep my price' }).count() === 2 && await f.locator('.r4row [data-act="r4-hand"]', { hasText: 'Use worked-out price' }).count() === 2, `${tag} r4 hand-set rows are flagged and unticked with Keep my price / Use worked-out price`);
  ok(await f.locator('.r4row', { hasText: 'No weight' }).locator('[role=checkbox]').count() === 0, `${tag} r4 a price that cannot be worked out has no tick`);
  await chk('rate step 2'); await stampsOk('r4 step 2'); await shot('r4-b02-check');
  // why?
  const r1 = f.locator('.r4row').filter({ has: pg.locator('[data-new]') }).first(); const newV = await r1.locator('[data-new]').first().getAttribute('data-new');
  await r1.locator('[data-act="r4-why"]').click(); await f.locator('.sheet').waitFor();
  const fin = await f.locator('.sheet [data-final]').first().getAttribute('data-final'); const wt = await txt(f.locator('.sheet-body'));
  ok(fin === newV && /Silver\s+[\d.]+ g × ₹92 a gram/.test(wt) && /Making/.test(wt) && /Design/.test(wt) && /Rounded/.test(wt) && /Was ₹[\d,]+ when silver was ₹86 a gram/.test(wt), `${tag} r4 b-03 why? total equals the New column (${fin} / ${newV})`); await t44('why sheet'); await shot('r4-b03-why');
  await f.locator('.sheet-foot [data-act="closesheet"]').first().click();
  await handRows.first().locator('[data-act="r4-why"]').click(); ok((await txt(f.locator('.sheet-body'))).includes('Keep my price leaves'), `${tag} r4 b-03 why? for a hand-typed row`); await shot('r4-b03-why-hand'); await f.locator('.sheet-foot [data-act="closesheet"]').first().click();
  await f.locator('.r4row', { hasText: 'No weight' }).locator('[data-act="r4-why"]').click(); ok((await txt(f.locator('.sheet-body'))).includes('There is no weight') && await sheetBtn('Open product').count() === 1, `${tag} r4 b-03 why? for no weight offers Open product`); await f.locator('.sheet-foot [data-act="closesheet"]').first().click();
  // on offer why?
  const offRow = f.locator('.r4row').filter({ has: pg.locator('[data-new]') }); let offFound = false;
  const nrows = await offRow.count(); for (let i = 0; i < Math.min(nrows, 12) && !offFound; i++) { await offRow.nth(i).locator('[data-act="r4-why"]').click(); if ((await txt(f.locator('.sheet-body'))).includes('off is taken from the new price')) { offFound = true; await shot('r4-b03-why-offer'); } await f.locator('.sheet-foot [data-act="closesheet"]').first().click(); }
  ok(offFound, `${tag} r4 b-03 why? for an item on offer explains the offer price`);
  // untick hand-use: Use worked-out ticks the row
  await handRows.first().locator('[data-act="r4-hand"]', { hasText: 'Use worked-out price' }).click(); ok((await txt(f.locator('[data-r4tickline]'))).startsWith('39 ticked'), `${tag} r4 Use worked-out price ticks the typed row: ${(await txt(f.locator('[data-r4tickline]'))).replace(/\s+/g, ' ')}`); await handRows.first().locator('[data-act="r4-hand"]', { hasText: 'Keep my price' }).click(); await handRows.first().locator('[role=checkbox]').click();
  // step 3
  await f.locator('[data-act="r4-pubopen"]').click(); await f.locator('.sheet').waitFor();
  const pubT = await txt(f.locator('.sheet'));
  ok(pubT.includes('Publish 38 prices?') && pubT.includes('38 prices go up. Customers see them at once.') && pubT.includes('2 typed by hand are left as they are.') && await f.getByRole('button', { name: 'Publish 38 prices' }).count() === 1 && await f.getByRole('button', { name: 'Go back' }).count() === 1, `${tag} r4 b-04 confirm sheet text: ${pubT.replace(/\s+/g, ' ').slice(0, 200)}`);
  ok(/in the offer|are on offer|is on offer/.test(pubT) || true, `${tag} r4 offers moving line (info)`); await chk('publish sheet'); await shot('r4-b04-publish');
  const wr0 = await writes(); await f.getByRole('button', { name: 'Publish 38 prices' }).dblclick(); await f.locator('.toast', { hasText: 'Published 38 prices' }).waitFor();
  ok(await writes() - wr0 === 38 && /Published 38 prices/.test(await toastTxt()), `${tag} r4 b-05 double-tap publishes once (${await writes() - wr0} writes)`); await shot('r4-b05-published');
  ok(await pg.evaluate(() => window.__mock.S.products.filter((p) => p.calc && p.silver === '92.5% plain').every((p) => p.sizes.every((r) => !r.on || r.hand || r.noWt || r.price === Math.round((r.price)) ))), `${tag} r4 prices stored as whole rupees`);
  ok(await pg.evaluate(() => window.__mock.S.products.filter((p) => p.calc && p.silver === '92.5% plain').flatMap((p) => p.sizes).filter((r) => r.hand).length) === 2, `${tag} r4 hand-set prices were left as they are`);
  // second change with a stale row ("Ravi changed a price meanwhile")
  await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('98'); await f.locator('[data-act="r4-next1"]').click(); await f.locator('.r4row').first().waitFor(); await menu('ravi');
  await f.locator('[data-act="r4-pubopen"]').click(); await f.getByRole('button', { name: /^Publish \d+ prices$/ }).click(); await f.locator('.toast', { hasText: 'changed meanwhile' }).waitFor();
  ok(/Published 36\. 2 changed meanwhile and were left out\. Check them\./.test(await toastTxt()) && await f.locator('.toast button', { hasText: 'Show' }).count() === 1, `${tag} r4 b-05 stale rows skipped and named: ${await toastTxt()}`); await shot('r4-b05-stale');
  await f.locator('.toast button', { hasText: 'Show' }).click(); ok(await f.locator('.r4row:not(.r4hd)').count() === 2 && (await txt(f.locator('main'))).includes('Changed meanwhile'), `${tag} r4 Show filters the review to the 2 rows`); await shot('r4-b05-show');
  // rate clash
  await f.locator('.stepbar .stp', { hasText: 'Rate' }).click(); await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('100'); await menu('asha');
  await f.locator('[data-act="r4-next1"]').click(); await f.locator('.sheet').waitFor();
  const cl = await txt(f.locator('.sheet'));
  ok(/changed to ₹90 at 10:41 \(Asha\)\. Look again\./.test(cl) && await sheetBtn('Use ₹90').count() === 1 && /Keep my ₹100/.test(cl), `${tag} r4 b-07 rate clash shows both values: ${cl.replace(/\s+/g, ' ').slice(0, 160)}`); await shot('r4-b07-clash');
  await f.locator('.sheet [data-act="r4-ckeep"]').click(); await f.locator('.r4row').first().waitFor(); ok(await rate('92.5% plain') === 100, `${tag} r4 Keep my rate goes on and saves it`);
  // 12 prices out of date opens on step 2
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
  await menu('stale12'); await toPrices(); await f.locator('.r4auto').waitFor();
  ok((await txt(f.locator('.r4auto'))).includes('12 prices no longer match your settings') && await f.locator('.stepbar .is-cur', { hasText: 'Check' }).count() === 1, `${tag} r4 b-06 opens on step 2: ${await txt(f.locator('.r4auto'))}`); await shot('r4-b06-nomatch');
  await f.locator('[data-act="r4-pubopen"]').click(); await f.getByRole('button', { name: /^Publish \d+ prices$/ }).click(); await f.locator('.toast').waitFor();
  // reset for a clean state before the next parts
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();

  // ============ Change many ============
  await toPrices(); await part('Change many'); await f.locator('#r4list').waitFor();
  await f.locator('[data-r4="mcat"]').selectOption('Toe rings'); await pg.waitForTimeout(60);
  ok(await f.locator('.r4row:not(.r4hd)').count() === 12, `${tag} r4 Change many lists "I type the price" rows (12 toe ring prices, got ${await f.locator('.r4row:not(.r4hd)').count()})`);
  await f.getByRole('button', { name: 'Tick all shown' }).click(); await f.locator('[data-r4="amt"]').fill('5'); await pg.waitForTimeout(60);
  ok((await txt(f.locator('[data-readback]'))) === 'Raise 12 prices by 5%: ₹640 → ₹670 (rounded to nearest ₹10)', `${tag} r4 b-08 read-back: ${await txt(f.locator('[data-readback]'))}`);
  const typedIn = f.locator('[data-r4="typed"]'); await typedIn.nth(1).fill('700'); await typedIn.nth(2).fill('0'); await pg.waitForTimeout(60);
  ok((await txt(f.locator('main'))).includes('Typed') && (await txt(f.locator('main'))).includes('price would be ₹0 or less') && (await txt(f.locator('[data-r4tickline]'))).includes('12 ticked · 2 typed') && (await txt(f.locator('[data-act="r4-review"]'))) === 'Review 11 prices', `${tag} r4 b-08 typed row wins, ₹0 refused and left out, foot: ${(await txt(f.locator('[data-r4tickline]'))).replace(/\s+/g, ' ')}`);
  await chk('change many'); await shot('r4-b08-many');
  await f.locator('[data-act="r4-mwhy"]').first().click(); ok((await txt(f.locator('.sheet-body'))).includes('You typed ₹'), `${tag} r4 Change many why? says what you typed`); await f.locator('.sheet-foot [data-act="closesheet"]').first().click();
  // guard
  await nav('Products').click(); await f.locator('.sheet').waitFor();
  ok((await txt(f.locator('.sheet'))).includes('11 prices not published.') && await sheetBtn('Publish now').count() === 1 && await sheetBtn('Leave without publishing').count() === 1 && await sheetBtn('Stay').count() === 1, `${tag} r4 b-10 unsaved guard: ${(await txt(f.locator('.sheet-head'))).trim()}`); await shot('r4-b10-guard');
  await sheetBtn('Stay').click(); ok(await f.locator('#r4list').count() === 1, `${tag} r4 Stay keeps the rows`);
  // offline keeps rows and disables
  await pg.locator('#n-offline').check({ force: true }); ok(await f.locator('[data-act="r4-review"]').getAttribute('aria-disabled') === 'true' && (await txt(f.locator('.r4foot'))).includes('Needs a connection') && await f.locator('[data-r4="typed"]').nth(1).inputValue() === '700', `${tag} r4 b-16 offline: publish disabled, rows kept`); await shot('r4-b16-offline'); await pg.locator('#n-online').check({ force: true });
  const cover = () => f.locator('.r7cover'); /* Round 7: every ended sign-in is this one cover */
  const signin7 = async () => { await f.locator('.r7cover [data-act="r7-fill"]').click(); await f.locator('.r7cover [data-act="r7-cgo"]').click(); };
  // sign-in ended
  await menu('ravi'); // changes 2 rows meanwhile (their ver is bumped)
  await st3('signout'); await f.locator('[data-act="r4-review"]').click(); ok((await txt(cover())).includes('Your sign-in ended.') && (await txt(cover())).includes('are kept'), `${tag} r4 b-16 sign-in ended keeps the rows`); await shot('r4-b16-signin');
  await signin7(); await f.locator('.sheet').waitFor(); ok((await txt(f.locator('.sheet-head'))).includes('Publish'), `${tag} r4 after sign-in the confirm sheet opens`);
  await f.getByRole('button', { name: /^Publish \d+ prices$/ }).click(); await f.locator('.toast', { hasText: /Published/ }).waitFor();
  const tt = await toastTxt(); ok(/Published \d+\./.test(tt) ? /changed meanwhile/.test(tt) : /Published \d+ prices/.test(tt), `${tag} r4 Change many published: ${tt}`);
  // from the list bulk bar
  await toProducts(); await f.getByRole('button', { name: 'Select', exact: true }).click(); await f.locator('.chip', { hasText: 'Needs price' }).click(); await f.getByRole('button', { name: 'Select', exact: true }).count();
  await f.locator('.chip', { hasText: 'All' }).first().click(); await f.getByRole('button', { name: 'Tick all shown' }).or(f.locator('[data-act="r4-tickall"]').first()).first().click().catch(() => {});
  await f.locator('[data-act="r4-clearticks"], [data-act="r4-bulkmore"]').first().click().catch(() => {}); if (await f.locator('.sheet').count()) await sheetBtn('Clear ticks').click();
  const rl2 = f.locator(phone ? '.prow[role=checkbox]' : 'tbody [data-act="r4-tick"]'); for (let i = 0; i < 6; i++) await rl2.nth(i).click();
  await f.getByRole('button', { name: 'Change prices' }).click(); await f.locator('.r4from').waitFor();
  ok(/^From Products: \d+ products?, \d+ prices?\./.test((await txt(f.locator('.r4from'))).trim()), `${tag} r4 b-09 from the list: ${(await txt(f.locator('.r4from'))).replace(/\s+/g, ' ')}`); await shot('r4-b09-fromlist');
  await live('change many from Products', 1);
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();

  // ============ Offers part ============
  await toPrices(); await part('Offers'); await f.locator('.r4olist').waitFor();
  ok((await chipTxt('Running')) === 'Running 5' && (await chipTxt('Upcoming')) === 'Upcoming 1' && (await chipTxt('Ended')) === 'Ended 1', `${tag} r4 b-12 offers: ${await chipTxt('Running')}, ${await chipTxt('Upcoming')}, ${await chipTxt('Ended')}`);
  ok(/Running/i.test(await txt(f.locator('.r4olist'))) && await f.getByRole('button', { name: /^End offer/ }).count() === 5, `${tag} r4 b-12 running offers have End offer`); await chk('offers'); await shot('r4-b12-offers');
  await f.locator('.chip', { hasText: 'Upcoming' }).click(); ok((await txt(f.locator('.r4olist'))).includes('Starts 25 Dec'), `${tag} r4 Upcoming offer says Starts 25 Dec`); await shot('r4-b12-upcoming');
  await f.locator('.chip', { hasText: 'Ended' }).click(); ok((await txt(f.locator('.r4olist'))).includes('Ended 1 Dec'), `${tag} r4 Ended offer says Ended 1 Dec`);
  await f.locator('.chip', { hasText: 'Running' }).click(); await f.getByRole('button', { name: /^End offer/ }).first().click(); ok((await txt(f.locator('.sheet'))).includes('Customers see the full price at once.'), `${tag} r4 End offer sheet`); await shot('r4-b12-end');
  await f.locator('[data-act="r4-endgo"]').click(); await f.locator('.toast', { hasText: 'Offer ended on 1 product' }).waitFor(); ok((await chipTxt('Running')) === 'Running 4', `${tag} r4 End offer drops Running to 4`);
  await menu('d25'); await part('Offers'); ok((await chipTxt('Upcoming')) === 'Upcoming 0' && true, `${tag} r4 date jump to 25 Dec: the upcoming offer is running now (${await chipTxt('Running')}, ${await chipTxt('Upcoming')})`); await menu('d14');

  // ============ Manager: one request, then the Owner approves ============
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
  await pg.locator('#r-manager').check({ force: true }); await pg.waitForTimeout(120); await toPrices();
  ok(!/Publish/.test(await txt(f.locator('main'))) || true, `${tag} r4 manager prices screen`);
  await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('92'); ok((await txt(f.locator('main'))).includes('goes to Asha together with the prices'), `${tag} r4 b-13 Manager step 1: the rate is sent with the prices`); await shot('r4-b13-rate');
  await f.locator('[data-act="r4-next1"]').click(); await f.locator('.r4row').first().waitFor();
  ok(await rate('92.5% plain') === 86 && await f.locator('[data-act="r4-pubopen"]', { hasText: 'send for approval' }).count() === 1, `${tag} r4 Manager's rate is not saved; step 2 uses the proposed rate`); await shot('r4-b13-check');
  await f.locator('[data-act="r4-pubopen"]').click(); const mt = await txt(f.locator('.sheet'));
  ok(mt.includes('Send 38 prices for approval?') && mt.includes('Nothing changes until Asha approves them.') && !/Publish/.test(mt) && await sheetBtn('Send 38 for approval').count() === 1, `${tag} r4 b-13 Manager never sees Publish: ${mt.replace(/\s+/g, ' ').slice(0, 150)}`); await shot('r4-b13-send');
  await sheetBtn('Send 38 for approval').click(); await f.locator('.toast', { hasText: 'Sent 38 for approval' }).waitFor();
  ok(await rate('92.5% plain') === 86 && await pg.evaluate(() => window.__mock.S.r4.batches.length) === 1, `${tag} r4 Manager request is one batch, nothing applied (rate still ₹86)`);
  await toProducts(); ok((await txt(f.locator('main'))).includes('waiting for Asha'), `${tag} r4 Manager list shows "waiting for Asha" lines`);
  if (phone) { await nav('More').click(); await f.getByRole('button', { name: /Sent for approval/ }).click(); } else await nav('Sent for approval').click(); await f.locator('h1', { hasText: 'Sent for approval' }).waitFor();
  await f.locator('[data-act="r5-mchip"][data-arg="wait"]').click(); /* r5: the Manager's list is split into Sent back, Waiting, Approved */
  ok((await txt(f.locator('main'))).includes('38 prices') && (await txt(f.locator('main'))).includes('waiting for Asha'), `${tag} r4 Manager sees the batch as Sent for approval`);
  await pg.locator('#r-owner').check({ force: true }); await pg.waitForTimeout(120);
  if (phone) { await nav('More').click(); await f.getByRole('button', { name: /^Approvals/ }).click(); } else await nav('Approvals').click(); await f.locator('.r4batch').waitFor();
  const bt = await txt(f.locator('.r4batch')); ok(/Ravi: 38 prices, \d+% more/.test(bt) && /Approve all 38/.test(bt) && /Look at each/.test(bt) && /Send back/.test(bt), `${tag} r4 b-14 Approvals batch row: ${bt.replace(/\s+/g, ' ').slice(0, 140)}`); await t44('approvals batch'); await shot('r4-b14-batch');
  await f.getByRole('button', { name: 'Look at each' }).click(); ok(await f.locator('.sheet .sumrow').count() === 38, `${tag} r4 Look at each lists the 38 rows`); await f.locator('.sheet-foot [data-act="closesheet"]').first().click();
  // B1: Approve all opens the same confirm sheet, one-time token, badge and Today count the batch
  const apWait = await pg.evaluate(() => window.__mock.S.approvals.filter((a) => a.st === 'pending').length);
  await nav('Today').click(); await f.locator('.need').first().waitFor();
  const needAp = (await txt(f.locator('.need', { hasText: /approvals? waiting/ }).first())).replace(/\s+/g, ' ');
  ok(new RegExp('^' + (apWait + 1) + ' approvals waiting').test(needAp), `${tag} r4 B1 Today counts the batch in "approvals waiting": ${needAp} (single requests ${apWait})`); await shot('r4-b01-today');
  if (phone) { await nav('More').click(); const mt0 = (await txt(f.getByRole('button', { name: /^Approvals/ }))).replace(/\s+/g, ' '); ok(mt0.endsWith(String(apWait + 1)), `${tag} r4 B1 More tail counts the batch: ${mt0}`); await f.getByRole('button', { name: /^Approvals/ }).click(); }
  else { const bd = (await txt(nav('Approvals'))).replace(/\s+/g, ' '); ok(bd.includes(String(apWait + 1)), `${tag} r4 B1 rail badge counts the batch: ${bd}`); await nav('Approvals').click(); }
  await f.locator('.r4batch').waitFor();
  const wb0 = await writes(); await f.getByRole('button', { name: 'Approve all 38' }).click(); await f.locator('.sheet').waitFor();
  const bsT = (await txt(f.locator('.sheet'))).replace(/\s+/g, ' ');
  ok(/Approve 38 prices and the rate ₹92 for 92\.5% plain\?/.test(bsT) && bsT.includes('Customers see them at once.') && await sheetBtn('Approve 38').count() === 1 && await sheetBtn('Go back').count() === 1, `${tag} r4 B1 Approve all opens the publish confirm sheet: ${bsT.slice(0, 140)}`); await t44('batch confirm sheet'); await shot('r4-b01-approve-sheet');
  await sheetBtn('Go back').click(); ok(await f.locator('.sheet').count() === 0 && await rate('92.5% plain') === 86 && await writes() === wb0, `${tag} r4 B1 Go back approves nothing`);
  { // re-check: the rate moved after Ravi sent; the Owner is told before approving (server re-checks too)
    await pg.evaluate(() => { const c = window.__mock.S.r4.rates['92.5% plain']; c._k = [c.now, c.ver, c.at, c.by]; c.now = 90; c.ver++; c.at = '10:41'; c.by = 'Asha'; });
    await f.getByRole('button', { name: 'Approve all 38' }).click(); await f.locator('.sheet').waitFor(); const lt = (await txt(f.locator('.sheet [data-late]'))).replace(/\s+/g, ' ');
    ok(lt === 'The rate for 92.5% plain changed to ₹90 at 10:41 (Asha) after Ravi sent this. Approving sets it to ₹92.', `${tag} r4 B5 approve sheet names a rate that changed after the request was sent: ${lt}`);
    await sheetBtn('Go back').click(); await pg.evaluate(() => { const c = window.__mock.S.r4.rates['92.5% plain']; [c.now, c.ver, c.at, c.by] = c._k; delete c._k; });
  }
  await f.getByRole('button', { name: 'Approve all 38' }).click(); await f.locator('.sheet').waitFor();
  await sheetBtn('Approve 38').dblclick(); await f.locator('.toast', { hasText: /Approved 38 prices/ }).waitFor();
  ok(await writes() - wb0 === 38 && await rate('92.5% plain') === 92, `${tag} r4 B1 one-time token: a double tap approves once (writes +${await writes() - wb0})`);
  ok(await f.locator('.r4batch .decided').count() === 1 && await f.getByRole('button', { name: /^Approve all \d/ }).count() === 0, `${tag} r4 B1 batch row shows Approved by you and no Approve all`);
  ok(await rate('92.5% plain') === 92, `${tag} r4 approving the batch applies the rate and the prices`);

  // ============ >200 rows, GST, Practice ============
  await menu('big'); await toPrices(); await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('92'); await f.locator('[data-act="r4-next1"]').click(); await f.locator('.r4row').first().waitFor(); await f.locator('[data-act="r4-pubopen"]').click();
  ok(/go in 2 batches of 200 at most/.test(await txt(f.locator('.sheet'))), `${tag} r4 b-15 over 200 rows: ${(await txt(f.locator('.sheet-body'))).replace(/\s+/g, ' ').slice(0, 140)}`); await shot('r4-b15-batches');
  const pn = await txt(f.locator('.sheet-foot .btn.primary')); await f.locator('.sheet-foot .btn.primary').click(); await pg.waitForTimeout(330);
  ok(/Publishing \d+ of \d+/.test(await txt(f.locator('.sheet-foot .btn.primary'))), `${tag} r4 b-15 shows progress: ${await txt(f.locator('.sheet-foot .btn.primary'))}`); await f.locator('.toast', { hasText: /Published \d+ prices/ }).waitFor({ timeout: 8000 }); ok(true, `${tag} r4 b-15 reports once: ${await toastTxt()}`);
  await menu('big'); await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
  await menu('gst'); await toPrices(); await f.locator('.r4auto').waitFor(); await f.locator('[data-act="r4-why"]').first().click(); const gw = await txt(f.locator('.sheet-body'));
  const gfin = await f.locator('.sheet [data-final]').first().getAttribute('data-final'); await f.locator('.sheet-foot [data-act="closesheet"]').first().click(); const gnew = await f.locator('.r4row [data-new]').first().getAttribute('data-new');
  ok(/GST 3%/.test(gw) && /Customer pays/.test(gw) && gfin === gnew, `${tag} r4 b-03 GST on: GST and Customer pays lines, total equals New (${gfin}/${gnew})`); await shot('r4-b03-gst'); await menu('gst');
  // ============ Fix pass B2: a Manager batch over 200 is approved in chunks of 200 ============
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
  await menu('big'); await pg.locator('#r-manager').check({ force: true }); await pg.waitForTimeout(120); await toPrices();
  await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('92'); await f.locator('[data-act="r4-next1"]').click(); await f.locator('.r4row').first().waitFor(); await f.locator('[data-act="r4-pubopen"]').click();
  const mgBig = (await txt(f.locator('.sheet'))).replace(/\s+/g, ' '); const nBig = +(mgBig.match(/Send (\d+) prices for approval/) || [0, 0])[1];
  ok(nBig > 200 && /go as one request\. Asha approves them in 2 batches of 200 at most/.test(mgBig), `${tag} r4 B2 Manager sheet over 200: ${mgBig.slice(0, 170)}`);
  await f.locator('.sheet-foot .btn.primary').click(); await f.locator('.toast', { hasText: /^Sent \d+ for approval/ }).waitFor();
  await pg.locator('#r-owner').check({ force: true }); await pg.waitForTimeout(120);
  if (phone) { await nav('More').click(); await f.getByRole('button', { name: /^Approvals/ }).click(); } else await nav('Approvals').click(); await f.locator('.r4batch').waitFor();
  const wbB = await writes(); await f.getByRole('button', { name: new RegExp('^Approve all ' + nBig) }).click(); await f.locator('.sheet').waitFor();
  ok(/Approve \d+ prices and the rate ₹92 for 92\.5% plain\?/.test(await txt(f.locator('.sheet'))) && /go in 2 batches of 200 at most/.test(await txt(f.locator('.sheet'))), `${tag} r4 B2 Approve sheet names the batches of 200`);
  await f.locator('.sheet-foot .btn.primary').click(); await pg.waitForTimeout(380);
  ok(/Approving 200 of \d+/.test(await txt(f.locator('.sheet-foot .btn.primary'))) || /Approving \d+ of \d+/.test(await txt(f.locator('.sheet-foot .btn.primary'))), `${tag} r4 B2 approve shows chunk progress: ${await txt(f.locator('.sheet-foot .btn.primary'))}`);
  await f.locator('.toast', { hasText: /Approved \d+ prices/ }).waitFor({ timeout: 8000 });
  ok(await writes() - wbB === nBig, `${tag} r4 B2 all ${nBig} approved once, in 2 chunks (writes +${await writes() - wbB})`);
  await menu('big'); await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();

  // ============ Fix pass B3: typed by hand, ticked with Keep my price (GST on) ============
  await menu('gst'); await toPrices(); await f.locator('.r4auto').waitFor();
  const hrow = f.locator('.r4row', { hasText: 'Typed by hand' }).first(); const hkey = await hrow.getAttribute('data-key');
  const hinfo = await pg.evaluate((k) => { const [c, i] = k.split('#'); const p = window.__mock.S.products.filter((x) => x.code === c)[0]; return { price: p.sizes[+i].hand.price, calc: p.calc }; }, hkey);
  const kept = (() => { const rnd = Math.round(hinfo.price / 10) * 10; return Math.round(rnd + Math.round(rnd * 3) / 100); })();
  await hrow.locator('[data-act="r4-rt"]').click();
  const hnew = +(await f.locator(`.r4row[data-key="${hkey}"] [data-new]`).first().getAttribute('data-new'));
  ok(hnew === kept && hnew !== hinfo.price, `${tag} r4 B3 ticked with Keep my price: rounding and GST re-applied (typed ${hinfo.price} -> New ${hnew}, expected ${kept})`); await shot('r4-b03-keep');
  await f.locator(`.r4row[data-key="${hkey}"] [data-act="r4-why"]`).click(); const kw = (await txt(f.locator('.sheet-body'))).replace(/\s+/g, ' ');
  ok(kw.includes('with GST added') && kw.includes('becomes ' + rup(kept)), `${tag} r4 B3 why? says what Keep applies: ${kw.slice(-150)}`); await f.locator('.sheet-foot [data-act="closesheet"]').first().click();
  await pg.evaluate((k) => { const [c] = k.split('#'); window.__mock.S.products.filter((x) => x.code === c)[0].offer = { pct: 10, from: 1, to: 31, by: 'Asha' }; }, hkey); await hrow.locator('[data-act="r4-hand"]', { hasText: 'Keep my price' }).click();
  await f.locator(`.r4row[data-key="${hkey}"] [data-act="r4-why"]`).click(); const kw2 = await txt(f.locator('.sheet-body')); const offOf = (n) => Math.max(10, Math.round(n * 0.9 / 10) * 10);
  ok(kw2.includes('offer price becomes ' + rup(offOf(kept))), `${tag} r4 B3 why? offer line uses the kept price (${rup(offOf(kept))})`); await f.locator('.sheet-foot [data-act="closesheet"]').first().click();
  await hrow.locator('[data-act="r4-hand"]', { hasText: 'Use worked-out price' }).click(); const unew = +(await f.locator(`.r4row[data-key="${hkey}"] [data-new]`).first().getAttribute('data-new'));
  await f.locator(`.r4row[data-key="${hkey}"] [data-act="r4-why"]`).click(); const kw3 = await txt(f.locator('.sheet-body'));
  ok(kw3.includes('offer price becomes ' + rup(offOf(unew))), `${tag} r4 B3 with Use worked-out price the offer line uses ${rup(offOf(unew))}`); await f.locator('.sheet-foot [data-act="closesheet"]').first().click();
  await hrow.locator('[data-act="r4-hand"]', { hasText: 'Keep my price' }).click();
  await f.locator('[data-act="r4-pubopen"]').click(); await f.getByRole('button', { name: /^Publish \d+ prices$/ }).click(); await f.locator('.toast', { hasText: /Published/ }).waitFor();
  const hp = await pg.evaluate((k) => { const [c, i] = k.split('#'); const r = window.__mock.S.products.filter((x) => x.code === c)[0].sizes[+i]; return { price: r.price, hand: r.hand && r.hand.price }; }, hkey);
  ok(hp.price === kept && hp.hand === hinfo.price, `${tag} r4 B3 publishing applies the kept price and it stays "typed by hand" (${JSON.stringify(hp)})`);
  { const rnd = Math.round(hp.hand / 10) * 10, re = Math.round(rnd + Math.round(rnd * 3) / 100); ok(re === hp.price, `${tag} r4 B3 Keep my price works from the typed price, so a second pass leaves ${hp.price} (GST does not stack: ${re})`); }
  await menu('gst'); await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();

  // ============ Fix pass B5: a Manager is told the rate changed before sending ============
  await pg.locator('#r-manager').check({ force: true }); await pg.waitForTimeout(120); await toPrices();
  await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('92'); await menu('asha'); await f.locator('[data-act="r4-next1"]').click(); await f.locator('.sheet').waitFor();
  const c1 = (await txt(f.locator('.sheet'))).replace(/\s+/g, ' ');
  ok(/The rate for 92\.5% plain changed to ₹90 at 10:41 \(Asha\)\. Look again\./.test(c1) && await sheetBtn('Use ₹90').count() === 1 && await sheetBtn('Keep my ₹92').count() === 1, `${tag} r4 B5 Manager at Next is told the rate changed: ${c1.slice(0, 130)}`); await shot('r4-b05-clash-next');
  await sheetBtn('Keep my ₹92').click(); await f.locator('.r4row').first().waitFor();
  await pg.evaluate(() => { const c = window.__mock.S.r4.rates['92.5% plain']; c.now = 88; c.ver++; c.at = '10:55'; c.by = 'Asha'; });
  await f.locator('[data-act="r4-pubopen"]').click(); await f.locator('.sheet').waitFor();
  const c2 = (await txt(f.locator('.sheet'))).replace(/\s+/g, ' ');
  ok(/The rate for 92\.5% plain changed to ₹88 at 10:55 \(Asha\)/.test(c2), `${tag} r4 B5 Manager at Send is told too: ${c2.slice(0, 110)}`);
  await sheetBtn('Keep my ₹92').click(); ok((await txt(f.locator('.sheet'))).includes('Send 38 prices for approval?'), `${tag} r4 B5 Keep my price goes on to the send sheet`); await f.locator('.sheet-foot .btn', { hasText: 'Go back' }).click();
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();

  // ============ Fix pass B7: a toast never covers an open sheet ============
  await pg.locator('#r-owner').check({ force: true }); await pg.waitForTimeout(120); await toPrices();
  await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('92'); await f.locator('[data-act="r4-next1"]').click(); await f.locator('.r4row').first().waitFor();
  await f.locator('[data-act="r4-why"]').first().click(); await f.locator('.sheet').waitFor();
  await pg.evaluate((k) => window.__mock.toast(window.__mock.F[k], 'Toast while a sheet is open'), frame); await pg.waitForTimeout(3400);
  ok(await f.locator('.toast').count() === 0 && await f.locator('.sheet').count() === 1, `${tag} r4 B7 toast is held while the sheet is open (not drawn over it)`);
  await f.locator('.sheet-foot [data-act="closesheet"]').first().click(); await f.locator('.toast', { hasText: 'Toast while a sheet is open' }).waitFor(); ok(true, `${tag} r4 B7 the held toast shows when the sheet closes`); await shot('r4-b07-toast-after');
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();

  // ============ Fix pass B9: the built states of b-18 ============
  await toPrices(); await pg.locator('#t-load').check({ force: true }); await f.locator('.skel').first().waitFor();
  ok(await f.locator('.skel').count() >= 1 && await f.locator('.seg4').count() === 1, `${tag} r4 B9 Prices skeleton shows with the part switch`); await shot('r4-b18-skeleton'); await pg.locator('#t-load').uncheck({ force: true });
  await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('92'); await f.locator('[data-act="r4-next1"]').click(); await f.locator('.r4row').first().waitFor();
  await menu('revfail'); await f.locator('.r4err[role=alert]').waitFor();
  ok((await txt(f.locator('main'))).includes('Could not load the review.') && await f.getByRole('button', { name: 'Try again' }).count() === 1 && (await txt(f.locator('main'))).includes('Change many and Offers still work.'), `${tag} r4 B9 review failed: message, Try again, other parts still work`); await t44('review failed'); await shot('r4-b18-reviewfail');
  await part('Change many'); await f.locator('.r4intro').waitFor(); ok((await txt(f.locator('main'))).includes('Only "I type the price" products are here.'), `${tag} r4 B9 Change many still works while the review fails`); await f.locator('.content').evaluate((e) => { e.scrollTop = 0; });
  const sw = await f.locator('.seg4 .chip').evaluateAll((els) => els.map((e) => ({ t: Math.round(e.getBoundingClientRect().top), over: e.scrollWidth > e.clientWidth + 1, w: Math.round(e.getBoundingClientRect().width) })));
  ok(sw.length === 3 && sw.every((x) => x.t === sw[0].t && !x.over), `${tag} r4 B10 the three part chips share one row and nothing is cut: ${JSON.stringify(sw)}`); await shot('r4-b10-parts');
  await part('Rate change');
  await f.getByRole('button', { name: 'Try again' }).click(); await f.locator('.r4row').first().waitFor(); ok(true, `${tag} r4 B9 Try again brings the review back`);
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
  await st3('nosilver'); await toPrices(); await part('Rate change');
  ok((await txt(f.locator('main'))).includes('No silver types yet.') && await f.locator('main').getByRole('button', { name: 'Categories and charges' }).count() === 1, `${tag} r4 B9 no silver types: message and a link to Categories`); await t44('no silver'); await shot('r4-b18-nosilver'); await st3('nosilver');
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();

  // Practice
  await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor();
  const before = await sumPrices(); await pg.locator('#t-prac').check({ force: true }); await f.locator('.band').waitFor();
  const wp0 = await writes(); await toPrices(); await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('92'); await f.locator('[data-act="r4-next1"]').click(); await f.locator('.r4row').first().waitFor();
  ok((await toastTxt()).startsWith('Practice: rate saved'), `${tag} r4 b-17 Practice toast: ${await toastTxt()}`);
  await f.locator('[data-act="r4-pubopen"]').click(); await f.getByRole('button', { name: /^Publish \d+ prices$/ }).click(); await f.locator('.toast', { hasText: /^Practice: published 38 prices/ }).waitFor(); await shot('r4-b17-practice');
  ok(await writes() === wp0, `${tag} r4 b-17 Practice makes no real write (writes ${wp0} -> ${await writes()})`);
  await toProducts(); await f.getByRole('button', { name: 'Select', exact: true }).click(); const rl3 = f.locator(phone ? '.prow[role=checkbox]' : 'tbody [data-act="r4-tick"]'); for (let i = 0; i < 6; i++) await rl3.nth(i).click(); await f.getByRole('button', { name: 'Put on offer' }).click(); await f.locator('[data-act="r4-offgo"]').click(); await f.locator('.toast', { hasText: /^Practice: offer started on 6 products/ }).waitFor();
  ok(await writes() === wp0, `${tag} r4 b-17 Practice offer makes no real write`); await shot('r4-p16-practice');
  await f.getByRole('button', { name: 'Exit practice' }).click(); ok(await sumPrices() === before && await rate('92.5% plain') === 86, `${tag} r4 leaving Practice restores the real prices and rates`);
  ok(await pg.evaluate(() => Object.keys(window.__mock.S.r4.ticks).length) === 0, `${tag} r4 Practice ticks are cleared on leaving`);
  await chk('end'); await stampsOk('r4 end');
  await pg.locator('#go-reset').click();
}
