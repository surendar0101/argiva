const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
let n = 0, t;
function added(name) {
  n += 1; $('#count').textContent = n; $('#count').hidden = false;
  $('#bag').setAttribute('aria-label', `Your bag, ${n} ${n === 1 ? 'item' : 'items'}`);
  $('#bag').classList.remove('ring'); void $('#bag').offsetWidth; $('#bag').classList.add('ring');
  $('#toast').textContent = `${name} added to your bag`; $('#toast').classList.add('on');
  clearTimeout(t); t = setTimeout(() => $('#toast').classList.remove('on'), 2200);
}
$$('.add').forEach((b) => b.addEventListener('click', () => {
  const { name, price, sizes, img } = b.dataset;
  if (!sizes) return added(name);
  $('#sheetname').textContent = name; $('#sheetprice').textContent = price; $('#sheetimg').src = `assets/${img}.webp`;
  $('#sizes').replaceChildren(...sizes.split(',').map((s) => { const x = document.createElement('button'); x.textContent = s; x.onclick = () => { $('#sheet').close(); added(name); }; return x; }));
  $('#sheet').showModal();
}));
$('#sheet').addEventListener('click', (e) => { if (e.target === $('#sheet')) $('#sheet').close(); });
$$('.grades button').forEach((b) => b.addEventListener('click', () => {
  $$('.grades button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  const g = Number(b.dataset.g); $('.meter i').style.width = `${g}%`;
  $('#gradetext').textContent = `${g}% silver and ${100 - g}% other metals. The composition of each piece is on its own page.`;
}));
$('#giftgo').addEventListener('click', () => $('#new').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
$$('.picker button').forEach((b) => b.addEventListener('click', () => {
  $('.hero').dataset.c = b.dataset.k; $('#picked').textContent = b.textContent.toLowerCase();
  $$('.picker button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  $$('.stage img').forEach((x) => x.classList.toggle('on', x.dataset.k === b.dataset.k));
}));
