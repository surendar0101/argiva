// Round 6 (part A: product preview) and the Round 5 open item (a price for one piece). Called from walk.mjs after the Round 5 walk, in all four passes.
// Part B: add its checks as more blocks before the Practice block, using the same helpers.
export async function r6walk({ pg, f, frame, tag, ok, shot }) {
  const phone = frame === 'phone';
  const txt = async (l) => (await l.innerText()).replace(/\s+/g, ' ');
  const ev = (fn, a) => pg.evaluate(fn, a);
  const role = async (r) => { await pg.locator('#r-' + r).check({ force: true }); };
  const net = async (n) => { await pg.locator('#n-' + n).check({ force: true }); };
  const st = async (s) => { await pg.locator('.r6menu summary').click(); await pg.locator(`[data-r6state="${s}"]`).click(); await pg.locator('.r6menu summary').click(); await pg.waitForTimeout(60); };
  const sheet = () => f.locator('.sheet');
  const sbtn = (n) => sheet().getByRole('button', { name: n, exact: true });
  const nav = async (name) => {
    if (name === 'Today' || name === 'Products' || name === 'Prices') { await f.locator(phone ? '.nav-btn' : '.rail-btn').filter({ hasText: name }).first().click(); return; }
    if (phone) { await f.locator('.nav-btn', { hasText: 'More' }).click(); await f.locator('.sheet .menu-item', { hasText: name }).first().click(); }
    else await f.locator('.rail-btn', { hasText: name }).first().click();
  };
  const open = async (code) => { /* through search: the list shows one page at a time */
    await nav('Today');
    if (phone) { await f.getByRole('button', { name: 'Search' }).click(); await f.locator('#sq-p').fill(code); }
    else await f.locator('#sq-c').fill(code);
    await f.locator(`[data-act="found"][data-arg="${code}"]`).first().click(); await f.locator('.ready').waitFor();
  };
  const open0 = async (code) => { /* Option 2: the product page has steps, not the Ready bar */
    await nav('Today'); if (phone) { await f.getByRole('button', { name: 'Search' }).click(); await f.locator('#sq-p').fill(code); } else await f.locator('#sq-c').fill(code);
    await f.locator(`[data-act="found"][data-arg="${code}"]`).first().click(); await f.locator('.stepbar').waitFor();
  };
  const prevBtn = () => f.locator('.ready [data-act="preview"]');
  const preview = async () => { await prevBtn().click(); await f.locator('.pband').waitFor(); };
  const closeP = async () => { await f.locator('.pband').getByRole('button', { name: 'Close preview' }).click(); await f.locator('.ready').waitFor(); };
  const band = () => txt(f.locator('.pband > span'));
  const status = () => txt(f.locator('.r6status'));
  const shop = () => txt(f.locator('.r6shop'));
  const tool = (n) => f.locator('.r6tools').getByRole('button', { name: n, exact: true });
  const reset = async () => { await net('online'); await role('owner'); await pg.locator('#go-reset').click(); await f.locator('.need').first().waitFor(); await f.locator('.r5needs:not(.skel)').waitFor(); };
  const stateOf = () => ev(() => { const S = window.__mock.S; return JSON.stringify([S.products.map((p) => Object.assign({}, p, { tbl: null, fs: null, _t: null, pend: p.pend == null ? null : p.pend })) /* the product page's own drafts, not saved data */, S.approvals, S.counts, S.recent, S.r4.writes, S.r4.batches, S.r5.look, S.r5.hist, localStorage.getItem('argiva-cart'), localStorage.getItem('argiva:recent-searches')]); });
  const chrome = async (label) => {
    const r = await f.evaluate((fr) => ({
      admin: fr.querySelectorAll('.topbar, .bottombar, .rail, .toasts').length, band: fr.querySelectorAll('.pband').length,
      small: [...fr.querySelectorAll('button, a[href]')].filter((e) => e.offsetParent !== null && (e.offsetWidth < 44 || e.offsetHeight < 44)).map((e) => e.textContent.slice(0, 20) + '.' + e.className),
      wide: [...fr.querySelectorAll('.content, .r6shop')].filter((e) => e.scrollWidth > e.clientWidth + 1).length,
      lines: fr.querySelectorAll('[role=status]').length, text: fr.innerText,
      pub: [...fr.querySelectorAll('button')].filter((b) => /publish|approve|use this look|^use\b/i.test(b.textContent)).length,
    }));
    ok(r.admin === 0 && r.band === 1 && !r.small.length && !r.wide && r.lines === 1 && !r.pub && !/draft mode|render|viewport|staging/i.test(r.text),
      `${tag} r6 ${label}: band there, no admin bars or toasts, 44px, no sideways scroll, one status line, no Publish/Approve/Use, no banned words ${JSON.stringify({ ...r, text: undefined })}`);
  };

  // ============ Round 5 open item: a price for one piece reaches Asha ============
  await reset();
  const kada = await ev(() => window.__mock.S.products.find((p) => p.mode === 'each' && p.pieces && p.pieces.length > 2).code);
  await open(kada);
  const pieces = () => ev(() => window.__mock.S.products.find((p) => p.mode === 'each' && p.pieces && p.pieces.length > 2).pieces.map((c) => [c.code, c.price, c.pend == null ? null : c.pend]));
  const before = await pieces(), n0 = await ev(() => window.__mock.S.approvals.length);
  await role('manager'); await open(kada);
  await f.locator('[data-fid="pg-pc1"]').fill('5750'); await f.locator('[data-act="saveprice"]').click();
  await f.locator('.toast', { hasText: 'Sent for approval' }).waitFor();
  const req = await ev(() => window.__mock.S.approvals[window.__mock.S.approvals.length - 1]);
  ok(await ev(() => window.__mock.S.approvals.length) === n0 + 1 && req.piece === before[1][0] && req.old === before[1][1] && req.price === 5750 && req.st === 'pending', `${tag} r6 piece: the request carries the piece and its old price ${JSON.stringify(req)}`);
  ok((await txt(f.locator('[data-pend="piece"]'))).includes('5,750 waiting for Asha') && (await pieces())[1][1] === before[1][1], `${tag} r6 piece: Manager sees it waiting, the price is unchanged`);
  await role('owner'); await nav('Approvals'); const card = f.locator(`[data-ap="${req.id}"]`);
  ok((await txt(card)).includes('piece ' + req.piece) && (await txt(card)).includes('₹5,750'), `${tag} r6 piece: Approvals names the piece: ${await txt(card)}`);
  await shot('r6-piece-approvals');
  await card.getByRole('button', { name: 'Approve', exact: true }).click();
  ok((await txt(sheet())).includes(`Approve ₹5,750 for piece ${req.piece}?`), `${tag} r6 piece: the confirm names the piece`); await shot('r6-piece-confirm');
  await sbtn('Approve').click(); await f.locator('.toast', { hasText: 'Approved.' }).waitFor();
  const after = await pieces();
  ok(after[1][1] === 5750 && after[1][2] === null && after.every((c, i) => i === 1 || (c[1] === before[i][1] && c[2] === before[i][2])), `${tag} r6 piece: only that piece changed, the others keep their price ${JSON.stringify(after)}`);
  // two pieces waiting: sending one back leaves the other
  await role('manager'); await open(kada);
  await f.locator('[data-fid="pg-pc0"]').fill('5300'); await f.locator('[data-fid="pg-pc2"]').fill('5100'); await f.locator('[data-act="saveprice"]').click(); await f.locator('.toast', { hasText: 'Sent for approval' }).waitFor();
  await role('owner'); await nav('Approvals');
  const two = await ev(() => window.__mock.S.approvals.filter((a) => a.st === 'pending' && a.piece).map((a) => [a.id, a.piece]));
  await f.locator(`[data-ap="${two[0][0]}"]`).getByRole('button', { name: 'Send back', exact: true }).click(); await sbtn('Send back').click(); await f.locator('.toast', { hasText: 'Sent back.' }).waitFor();
  const sb = await pieces();
  ok(two.length === 2 && sb[0][2] === null && sb[0][1] === before[0][1] && sb[2][2] === 5100 && sb[2][1] === before[2][1], `${tag} r6 piece: send back drops that piece only ${JSON.stringify(sb)}`);
  // a price set meanwhile on that piece blocks the old request
  await ev(() => { window.__mock.S.products.find((p) => p.mode === 'each' && p.pieces && p.pieces.length > 2).pieces[2].price = 4990; }); await nav('Today'); await nav('Approvals');
  ok((await txt(f.locator(`[data-ap="${two[1][0]}"]`))).includes('The price changed') && await f.locator(`[data-ap="${two[1][0]}"]`).getByRole('button', { name: 'Approve', exact: true }).count() === 0, `${tag} r6 piece: a piece changed meanwhile cannot be approved`);

  // review fixes: a newer price for the same piece replaces the waiting one; "why?" reads that piece
  await reset(); await role('manager'); await open(kada);
  for (const v of ['5750', '5800']) { await f.locator('[data-fid="pg-pc1"]').fill(v); await f.locator('[data-act="saveprice"]').click(); await f.locator('.toast', { hasText: 'Sent for approval' }).waitFor(); }
  const live2 = await ev(() => window.__mock.S.approvals.filter((a) => a.st === 'pending' && a.piece));
  ok(live2.length === 1 && live2[0].price === 5800 && (await pieces())[1][2] === 5800, `${tag} r6 fix: a second price for the same piece replaces the first ${JSON.stringify(live2.map((a) => a.price))}`);
  await role('owner'); await nav('Approvals'); await f.locator(`[data-ap="${live2[0].id}"] [data-act="r5-why"]`).click();
  ok((await txt(sheet())).includes('Price now: ₹' + before[1][1].toLocaleString('en-IN')), `${tag} r6 fix: why? shows the price of that piece ${await txt(sheet())}`); await pg.keyboard.press('Escape');
  // what became of a waiting price or offer is never guessed from another price that matches
  await role('manager'); await open(kada); await f.locator('[data-fid="pg-pc1"]').fill(String(before[0][1])); await f.locator('[data-act="saveprice"]').click(); await f.locator('.toast', { hasText: 'Sent for approval' }).waitFor();
  await role('owner'); await preview(); await st('sendback'); ok(await status() === 'The waiting price was sent back.', `${tag} r6 fix: sent back, though another piece has that price: ${await status()}`); await closeP();
  await reset(); await ev(() => { window.__mock.S.r4.batches.unshift({ id: 991, who: 'Ravi', at: '10:00', kind: 'offer', st: 'pending', codes: ['RNG-0012'], pct: 10, from: '2000-01-01', to: null }); });
  await open('RNG-0012'); await preview(); ok(await tool('Waiting prices').count() === 1, `${tag} r6 a waiting offer has the button`);
  await role('editor'); ok(!/waiting|580|10%/i.test(await f.evaluate((fr) => fr.innerHTML)), `${tag} r6 a waiting offer never reaches an Editor`); await role('owner'); await f.locator('.r6tools').waitFor();
  await ev(() => { window.__mock.S.r4.batches.find((x) => x.id === 991).st = 'sent'; }); await st('nolive'); await st('nolive');
  ok(await status() === 'The waiting offer was sent back.', `${tag} r6 fix: an offer sent back is not called approved: ${await status()}`); await closeP(); await reset();

  // ============ v-01 to v-03: the band for a draft and a live product ============
  await reset(); await open('RNG-0012');
  let s0 = await stateOf(); await preview();
  ok(await band() === 'Preview. Customers cannot see this yet.', `${tag} r6 v-01 draft ready: ${await band()}`);
  ok((await shop()).includes('Toe ring pair') && (await shop()).includes('₹640') && (await shop()).includes('Goes well with this') && await f.locator('.r6rel .r6tile').count() >= 1, `${tag} r6 v-01 the shop page`);
  ok(await f.locator('.r6rel').evaluate((e) => !/Peacock|Plain chain/.test(e.innerText)), `${tag} r6 v-01 "Goes well with this" shows no drafts`);
  ok((await txt(f.locator('.r6hd'))).includes('Bag') && !/\d/.test(await txt(f.locator('.r6hd'))), `${tag} r6 v-01 bag count is empty`);
  ok(await f.locator('.r6tools', { hasText: 'Waiting' }).count() === 0, `${tag} r6 v-01 no Waiting prices button without a waiting price`);
  ok(await tool('Phone').count() === (phone ? 0 : 1), `${tag} r6 Phone/Computer on the computer only`);
  ok(await f.locator('xpath=..').locator('.r6note').innerText() === 'The real admin opens a new tab.', `${tag} r6 new tab line under the frame`);
  await chrome('v-01'); await shot('r6-v01');
  // v-07: taps
  await f.locator('.r6add').click(); ok(await status() === 'Preview only. Nothing is added to a bag.', `${tag} r6 v-07 Add to bag message`); await shot('r6-v07-add');
  await f.locator('.r6rel .r6plus').first().click(); ok(await status() === 'Preview only. Nothing is added to a bag.', `${tag} r6 v-07 + on a tile`);
  for (const n of ['Menu', 'Search', 'Bag', 'Ask on WhatsApp', 'Care']) { await f.locator('.r6shop').getByRole('button', { name: n, exact: true }).last().click(); ok(await status() === 'Links are off in a preview.', `${tag} r6 v-07 ${n} is off`); if (n === 'Menu') await shot('r6-v07-link'); }
  await f.locator('.r6fold button', { hasText: "What's in it" }).click(); ok((await shop()).includes('plain finish'), `${tag} r6 "What's in it" opens`);
  await f.locator('.r6main').click(); ok(await f.locator('.r6main.is-zoom').count() === 1, `${tag} r6 zoom works`);
  await f.locator('.r6thumbs button').nth(1).click(); ok((await txt(f.locator('.r6main'))).includes('PHOTO 2'), `${tag} r6 photos work`);
  await pg.waitForTimeout(4200); ok(await status() === '', `${tag} r6 tap message goes after 4 s`);
  // v-05: in a list
  await tool('In a list').click(); ok(await tool('In a list').getAttribute('aria-pressed') === 'true' && await f.locator('.r6grid .r6tile').count() === 4 && (await txt(f.locator('.r6grid'))).includes('Toe ring pair'), `${tag} r6 v-05 in a list with 3 live neighbours`);
  ok(await f.locator('.r6grid').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length) === (phone ? 2 : 4), `${tag} r6 v-05 two columns on a phone, four on a computer`); await chrome('v-05'); await shot('r6-v05-draft');
  await st('nolive'); ok(await f.locator('.r6grid .r6tile').count() === 1, `${tag} r6 v-05 no live neighbours: stands alone`); await shot('r6-v05-alone'); await st('nolive');
  await tool('Page').click();
  ok(await stateOf() === s0, `${tag} r6 nothing changed by tapping about in a preview`);
  await closeP(); ok(await f.locator('.ready').isVisible() && await ev(() => document.activeElement.dataset.act) === 'preview', `${tag} r6 close returns to the product, focus on Preview`);
  await open('RNG-0007'); await preview();
  ok(await band() === 'Preview. This product is live: customers see this page now.', `${tag} r6 v-03 live band`); await chrome('v-03'); await shot('r6-v03');
  await tool('In a list').click(); ok(await f.locator('.r6grid .r6tile').count() >= 1, `${tag} r6 v-05 in a list`);
  await closeP();
  await open('GFT-0004'); await preview(); await tool('In a list').click(); await shot('r6-v05-list'); await closeP();

  // v-02: missing photo and price
  await ev(() => { const p = window.__mock.S.products.find((x) => x.code === 'ANK-0143'); p.status = 'draft'; p.photos = []; p.photo = false; });
  await open('ANK-0143'); await preview();
  ok(await band() === 'Preview. Customers cannot see this yet. Missing: photo, price.', `${tag} r6 v-02 band: ${await band()}`);
  ok((await shop()).includes('Photograph coming soon') && (await shop()).includes('Price unavailable') && await f.locator('.r6add').getAttribute('aria-disabled') === 'true', `${tag} r6 v-02 no photo, no price, button disabled`);
  await chrome('v-02'); await shot('r6-v02'); await closeP();

  // ============ v-04: waiting prices, by role ============
  await open('GFT-0004'); s0 = await stateOf(); await preview();
  ok((await shop()).includes('₹1,980') && !(await shop()).includes('2,050') && await tool('Waiting prices').getAttribute('aria-pressed') === 'false', `${tag} r6 v-04 waiting prices are off at first`);
  await tool('Waiting prices').click();
  ok((await shop()).includes('₹2,050') && await band() === 'Preview with waiting prices. Customers do not see these.', `${tag} r6 v-04 on: the waiting price, clearly labelled`);
  await chrome('v-04 owner'); await shot('r6-v04-owner');
  await tool('Waiting prices').click(); ok(!(await shop()).includes('2,050'), `${tag} r6 v-04 off again`);
  await tool('Waiting prices').click(); await role('manager'); ok(await tool('Waiting prices').count() === 1, `${tag} r6 v-04 Manager has the button`);
  await role('editor');
  const leak = await f.evaluate((fr) => fr.innerHTML);
  ok(!/2,050|2050|waiting/i.test(leak) && (await shop()).includes('₹1,980') && await band() === 'Preview. This product is live: customers see this page now.', `${tag} r6 v-04 Editor: no button, no waiting amount or word in the markup`);
  await chrome('v-04 editor'); await shot('r6-v04-editor');
  await tool('In a list').click(); ok(!/2,050|2050|waiting/i.test(await f.evaluate((fr) => fr.innerHTML)), `${tag} r6 v-04 Editor in a list too`);
  await f.locator('.pband').getByRole('button', { name: 'Close preview' }).click(); await f.locator('.ready').waitFor();
  await preview(); ok(await tool('Waiting prices').count() === 0 && !/2,050|2050|waiting/i.test(await f.evaluate((fr) => fr.innerHTML)), `${tag} r6 v-04 Editor opening it fresh`);
  await closeP(); await role('owner'); ok(await stateOf() === s0, `${tag} r6 v-04 previews wrote nothing`);
  // one of several pieces waiting, and a running offer
  await ev(() => { const p = window.__mock.S.products.find((x) => x.mode === 'each' && x.pieces && x.pieces.length > 2); p.pieces[0].pend = 100; p.offer = { pct: 10, from: '2000-01-01', to: null, by: 'Asha' }; });
  await open(kada); await preview(); ok(await f.locator('.r6price s').count() === 1, `${tag} r6 running offer: old price struck through ${await txt(f.locator('.r6price'))}`);
  const p0 = await txt(f.locator('.r6price')); await tool('Waiting prices').click(); ok(await txt(f.locator('.r6price')) !== p0, `${tag} r6 a piece's waiting price shows only when on`); await closeP();

  // ============ v-06: Phone size on the computer ============
  await reset(); await open('RNG-0012'); await preview();
  if (!phone) {
    const w = () => f.locator('.r6shop').evaluate((e) => e.offsetWidth);
    ok(await w() > 1000 && await tool('Computer').getAttribute('aria-pressed') === 'true', `${tag} r6 v-06 opens on Computer`);
    await tool('Phone').click(); ok(await w() === 390 && await f.locator('.r6shop').evaluate((e) => getComputedStyle(e).overflowY === 'auto' && e.scrollHeight > e.clientHeight), `${tag} r6 v-06 390px wide with its own scroll`); await chrome('v-06'); await shot('r6-v06-phone');
    await closeP(); await preview(); ok(await w() === 390, `${tag} r6 v-06 the choice is kept`); await tool('Computer').click(); ok(await w() > 1000, `${tag} r6 v-06 back to Computer`);
  } else ok(await f.locator('.r6shop').evaluate((e) => e.offsetWidth <= 390 && e.scrollWidth <= e.clientWidth), `${tag} r6 phone width, no sideways scroll`);
  const col = await f.locator('.r6shop').evaluate((e) => getComputedStyle(e).backgroundColor);
  ok(col === 'rgb(238, 241, 248)', `${tag} r6 shop area is the Chandni light colour in this mode: ${col}`);

  // ============ v-08: loading, error, offline, signed out ============
  await closeP(); await st('slow'); await preview();
  ok(await f.locator('.r6skel').count() === 1 && await f.locator('.pband').count() === 1, `${tag} r6 v-08 loading: band at once, grey blocks`); await shot('r6-v08-loading');
  await f.locator('.r6msg', { hasText: 'Still loading…' }).waitFor({ timeout: 10000 }); ok(true, `${tag} r6 v-08 "Still loading…" after 8 s`);
  await f.locator('.r6name').waitFor({ timeout: 8000 });
  await st('fail'); ok((await shop()).includes('Could not load the preview.') && await f.locator('.pband').count() === 1, `${tag} r6 v-08 error keeps the band`); await chrome('v-08 error'); await shot('r6-v08-error');
  await f.getByRole('button', { name: 'Try again', exact: true }).click(); ok(await f.locator('.r6name').count() === 1, `${tag} r6 v-08 Try again`);
  await net('offline'); ok((await status()).startsWith('Offline. This is from ') && await tool('In a list').getAttribute('aria-disabled') === 'true' && await f.locator('.r6name').count() === 1, `${tag} r6 v-08 offline: page stays, server tools off`); await shot('r6-v08-offline');
  await net('online'); await closeP(); await net('offline');
  ok(await prevBtn().getAttribute('aria-disabled') === 'true' && await prevBtn().getAttribute('title') === 'Needs a connection', `${tag} r6 v-08 offline, not open yet: Preview disabled`);
  const cover = () => f.locator('.r7cover'); /* Round 7: every ended sign-in is this one cover */
  const signin7 = async () => { await f.locator('.r7cover [data-act="r7-fill"]').click(); await f.locator('.r7cover [data-act="r7-cgo"]').click(); };
  await net('online'); await preview(); await st('signout');
  ok((await txt(cover())).includes('You are signed out') && await f.locator('.r6shop').count() === 0 && !(await txt(f)).includes('Toe ring'), `${tag} r6 v-08 signed out: page cleared`); await shot('r6-v08-signedout');
  await signin7(); ok((await shop()).includes('Toe ring pair'), `${tag} r6 v-08 sign in comes back to this preview`);

  // ============ v-09: meanwhile, and not found ============
  await st('published'); ok(await band() === 'Preview. This product is live: customers see this page now.' && (await status()).startsWith('Updated '), `${tag} r6 v-09 published meanwhile`);
  await st('archived'); ok(await band() === 'Preview. This product is archived. Customers cannot see it.' && (await shop()).includes('Toe ring pair'), `${tag} r6 v-09 archived meanwhile: page stays`); await chrome('v-09 archived'); await shot('r6-v09-archived');
  await st('notfound'); ok((await shop()).includes('This product can\'t be found.'), `${tag} r6 v-09 not found`); await shot('r6-v09-notfound');
  await reset(); await open('GFT-0004'); await preview(); await tool('Waiting prices').click(); await st('approve');
  ok(await status() === 'Asha approved the price. This is the price now.' && await tool('Waiting prices').count() === 0 && (await shop()).includes('₹2,050') && await band() === 'Preview. This product is live: customers see this page now.', `${tag} r6 v-09 approved meanwhile: ${await status()}`); await shot('r6-v09-approved');
  await reset(); await open('GFT-0004'); await preview(); await st('sendback');
  ok(await status() === 'The waiting price was sent back.' && await tool('Waiting prices').count() === 0 && (await shop()).includes('₹1,980'), `${tag} r6 v-09 sent back meanwhile`);
  await reset(); await open('RNG-0012'); await st('sample'); await preview();
  ok(await status() === 'Sample photos are not shown to customers.' && (await shop()).includes('Photograph coming soon') && (await band()).includes('Missing: photo'), `${tag} r6 sample photos left out`);

  // ============ v-10: Saving, failed save, the unsaved price guard ============
  await reset(); await open('RNG-0012'); await net('slow');
  await f.locator('[data-fid="pg-name"]').fill('Toe ring pair, new words');
  await prevBtn().click(); ok((await txt(prevBtn())) === 'Saving…' && await f.locator('.pband').count() === 0, `${tag} r6 v-10 the button says Saving…`); await shot('r6-v10-saving');
  await f.locator('.pband').waitFor({ timeout: 20000 }); ok((await shop()).includes('new words'), `${tag} r6 v-10 opens with the saved words`);
  await net('online'); await closeP(); await st('savefail');
  await f.locator('[data-fid="pg-name"]').fill('Words that will not save'); await prevBtn().click();
  await sheet().waitFor(); ok((await txt(sheet())).includes('Could not save.') && await f.locator('.pband').count() === 0, `${tag} r6 v-10 a failed save does not open`); await shot('r6-v10-failed');
  await sbtn('Preview the last saved version').click(); await f.locator('.pband').waitFor();
  ok((await shop()).includes('new words') && !(await shop()).includes('will not save'), `${tag} r6 v-10 last saved version`); await closeP();
  ok(await f.locator('[data-fid="pg-name"]').inputValue() === 'Words that will not save', `${tag} r6 v-10 typing is still there`);
  await prevBtn().click(); await sbtn('Try again').click(); await f.locator('.pband').waitFor(); ok((await shop()).includes('will not save'), `${tag} r6 v-10 Try again saves and opens`); await closeP();
  await f.locator('[data-fid="pg-price-0"]').fill('999'); s0 = await stateOf(); await prevBtn().click();
  ok((await txt(sheet())).includes('Price not saved. The preview shows saved prices only.'), `${tag} r6 v-10 guard`); await shot('r6-v10-guard');
  await sbtn('Stay').click(); ok(await f.locator('.pband').count() === 0, `${tag} r6 v-10 Stay`);
  await prevBtn().click(); await sbtn('Preview anyway').click(); await f.locator('.pband').waitFor();
  ok((await shop()).includes('₹640') && !(await f.evaluate((fr) => fr.innerHTML)).includes('999'), `${tag} r6 v-10 typed price is absent`); await closeP();
  ok(await f.locator('[data-fid="pg-price-0"]').inputValue() === '999' && await stateOf() === s0, `${tag} r6 v-10 the typed price is still there, unsaved`);

  // ============ review fixes: refused words, a clash, focus, Practice ============
  await reset(); await open('RNG-0012'); await f.locator('[data-fid="pg-price-0"]').fill('999'); await prevBtn().click(); await sbtn('Stay').click();
  ok(await ev(() => document.activeElement.dataset.act) === 'preview', `${tag} r6 fix: Stay puts the focus back on Preview`);
  await reset(); await open('RNG-0012'); await f.locator('[data-fid="pg-name"]').fill(''); await prevBtn().click(); await sheet().waitFor();
  ok((await txt(sheet())).includes('Add a name.') && await sbtn('Try again').count() === 0 && await sbtn('Go back').count() === 1, `${tag} r6 fix: a refused field says why, with no useless Try again`); await sbtn('Go back').click();
  await reset(); await open('RNG-0012'); await ev(() => { window.__mock.S.products.find((p) => p.code === 'RNG-0012').theirs = { key: 'name', at: '10:40' }; }); await f.locator('[data-fid="pg-name"]').fill('Toe ring pair mine');
  await prevBtn().evaluate((e) => e.click()); ok((await txt(sheet())).includes('Keep mine'), `${tag} r6 fix: the "Ravi changed this" question is not covered by "Could not save"`); await sbtn('Keep mine').click();
  await reset(); await open('RNG-0012'); await st('savefail'); await f.locator('[data-fid="pg-name"]').fill('Not saved yet'); await prevBtn().click(); await sheet().waitFor(); await pg.keyboard.press('Escape');
  for (const on of [true, false]) { await pg.locator('#t-prac').evaluate((e) => e.click()); await f.locator('.band').waitFor({ state: on ? 'attached' : 'detached' }); }
  ok(await f.locator('[data-fid="pg-name"]').inputValue() === 'Not saved yet' && (await txt(f.locator('.savehdr'))).includes('not saved'), `${tag} r6 fix: words that did not save are still marked after Practice`);
  await reset(); await open('RNG-0012'); await preview(); const care = f.locator('.r6ft').getByRole('button', { name: 'Care', exact: true }); await care.click(); await pg.waitForTimeout(4300);
  ok(await care.evaluate((e) => document.activeElement === e && e.closest('.content').scrollTop > 100), `${tag} r6 fix: the page and focus stay put when the tap message goes`);
  const ring = await care.evaluate((e) => { e.blur(); const h = e.closest('.r6shop').querySelector('.r6hd button'); h.focus({ focusVisible: true }); return getComputedStyle(h).outlineColor; });
  ok(ring === 'rgb(35, 47, 102)', `${tag} r6 fix: the focus ring shows on the light shop page in this mode: ${ring}`);
  await care.focus(); await tool('In a list').click(); ok(await f.locator('.content').evaluate((e) => e.scrollTop) === 0, `${tag} r6 fix: the list opens at this product`); await closeP();

  // ============ a new code (review B1): held apart until it saves ============
  const codeF = f.locator('[data-fid="pg-code"]'), codes = () => ev(() => window.__mock.S.products.filter((p) => /^RNG-(0012|0912)$/.test(p.code)).map((p) => p.code).join());
  await reset(); await open('RNG-0012'); await codeF.click(); await codeF.fill(''); await pg.keyboard.type('rng-0912', { delay: 30 });
  ok(await codeF.inputValue() === 'RNG-0912' && await codes() === 'RNG-0012' && await f.locator('.ready').count() === 1, `${tag} r6 B1: the product keeps its saved code while a new one is typed`);
  await prevBtn().click(); await f.locator('.pband').waitFor(); ok(await codes() === 'RNG-0912' && (await shop()).includes('Toe ring'), `${tag} r6 B1: Preview right after typing saves the new code and shows the product`); await closeP();
  ok(await codeF.inputValue() === 'RNG-0912' && !(await txt(f)).includes('could not find'), `${tag} r6 B1: the product page stays open under its new code`);
  await f.locator('[data-fid="pg-name"]').fill('Renamed after the code'); await pg.waitForFunction(() => { const p = window.__mock.S.products.find((x) => x.code === 'RNG-0912'); return p && p.name === 'Renamed after the code' && p.fs.name && /^saved/.test(p.fs.name.s); });
  ok(true, `${tag} r6 B1: other fields still save after the code changed`);
  await reset(); await open('RNG-0012'); await codeF.fill('ANK-0142'); await prevBtn().click(); await sheet().waitFor();
  ok((await txt(sheet())).includes('Taken') && await codes() === 'RNG-0012', `${tag} r6 B1: a taken code is refused and the old one stays`); await sbtn('Go back').click();
  await reset(); await open('RNG-0012'); await net('offline'); await codeF.fill('RNG-0912'); await f.locator('[data-fid="pg-name"]').fill('Typed offline'); /* leaving a field offline once redrew the page and lost the next field's typing */ await pg.waitForFunction(() => { const p = window.__mock.S.products.find((x) => x.code === 'RNG-0012'); return p && p.fs && p.fs.code && p.fs.name && p.fs.code.s === 'queued' && p.fs.name.s === 'queued'; });
  await net('online'); await pg.waitForFunction(() => { const p = window.__mock.S.products.find((x) => x.code === 'RNG-0912'); return p && p.name === 'Typed offline' && p.fs.name && /^saved/.test(p.fs.name.s); });
  ok(await codes() === 'RNG-0912', `${tag} r6 B1: a code and a name typed offline both save when back online`);

  await reset(); await open('RNG-0012'); await net('offline'); await f.locator('[data-fid="pg-desc"]').click(); await pg.keyboard.type('x'); await f.locator('[data-fid="pg-name"]').click(); await pg.keyboard.press('End'); await pg.keyboard.type(' typed next', { delay: 40 });
  ok((await f.locator('[data-fid="pg-name"]').inputValue()).includes(' typed next') /* on a phone the name wraps, and End stops at the end of its line */ && await ev(() => document.activeElement.dataset.fid) === 'pg-name', `${tag} r6 fix: offline, moving to the next field keeps the cursor and the typing`);

  // ============ roles: all three may preview ============
  await reset(); await role('editor'); await open('RNG-0012'); await preview(); ok(await band() === 'Preview. Customers cannot see this yet.', `${tag} r6 Editor previews a draft`); await closeP();

  // ============ part B, p-01: the shop tile in the why? sheets ============
  const shut = async () => { await pg.keyboard.press('Escape'); await sheet().waitFor({ state: 'detached' }); };
  const tile = () => f.evaluate((fr) => { /* one step: a redraw would swap the elements */
    const h = fr.querySelector('.r6how'); if (!h) return null; const t = h.querySelector('.r6tile'), st = h.querySelector('.r6stile');
    return { head: h.querySelector('h3').textContent, price: t.querySelector('.r6tprice').textContent, old: t.querySelector('s') ? t.querySelector('s').textContent : '', name: t.querySelector('.r6tname').textContent, lines: [...h.querySelectorAll('p')].map((p) => p.textContent), taps: h.querySelectorAll('button, a, input').length, bg: getComputedStyle(t).backgroundColor, stage: getComputedStyle(st).backgroundColor, ink: getComputedStyle(t.querySelector('.r6tname')).color, width: t.offsetWidth, over: fr.querySelector('.sheet-body').scrollWidth - fr.querySelector('.sheet-body').clientWidth };
  });
  const shopColours = (t) => t && t.bg === 'rgb(255, 255, 255)' && t.stage === 'rgb(238, 241, 248)' && t.ink === 'rgb(20, 28, 61)' && t.width <= 182 && t.over <= 1;
  await reset(); let s1 = await stateOf(); await nav('Prices'); await f.locator('[data-r4="rate"][data-arg="92.5% plain"]').fill('92'); await f.locator('[data-act="r4-next1"]').click(); await f.locator('.r4row').first().waitFor();
  const pick = await ev(() => [...document.querySelectorAll('.frame .r4row[data-key]')].map((r) => [r.dataset.key, r.querySelector('[data-new]') && r.querySelector('[data-new]').getAttribute('data-new')]).filter((x) => { const p = window.__mock.S.products.find((y) => y.code === x[0].split('#')[0]); return x[1] && p && p.sizes.length === 1 && !p.offer; })[0]);
  s1 = await stateOf(); /* the rate itself is saved by Next; the tile must save nothing more */
  await f.locator(`.r4row[data-key="${pick[0]}"] [data-act="r4-why"]`).click(); await sheet().waitFor();
  let t = await tile();
  ok(t && t.head === 'How customers will see it' && t.price.startsWith('₹' + Number(pick[1]).toLocaleString('en-IN') + ' · ') && t.price.includes('silver') && !t.old && t.lines.join() === 'Not published yet.' && t.taps === 0, `${tag} r6 p-01 rate change: the tile shows the row's new price only, "Not published yet." ${JSON.stringify(t)}`);
  ok(shopColours(t), `${tag} r6 p-01 the tile wears the shop's light colours in this mode ${JSON.stringify(t)}`);
  await f.locator('.r6how').scrollIntoViewIfNeeded(); await shot('r6-p01'); ok(await stateOf() === s1, `${tag} r6 p-01 the tile saves nothing`); await shut();
  await f.locator('.r4row', { hasText: 'No weight' }).locator('[data-act="r4-why"]').click(); await sheet().waitFor(); ok(await tile() === null, `${tag} r6 p-01 can't work out: no tile`); await shut();
  await ev((c) => { window.__mock.S.products.find((p) => p.code === c).offer = { pct: 10, from: 0, to: null, by: 'Asha' }; }, pick[0].split('#')[0]);
  await f.locator(`.r4row[data-key="${pick[0]}"] [data-act="r4-why"]`).click(); await sheet().waitFor(); t = await tile();
  ok(t && t.old === '₹' + Number(pick[1]).toLocaleString('en-IN') && !t.price.startsWith(t.old + ' · '), `${tag} r6 p-01 a running offer: the new price is struck through before the offer price ${JSON.stringify(t)}`); await shut();
  // Change many, and Approvals
  await reset(); await nav('Prices'); await f.locator('[data-act="r4-part"][data-arg="many"]').click(); await f.locator('#r4list').waitFor();
  await f.locator('[data-r4="mcat"]').selectOption('Toe rings'); await f.getByRole('button', { name: 'Tick all shown' }).click(); await f.locator('[data-r4="amt"]').fill('5'); await f.locator('[data-readback]', { hasText: '₹670' }).waitFor();
  await f.locator('[data-act="r4-mwhy"]').first().click(); await sheet().waitFor(); t = await tile();
  ok(t && t.price.startsWith('₹670 · ') && !t.old && t.lines.join() === 'Not published yet.', `${tag} r6 p-01 Change many: the tile ${JSON.stringify(t)}`); await shut();
  await reset(); await nav('Approvals'); s1 = await stateOf(); await f.locator('[data-ap="3"] [data-act="r5-why"]').click(); await sheet().waitFor(); t = await tile();
  ok(t && t.price.startsWith('₹2,050') && t.lines.join() === 'Not published yet.' && shopColours(t), `${tag} r6 p-01 Approvals: the waiting price on the tile ${JSON.stringify(t)}`);
  await f.locator('.r6how').scrollIntoViewIfNeeded(); await shot('r6-p01-approvals'); ok(await stateOf() === s1, `${tag} r6 p-01 Approvals: nothing saved`); await shut();

  // ============ p-02: the offer sheet ============
  const offer = async () => {
    await nav('Products'); await f.locator('.chip', { hasText: 'Live' }).first().click(); await f.getByRole('button', { name: 'Select', exact: true }).click();
    const rows = f.locator(phone ? '.prow[role=checkbox]' : 'tbody [data-act="r4-tick"]'); for (let i = 0; i < 2; i++) await rows.nth(i).click();
    await f.getByRole('button', { name: 'Put on offer' }).click(); await sheet().waitFor();
  };
  for (const who of ['owner', 'manager']) {
    await reset(); await role(who); await offer(); s1 = await stateOf(); t = await tile();
    ok(t && t.old && t.price.includes('₹') && t.lines.join('|') === '1 of 2 products|Not published yet.' && t.taps === 0 && shopColours(t), `${tag} r6 p-02 ${who}: the tile for the first ticked product ${JSON.stringify(t)}`);
    if (who === 'owner') { await f.locator('.r6how').scrollIntoViewIfNeeded(); await shot('r6-p02'); }
    const was = t.price; await f.locator('[data-r4="pct"]').fill('20'); t = await tile(); ok(t && t.price !== was, `${tag} r6 p-02 ${who}: the tile follows the percent`);
    await f.locator('[data-r4="ostart"]').selectOption('25'); t = await tile(); ok(t && t.lines.join('|') === '1 of 2 products|From 25 Dec.', `${tag} r6 p-02 ${who}: a future start ${JSON.stringify(t && t.lines)}`);
    if (who === 'owner') { await f.locator('.r6how').scrollIntoViewIfNeeded(); await shot('r6-p02-later'); }
    await f.locator('[data-r4="pct"]').fill('100'); ok(await tile() === null, `${tag} r6 p-02 ${who}: a wrong percent has no tile`);
    ok(await stateOf() === s1, `${tag} r6 p-02 ${who}: looking at the tile starts no offer`);
  }
  await reset(); s1 = await stateOf(); await pg.locator('#t-prac').check({ force: true }); await offer(); ok(await tile() !== null, `${tag} r6 p-02 Practice has the tile`); await shut();
  await f.locator('.band').getByRole('button', { name: 'Exit practice' }).click(); await f.locator('.band').waitFor({ state: 'detached' }); ok(await stateOf() === s1, `${tag} r6 p-02 Practice wrote nothing real`);

  // review 6B: one offer rule. "Always up" to ₹50: the sheet's own list, the tile and the shop after the offer starts all say the same
  const openOffer = (codes, pct, start, end) => ev(([k, c, p, s, e]) => { const { F, R3 } = window.__mock; F[k].sheet = { t: 'r4offer', codes: c, pct: String(p), start: s, end: e, tok: 'w6' + p + s + e + c.length }; R3.act(F[k], 'r6-dev', 'computer'); }, [frame, codes, pct, start, end]);
  const both = () => f.evaluate((fr) => { const t = fr.querySelector('.r6how .r6tprice'); return { list: fr.querySelector('.r4prev .r4sr').lastElementChild.textContent, tile: t ? t.textContent.split(' · ')[0] : null }; });
  await reset(); await nav('Settings'); await f.locator('[data-arg="round|50"]').click(); await f.locator('[data-arg="way|up"]').click(); await f.getByRole('button', { name: /^Save/ }).last().click();
  await pg.waitForFunction(() => window.__mock.S.r4.up === true); await nav('Products');
  await openOffer(['BNG-0022'], 20, 14, null); let bo = await both(); /* 4,880 less 20% is 3,904: up to 3,950, to nearest 3,900 */
  ok(bo.list === '₹4,880 ₹3,950' && bo.tile === bo.list, `${tag} r6 6B Always up: list and tile agree ${JSON.stringify(bo)}`);
  await sheet().locator('[data-act="r4-offgo"]').click(); await pg.waitForFunction(() => { const p = window.__mock.S.products.find((x) => x.code === 'BNG-0022'); return p.offer && p.offer.pct === 20; }); await sheet().waitFor({ state: 'detached' });
  await open('BNG-0022'); await preview(); ok(await txt(f.locator('.r6price')) === '₹4,880 ₹3,950', `${tag} r6 6B the shop shows the same after the offer starts: ${await txt(f.locator('.r6price'))}`); await closeP();
  await ev(() => { const p = window.__mock.S.products.find((x) => x.code === 'BNG-0022'); p.offer = null; p.sizes[0].price = p.price = 595; }); await nav('Products');
  await openOffer(['BNG-0022'], 1, 14, null); bo = await both(); ok(bo.list === '₹595' && bo.tile === '₹595', `${tag} r6 6B rounding never lifts an offer above the price ${JSON.stringify(bo)}`);
  await openOffer(['BNG-0022'], 20, 25, 20); bo = await both(); ok(bo.tile === null, `${tag} r6 6B ends before it starts: no tile`);
  const sold = await ev(() => { const p = window.__mock.S.products.find((x) => x.code === 'RNG-0013'), on = p.sizes.filter((r) => r.on); on.forEach((r) => { r.qty = 3; }); on.sort((a, b) => a.price - b.price)[0].qty = 0; return on.map((r) => r.price); });
  await openOffer(['RNG-0013'], 20, 14, null); bo = await both(); ok(bo.tile === `₹${sold[1]} From ₹${Math.ceil(sold[1] * 0.8 / 50) * 50}` && bo.list === bo.tile, `${tag} r6 6B a sold-out size does not set the price ${JSON.stringify([sold, bo])}`); await sheet().locator('.sheet-head button, [data-act="closesheet"]').first().click(); await sheet().waitFor({ state: 'detached' });
  await reset(); await nav('Approvals'); await ev(() => { const p = window.__mock.S.products.find((x) => x.code === 'GFT-0004'); p.sizes[0].price = p.price = 1999; });
  await ev((k) => { const { F, R3 } = window.__mock; R3.act(F[k], 'r5-why', '3'); }, frame); ok(await sheet().count() === 1 && await tile() === null, `${tag} r6 6B a request that can only be sent back has no tile`); await sheet().locator('.sheet-head button, [data-act="closesheet"]').first().click(); await sheet().waitFor({ state: 'detached' });

  // ============ k-01: the Shop look preview ============
  const lookBtn = (k) => f.locator(`[data-act="r5-look"][data-arg="${k}"]`);
  const look = async (k) => { await lookBtn(k).click(); await f.locator('.pband').waitFor(); };
  const closeL = async () => { await f.locator('.pband').getByRole('button', { name: 'Close preview' }).click(); await f.locator('.pband').waitFor({ state: 'detached' }); };
  const bg = () => f.evaluate((fr) => getComputedStyle(fr.querySelector('.r6shop')).backgroundColor);
  await reset(); await nav('Settings'); await lookBtn('warm').waitFor();
  ok((await txt(f.locator('.r5look').first())).includes('Chandni') && (await txt(f.locator('.r5look').first())).includes('Customers see this now') && await f.locator('.r5look').count() === 4, `${tag} r6 k-01 Chandni is first and in use`);
  s1 = await stateOf(); await look('warm');
  ok(await band() === 'Preview of a look: Warm craft. Customers still see Chandni.' && await sheet().count() === 0, `${tag} r6 k-01 its own page, not a sheet: ${await band()}`);
  ok(await tool('Home').getAttribute('aria-pressed') === 'true' && await tool('Phone').count() === (phone ? 0 : 1) && await f.locator('.r6hero').count() === 1 && await f.locator('.r6grid .r6tile').count() >= 1, `${tag} r6 k-01 Home`);
  ok(await bg() === 'rgb(230, 227, 218)', `${tag} r6 k-01 Warm craft colours, light in this mode: ${await bg()}`);
  await chrome('k-01 home'); await shot('r6-k01');
  await f.locator('.r6plus').first().click(); ok(await status() === 'Preview only. Nothing is added to a bag.', `${tag} r6 k-01 + adds nothing`);
  await f.locator('.r6shop').getByRole('button', { name: 'Menu', exact: true }).click(); ok(await status() === 'Links are off in a preview.', `${tag} r6 k-01 links are off`);
  await tool('Collection').click(); const liveA = await ev(() => window.__mock.S.products.filter((p) => p.status === 'live' && p.cat === 'Anklets').map((p) => p.name));
  ok(await txt(f.locator('.r6rel h2')) === 'Anklets' && await f.locator('.r6grid .r6tile').count() === Math.min(8, liveA.length) && (await txt(f.locator('.r6tname').first())) === liveA[0], `${tag} r6 k-01 Collection: live anklets only`); await chrome('k-01 collection'); await shot('r6-k01-collection');
  await tool('Product').click(); ok((await txt(f.locator('.r6name'))) === liveA[0] && await f.locator('.r6add').count() === 1, `${tag} r6 k-01 Product: the newest anklet`); await chrome('k-01 product'); await shot('r6-k01-product');
  if (!phone) { await tool('Phone').click(); ok(await f.evaluate((fr) => fr.querySelector('.r6shop').offsetWidth) === 390, `${tag} r6 k-01 Phone size on the computer`); await tool('Computer').click(); }
  const ringW = await f.evaluate((fr) => { const b = fr.querySelector('.r6ft button'); b.focus({ focusVisible: true }); return [getComputedStyle(b).outlineColor, getComputedStyle(fr.querySelector('.r6ft')).color]; }); ok(ringW[0] === ringW[1], `${tag} r6 6B Warm craft: the focus ring shows on the dark footer ${ringW}`);
  await closeL(); ok(await ev(() => document.activeElement.dataset.act + document.activeElement.dataset.arg) === 'r5-lookwarm', `${tag} r6 k-01 close returns to Settings, focus on that Preview`);
  ok(await stateOf() === s1, `${tag} r6 k-01 looking changes no look and saves nothing`);
  await look('chandni'); ok(await band() === 'Preview. Customers see this look now.' && await bg() === 'rgb(238, 241, 248)', `${tag} r6 k-01 the look in use`); await closeL();
  await st('nolive'); await look('bold'); ok((await shop()).includes('Publish a product to see this page.'), `${tag} r6 k-01 no live products`); await chrome('k-01 empty'); await closeL(); await st('nolive');
  await net('offline'); await lookBtn('warm').click(); ok(await f.locator('.pband').count() === 0 && (await txt(f)).includes('Needs a connection'), `${tag} r6 k-01 offline, not open yet`); await net('online');
  await look('warm'); await role('manager'); ok((await shop()).includes('This is for the Owner. Ask Asha.') && await f.locator('.r6grid, .r6hd').count() === 0 && await band() === 'Preview.', `${tag} r6 k-01 Manager is refused`); await chrome('k-01 refused'); await shot('r6-k01-refused');
  await role('editor'); ok((await shop()).includes('This is for the Owner. Ask Asha.') && await f.locator('.r6grid').count() === 0, `${tag} r6 k-01 Editor is refused`); await closeL();
  ok(await f.locator('[data-act="r5-look"]').count() === 0, `${tag} r6 k-01 closing does not leave a refused role on Settings`);
  await reset(); const real2 = await stateOf(); await pg.locator('#t-prac').check({ force: true }); await nav('Settings'); await look('warm');
  ok(await band() === 'Preview. Practice only. Customers never see this.' && await f.locator('.band').count() === 1 && await f.locator('.r6grid .r6tile').count() >= 1, `${tag} r6 k-01 Practice: two bands, made-up products`);
  await f.locator('.band').getByRole('button', { name: 'Exit practice' }).click(); ok((await shop()).includes('Practice has ended.'), `${tag} r6 k-01 Practice ended`); await closeL(); ok(await stateOf() === real2, `${tag} r6 k-01 Practice wrote nothing real`);

  // ============ review B2: an Editor never sees a waiting price or offer ============
  await reset();
  const w = await ev(() => {
    const S = window.__mock.S, P = (c) => S.products.find((p) => p.code === c);
    const multi = S.products.find((p) => p.mode !== 'each' && p.sizes && p.sizes.length > 1 && p.status === 'live' && p.sizes[1].on), pcs = S.products.find((p) => p.mode === 'each' && p.pieces && p.pieces.length > 2);
    const set = (p, row, v) => { row.pend = v; p.pend = v; p.chg = 9999; };
    set(P('GFT-0004'), P('GFT-0004').sizes[0], 7771); set(multi, multi.sizes[1], 7772); set(pcs, pcs.pieces[1], 7773);
    const d = P('RNG-0012'); d.sizes[0].price = null; d.price = null; d.status = 'waiting'; set(d, d.sizes[0], 7774);
    S.r4.batches.unshift({ id: 992, who: 'Ravi', at: '10:00', kind: 'offer', st: 'pending', codes: ['RNG-0012'], pct: 17, from: 0, to: null });
    return ['GFT-0004', multi.code, pcs.code, 'RNG-0012'];
  });
  const LEAK = /7,?77[1-4]|17% off|waiting(?! to save| for network)|data-pend/i;
  const source = () => f.evaluate((fr) => fr.innerHTML.replace(/\s+/g, ' '));
  const leaks = async () => { const m = (await source()).match(LEAK); return m ? (await source()).slice(Math.max(0, m.index - 80), m.index + 40) : ''; };
  await nav('Products'); ok(LEAK.test(await source()), `${tag} r6 B2 control: the Owner's list does show them`);
  await f.locator('.chip', { hasText: 'Waiting' }).first().click(); await role('editor');
  ok(!(await leaks()) && await f.locator('[data-act="product"]').count() > 5, `${tag} r6 B2 Editor: the list, even after the Waiting chip was chosen: ${await leaks()}`);
  await nav('Today'); ok(!(await leaks()), `${tag} r6 B2 Editor: Today: ${await leaks()}`);
  await nav('Products'); ok(!(await leaks()), `${tag} r6 B2 Editor: Products: ${await leaks()}`);
  await f.locator('.chip', { hasText: 'Drafts' }).first().click(); ok((await source()).includes('RNG-0012') && !(await leaks()), `${tag} r6 B2 Editor: a draft waiting for a price is in Drafts, as "Needs price": ${await leaks()}`);
  for (const c of w) { await open(c); ok(!(await leaks()), `${tag} r6 B2 Editor: product page ${c}: ${await leaks()}`); }
  await pg.locator('#o-2').check({ force: true }); await open0(w[3]); await f.locator('.stp', { hasText: 'Check' }).click(); await f.locator('[data-o2title]').waitFor();
  ok(!(await leaks()), `${tag} r6 B2 Editor: Add flow Option 2, the Check step: ${await leaks()}`); await pg.locator('#o-1').check({ force: true });
  // review 6B: a waiting silver type, requests opened without a button, and an answer that lands after the role switch
  await nav('Categories'); await f.locator('[data-act="r5-part"][data-arg="types"]').click(); await f.locator('.r5rows').waitFor();
  ok(!(await leaks()) && await f.locator('.r5newreq').count() === 0 && await f.locator('.r5rows [data-act="r5-type"]').count() > 0, `${tag} r6 6B Editor: silver types without the waiting one: ${await leaks()}`);
  await ev((k) => { const { F, R3 } = window.__mock; [['r5-why', '3'], ['r5-approve', '3'], ['r4-blook', '992'], ['r4-bok', '992']].forEach((a) => R3.act(F[k], a[0], a[1])); }, frame);
  ok(await sheet().count() === 0 && !(await leaks()), `${tag} r6 6B Editor: no way in to a request`);
  await role('owner'); await nav('Categories'); await f.locator('[data-act="r5-part"][data-arg="types"]').click(); ok(await f.locator('.r5newreq').count() === 1, `${tag} r6 6B control: the Owner sees the waiting silver type`);
  await reset(); await nav('Approvals'); await f.locator('[data-ap="3"] [data-act="r5-approve"]').click(); await sheet().locator('.btn.primary').click(); await role('editor');
  await pg.waitForFunction(() => window.__mock.S.approvals.find((a) => a.id === 3).st === 'approved');
  const late = await ev((k) => ({ toasts: window.__mock.F[k].toasts.length, role: window.__mock.S.role, who: window.__mock.S.r5.hist[0].who }), frame);
  ok(late.toasts === 0 && late.role === 'editor' && late.who === 'Asha', `${tag} r6 6B Asha's approval finishes as Asha, and Meena gets no message about it ${JSON.stringify(late)}`);
  await role('owner'); await ev((c) => { const p = window.__mock.S.products.find((x) => x.code === c); p.pieces[1].pend = p.pend = 7773; }, w[2]); await open(w[2]); ok(LEAK.test(await source()), `${tag} r6 B2 control: the Owner's product page does show them`);

  // ============ review B4: "Asha approves" also decides a waiting offer ============
  for (const [act, said, has] of [['approve', 'Asha approved the offer.', true], ['sendback', 'The waiting offer was sent back.', false]]) {
    await reset(); await ev(() => { window.__mock.S.r4.batches.unshift({ id: 993, who: 'Ravi', at: '10:00', kind: 'offer', st: 'pending', codes: ['RNG-0012'], pct: 10, from: 0, to: null }); });
    await open('RNG-0012'); await preview(); await tool('Waiting prices').click(); await st(act);
    ok(await status() === said && await tool('Waiting prices').count() === 0 && await f.locator('.r6price s').count() === (has ? 1 : 0) && await ev(() => window.__mock.S.r4.batches.find((b) => b.id === 993).st) === (has ? 'approved' : 'sent'), `${tag} r6 B4 ${act}: ${await status()}`);
  }

  // ============ v-11: Practice ============
  await reset();
  const real = await stateOf();
  await pg.locator('#t-prac').check({ force: true }); await open('RNG-0012'); await preview();
  ok(await f.locator('.band').count() === 1 && await band() === 'Preview. Practice only. Customers never see this.', `${tag} r6 v-11 two bands`); await chrome('v-11'); await shot('r6-v11-practice');
  await f.locator('.r6add').click();
  await f.locator('.band').getByRole('button', { name: 'Exit practice' }).click();
  ok((await shop()).includes('Practice has ended.') && !(await shop()).includes('Toe ring'), `${tag} r6 v-11 Practice ended`); await shot('r6-v11-ended');
  await f.locator('.r6shop').getByRole('button', { name: 'Close preview' }).click();
  ok(await f.locator('.pband').count() === 0 && await stateOf() === real, `${tag} r6 v-11 Practice preview wrote nothing real`);
  await reset();
}
