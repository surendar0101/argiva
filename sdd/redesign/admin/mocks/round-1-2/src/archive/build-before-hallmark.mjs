// Inlines src/base.css + a theme + src/app.js into one self-contained HTML per direction, plus index.html.
// Usage: node build.mjs   (A and C are produced when their theme files are non-empty, ignoring comments)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const rd = (p) => readFileSync(join(here, p), 'utf8');
const base = rd('src/base.css'), app = rd('src/app.js');
const dirs = [
  { k: 'a', name: 'Bahi', file: 'direction-a-bahi.html', css: 'src/theme-a.css', fonts: 'family=Besley:wght@600&family=Atkinson+Hyperlegible+Next:wght@400;600&family=Atkinson+Hyperlegible+Mono:wght@400;600' },
  { k: 'b', name: 'Hallmark', file: 'direction-b-hallmark.html', css: 'src/theme-b.css', fonts: 'family=Archivo:wdth,wght@62..125,100..900&family=Red+Hat+Mono:wght@400;500;600' },
  { k: 'c', name: 'Kasauti', file: 'direction-c-kasauti.html', css: 'src/theme-c.css', fonts: 'family=Schibsted+Grotesk:wght@500;700&family=Martian+Mono:wght@400;600' }
];
const built = (d) => rd(d.css).replace(/\/\*[\s\S]*?\*\//g, '').trim().length > 0;
const nav = (cur) => dirs.map((d) => built(d)
  ? (d.k === cur ? `<span class="linkbtn" aria-current="page">${d.k.toUpperCase()} ${d.name}</span>` : `<a class="linkbtn" href="${d.file}">${d.k.toUpperCase()} ${d.name}</a>`)
  : `<span class="soon">${d.k.toUpperCase()} ${d.name}: coming next</span>`).join(' ');
const seg = (name, id, label, checked) => `<label class="seg"><input type="radio" name="${name}" id="${id}"${checked ? ' checked' : ''}><span>${label}</span></label>`;
const tog = (id, label) => `<label class="tog"><input type="checkbox" id="${id}"><span>${label}</span></label>`;
const page = (d) => `<!DOCTYPE html>
<html lang="en" data-look="${d.k}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ARGIVA admin mock, direction ${d.k.toUpperCase()} ${d.name}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${d.fonts}&display=swap">
<style>
/* The rupee sign U+20B9 is checked against the chosen fonts (Archivo, Red Hat Mono, Atkinson Hyperlegible Next and Mono, Schibsted Grotesk, Martian Mono draw it; Besley does not, but it only sets headings). This fallback covers it anyway. */
@font-face{font-family:'Rupee Fallback';src:local('Arial'),local('Helvetica'),local('Segoe UI'),local('Roboto');unicode-range:U+20B9}
:root{--rupee-fallback:'Rupee Fallback'}
${base}
${rd(d.css)}
</style></head>
<body>
<header class="strip">
<strong>ARGIVA admin mock: ${d.k.toUpperCase()} ${d.name}</strong>
<fieldset><legend>Role</legend>${seg('role', 'r-owner', 'Owner', true)}${seg('role', 'r-manager', 'Manager')}${seg('role', 'r-editor', 'Catalog Editor')}</fieldset>
${tog('t-new', 'Brand-new shop')}${tog('t-prac', 'Practice')}${tog('t-clear', 'All clear')}
<fieldset class="frame-toggle"><legend>Frame</legend>${seg('frm', 'f-phone', 'Phone', true)}${seg('frm', 'f-computer', 'Computer')}</fieldset>
<button class="linkbtn" id="go-comp" type="button">Component sheet</button><button class="linkbtn" id="go-reset" type="button">Reset sample data</button>
<span class="grow"></span><nav aria-label="Directions">${nav(d.k)} <a class="linkbtn" href="index.html">Compare</a></nav>
</header>
<div class="stage">
<div class="frame-wrap"><h2>Phone 390 x 844</h2><div class="frame frame--phone" data-frame="phone" data-practice="0"></div></div>
<div class="frame-wrap"><h2>Computer 1280 x 800</h2><div class="frame frame--computer" data-frame="computer" data-practice="0"></div></div>
</div>
<script>
${app.replace(/<\/script/g, '<\\/script')}
</script>
</body></html>`;
const made = [];
for (const d of dirs) if (built(d)) { writeFileSync(join(here, d.file), page(d)); made.push(d.file); }
const card = (d) => built(d)
  ? `<section><h2>${d.k.toUpperCase()} ${d.name}</h2><p><a href="${d.file}">Open full mock</a></p><iframe title="Direction ${d.name} phone" src="${d.file}?embed=1&frame=phone" width="420" height="900"></iframe></section>`
  : `<section><h2>${d.k.toUpperCase()} ${d.name}</h2><p>Coming next.</p></section>`;
writeFileSync(join(here, 'index.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ARGIVA admin mocks, rounds 1 and 2</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#F1F1EE;color:#17191A}h1{font-size:22px}main{display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start}section{flex:none}iframe{border:6px solid #17191A;background:#fff}a{color:#17191A}</style></head>
<body><h1>ARGIVA admin mocks, rounds 1 and 2 (sample data, made up)</h1><main>${dirs.map(card).join('')}</main></body></html>`);
console.log('built:', made.join(', '), '+ index.html');
