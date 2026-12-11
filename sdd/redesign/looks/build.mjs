// Throwaway: writes the three sample home pages. Run: node build.mjs
import { writeFileSync } from 'node:fs';

const CATS = [
  ['anklet', 'Anklets', 'anklet'],
  ['ring', 'Rings', 'ring'],
  ['earring', 'Earrings', 'jhumka'],
  ['chain', 'Chains and pendants', 'pendant'],
  ['bangle', 'Bangles', 'kada'],
  ['gift', 'Gifts', 'hoops'],
];
const PRODUCTS = [
  ['Ghungroo anklets, pair', 'anklet', '92.5% silver, 38.5 g', '₹4,250', '9 in,9.5 in,10 in,10.5 in'],
  ['Beaded band ring', 'ring', '92.5% silver, 6.2 g', '₹890', '10,12,14,16,18'],
  ['Little bell jhumkas', 'jhumka', '92.5% silver, 11 g', '₹1,650', ''],
  ['Moon pendant', 'pendant', '92.5% silver, 8.4 g', '₹1,290', '16 in,18 in,20 in'],
  ['Twisted kada', 'kada', '80% silver, 42 g', '₹3,400', '2.4,2.6,2.8'],
  ['Rope hoops', 'hoops', '92.5% silver, 5.6 g', '₹990', ''],
];
const icon = {
  search: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>',
  bell: '<svg class="bell" viewBox="0 0 24 26" width="24" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="3.2" r="1.9"/><circle cx="12" cy="13.4" r="8.2"/><path d="M4.2 13h15.6M12 17.2v4.2"/><circle cx="12" cy="16.6" r="1.1" fill="currentColor"/></svg>',
};
const chain = '<div class="chain" aria-hidden="true"><i></i></div>';
const card = ([name, img, facts, price, sizes]) => `<li class="card" data-tone="${img}"><a class="pic" href="#new"><img src="assets/${img}.webp" alt="" loading="lazy"><span class="sample">Sample</span></a><div class="info"><h3>${name}</h3><p class="facts">${facts}</p><p class="price">${price}</p></div><button class="add" data-name="${name}" data-price="${price}" data-sizes="${sizes}" data-img="${img}" aria-label="Add ${name} to your bag"><svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg></button></li>`;

const page = ({ id, title, fonts, hero, divider, cats = true }) => `<!doctype html>
<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ARGIVA, ${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fonts}&display=swap">
<link rel="stylesheet" href="base.css"><link rel="stylesheet" href="${id}.css"></head>
<body class="look-${id}">
<header class="bar"><a class="wm" href="#top">ARGIVA</a><nav aria-label="Shop">${CATS.map(([, n]) => `<a href="#new">${n === 'Chains and pendants' ? 'Chains' : n}</a>`).join('')}<a href="#family">Our story</a></nav><span class="tools"><button aria-label="Search">${icon.search}</button><button id="bag" aria-label="Your bag, 0 items">${icon.bell}<b id="count" hidden>0</b></button></span></header>
<main id="top">
${hero}
${cats ? `<section class="cats" aria-label="Collections"><ul>${CATS.map(([, n, i]) => `<li><a href="#new"><span class="catpic"><img src="assets/${i}.webp" alt=""></span>${n}</a></li>`).join('')}</ul></section>` : ''}
<section class="new" id="new"><div class="head"><h2>Find your everyday silver.</h2><a href="#new">Shop all</a></div><ul class="rail">${PRODUCTS.map(card).join('')}</ul></section>
${divider ?? chain}
<section class="worn"><img src="assets/walk2.webp" alt="Silver anklets worn under a blue cotton saree" loading="lazy"><div><h2>Some pieces become part of your everyday style.</h2><a class="btn" href="#new">Shop anklets</a></div></section>
<section class="budget"><h2>Shop by price</h2><ul><li><a href="#new"><span>Under</span> ₹1,000</a></li><li><a href="#new"><span>Under</span> ₹2,000</a></li><li><a href="#new"><span>Under</span> ₹5,000</a></li></ul></section>
<section class="gift"><div class="giftcopy"><h2>A little silver. A lot of meaning.</h2><p>Three taps to the right gift.</p></div><form id="giftform"><fieldset><legend>Who is it for?</legend><div class="chips">${['Mother', 'Sister', 'Friend', 'Myself'].map((x, i) => `<label><input type="radio" name="who" value="${x}" ${i ? '' : 'checked'}><span>${x}</span></label>`).join('')}</div></fieldset><fieldset><legend>What is the occasion?</legend><div class="chips">${['Birthday', 'Festival', 'Wedding', 'Just because'].map((x, i) => `<label><input type="radio" name="why" value="${x}" ${i ? '' : 'checked'}><span>${x}</span></label>`).join('')}</div></fieldset><fieldset><legend>How much would you like to spend?</legend><div class="chips">${['Under ₹1,000', 'Under ₹2,000', 'Under ₹5,000'].map((x, i) => `<label><input type="radio" name="spend" value="${x}" ${i ? '' : 'checked'}><span>${x}</span></label>`).join('')}</div></fieldset><button class="btn" type="button" id="giftgo">Show gifts</button></form></section>
<section class="silver"><h2>What’s in your silver?</h2><div class="grades" role="group" aria-label="Silver content"><button aria-pressed="true" data-g="92.5">92.5%</button><button aria-pressed="false" data-g="80">80%</button><button aria-pressed="false" data-g="60">60%</button></div><div class="meter" aria-hidden="true"><i style="width:92.5%"></i></div><p id="gradetext" aria-live="polite">92.5% silver and 7.5% other metals. The composition of each piece is on its own page.</p></section>
<section class="pack"><h2>We film your parcel being packed.</h2><p>For transparency, ARGIVA records the packing and shares the video with your invoice.</p></section>
<section class="family" id="family"><h2>A legacy that deserves to shine.</h2><ol><li><b>Our grandfather</b> built the foundations of our family’s silver jewellery business.</li><li><b>Our father</b> carried it forward, with a strong focus on anklet-making.</li><li><b>Now</b> we are taking the next step, bringing our family’s journey online.</li></ol><a class="btn" href="#family">Get to know ARGIVA</a></section>
</main>
<footer><p class="wm">ARGIVA</p><p>Modern Silver. Timeless Stories.</p><p class="small">Other looks: <a href="a.html">A, Blue cloth</a>, <a href="b.html">B, Rang</a>, <a href="c.html">C, Chandni</a></p><p class="small">Design sample. Products and prices are made up and the silver pieces are computer drawings. Photos: Shoot stufz, Wikimedia Commons, CC BY-SA 4.0, cropped.</p></footer>
<dialog id="sheet" aria-labelledby="sheetname"><form method="dialog"><button class="close" aria-label="Close">×</button></form><div class="sheetrow"><img id="sheetimg" alt=""><div><h2 id="sheetname"></h2><p id="sheetprice"></p></div></div><p class="q">Choose a size</p><div id="sizes" class="chips"></div></dialog>
<div id="toast" role="status"></div>
<script src="look.js"></script></body></html>`;

const looks = [
  { id: 'a', title: 'Blue cloth', fonts: 'family=Anek+Latin:wdth,wght@75..125,300..800', divider: '<div class="border" aria-hidden="true"></div>',
    hero: '<section class="hero"><img src="assets/walk.webp" alt="A woman walking in a blue cotton saree, silver anklets at her ankle"><div class="herotext"><h1>Generations of silver. A new story to wear.</h1><a class="btn" href="#new">Explore collections</a></div></section>' },
  { id: 'b', title: 'Rang', fonts: 'family=Darker+Grotesque:wght@500..900&family=Hanken+Grotesk:wght@400..700', cats: false,
    hero: `<section class="hero" data-c="anklet"><h1><span>Generations of silver.</span> <span>A new story to wear.</span></h1><div class="stage">${CATS.map(([k, n, i], x) => `<img data-k="${k}" ${x ? '' : 'class="on"'} src="assets/${i}.webp" alt="${x ? '' : 'Sample silver anklet with bells'}">`).join('')}</div><div class="picker" role="group" aria-label="Choose a collection">${CATS.map(([k, n], x) => `<button data-k="${k}" aria-pressed="${!x}">${n === 'Chains and pendants' ? 'Chains' : n}</button>`).join('')}</div><a class="btn" href="#new"><span>Shop&nbsp;<span id="picked">anklets</span></span></a></section>` },
  { id: 'c', title: 'Chandni', fonts: 'family=Bellefair&family=Figtree:wght@400..600',
    hero: '<section class="hero"><div class="moon" aria-hidden="true"></div><img class="orbit" src="assets/anklet.webp" alt="Sample silver anklet with bells"><div class="herotext"><h1>Generations of silver. A new story to wear.</h1><a class="btn" href="#new">Explore collections</a></div></section>' },
];
for (const look of looks) writeFileSync(`${look.id}.html`, page(look));
