// Inlines src/base.css + src/theme-hallmark.css + src/r3.css + src/r3b.css + src/r4.css + src/r5.css + src/app.js (with r3.js, r3b.js, r4.js and r5.js, r6.js, r7.js, r6.css and r7.css) into one self-contained HTML (light and dark modes in the same file), plus index.html.
// Usage: node build.mjs   -> direction-hallmark.html + index.html. The old A, B and C looks and their builds live in src/archive/.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const rd = (p) => readFileSync(join(here, p), 'utf8');
const base = rd('src/base.css'), r3css = rd('src/r3.css'), r3js = rd('src/r3.js'), r3bcss = rd('src/r3b.css'), r3bjs = rd('src/r3b.js'), r4css = rd('src/r4.css'), r4js = rd('src/r4.js'), r5css = rd('src/r5.css'), r5js = rd('src/r5.js'), r6css = rd('src/r6.css'), r6js = rd('src/r6.js'), r7css = rd('src/r7.css'), r7js = rd('src/r7.js'), theme = rd('src/theme-hallmark.css');
const app = rd('src/app.js').replace('/*__R3__*/', () => r3js + '\n' + r3bjs + '\n' + r4js + '\n' + r5js + '\n' + r6js + '\n' + r7js);
const d = { k: 'h', name: 'Hallmark', file: 'direction-hallmark.html',
  // Schibsted Grotesk + Martian Mono. Google serves a latin-ext subset too (it holds U+20B9, the rupee sign), picked by unicode-range.
  fonts: 'family=Schibsted+Grotesk:wght@400..800&family=Martian+Mono:wdth,wght@75..112.5,400..600' };
// Runs first in <head>, before any stylesheet, so the page never flashes the wrong mode.
const modeScript = `(function(){
var d=document.documentElement,K='argiva.admin.mode',mq=window.matchMedia('(prefers-color-scheme: dark)');
var ok=function(v){return v==='light'||v==='dark'||v==='system'};
var get=function(){try{return localStorage.getItem(K)}catch(e){return null}};
var put=function(v){try{localStorage.setItem(K,v)}catch(e){}};
var sp=new URLSearchParams(location.search),q=sp.get('mode'),embed=!!sp.get('embed');
var pref=ok(q)?q:ok(get())?get():'system';
if(ok(q)&&!embed)put(q); /* embedded copies (index.html) never overwrite the saved choice */
var meta=document.createElement('meta');meta.name='theme-color';document.head.appendChild(meta);
var resolve=function(p){return p==='system'?(mq.matches?'dark':'light'):p};
var apply=function(p){var m=resolve(p);d.setAttribute('data-mode-pref',p);d.setAttribute('data-mode',m);meta.content=m==='dark'?'#1C1F1E':'#FFFFFF'};
var quiet=function(fn){d.setAttribute('data-mode-switching','');fn();requestAnimationFrame(function(){requestAnimationFrame(function(){d.removeAttribute('data-mode-switching')})})};
window.__setMode=function(p){if(!ok(p))return;quiet(function(){apply(p)});if(!embed)put(p)};
var onChange=function(){if(d.getAttribute('data-mode-pref')==='system')quiet(function(){apply('system')})};
if(mq.addEventListener)mq.addEventListener('change',onChange);else if(mq.addListener)mq.addListener(onChange);
apply(pref);
})();`;
const seg = (name, id, label, checked, icon) => `<label class="seg"><input type="radio" name="${name}" id="${id}"${checked ? ' checked' : ''}><span>${icon || ''}${label}</span></label>`;
const tog = (id, label) => `<label class="tog"><input type="checkbox" id="${id}"><span>${label}</span></label>`;
// The three mode icons are painted by app.js from its icon map; placeholders are filled at start-up.
const mi = (n) => `<i data-ico="${n}"></i>`;
const page = `<!DOCTYPE html>
<html lang="en" data-look="${d.k}">
<head><meta charset="utf-8">
<script>${modeScript}</script>
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">
<title>ARGIVA admin mock, ${d.name} (light and dark)</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${d.fonts}&display=swap">
<style>
/* Fallback used only if Schibsted Grotesk or Martian Mono fail to load: it makes sure the rupee sign U+20B9 still draws. */
@font-face{font-family:'Rupee Fallback';src:local('Arial'),local('Helvetica'),local('Segoe UI'),local('Roboto');unicode-range:U+20B9}
${base}
${theme}
${r3css}
${r3bcss}
${r4css}
${r5css}
${r6css}
${r7css}
</style></head>
<body>
<header class="strip">
<strong>ARGIVA admin mock: ${d.name}</strong>
<fieldset><legend>Mode</legend>${seg('mode', 'm-light', 'Light', false, mi('mode-light'))}${seg('mode', 'm-dark', 'Dark', false, mi('mode-dark'))}${seg('mode', 'm-system', 'System', true, mi('mode-system'))}</fieldset>
<fieldset><legend>Role</legend>${seg('role', 'r-owner', 'Owner', true)}${seg('role', 'r-manager', 'Manager')}${seg('role', 'r-editor', 'Catalog Editor')}</fieldset>
${tog('t-new', 'Brand-new shop')}${tog('t-prac', 'Practice')}${tog('t-clear', 'All clear')}${tog('t-future', 'Show future: Scan slot')}
<fieldset><legend>Add flow</legend>${seg('flow', 'o-1', 'Option 1', true)}${seg('flow', 'o-2', 'Option 2')}</fieldset>
<fieldset><legend>Network</legend>${seg('net', 'n-online', 'Online', true)}${seg('net', 'n-slow', 'Slow')}${seg('net', 'n-offline', 'Offline')}</fieldset>
${tog('t-load', 'Show loading')}
<details class="statesmenu"><summary>States</summary><div class="spanel" role="group" aria-label="Round 3 states"><p class="sp-h">Autosave and network</p>
<button type="button" data-state="fail">Autosave fails next</button><button type="button" data-state="signout">Sign-in ends now</button><button type="button" data-state="ravi">Ravi edits this now</button>
<p class="sp-h">Conflict sheets</p><button type="button" data-state="conf-text">Conflict: text</button><button type="button" data-state="conf-price">Conflict: price</button><button type="button" data-state="conf-arch">Archived meanwhile</button>
<p class="sp-h">Product page</p><button type="button" data-state="photos">Photos: uploading, refused, waiting</button><button type="button" data-state="pieces">Pieces table</button><button type="button" data-state="newdraft">New draft with no stock</button><button type="button" data-state="noph">Product with no photos</button>
<p class="sp-h">Errors and empty</p><button type="button" data-state="priceerr">Price section will not load</button><button type="button" data-state="notfound">Product not found</button><button type="button" data-state="nocats">No categories</button><button type="button" data-state="nosilver">No silver types</button><button type="button" data-state="nolists">No size lists</button><button type="button" data-state="catoff">Category switched off (Copy)</button>
<p class="sp-h">&nbsp;</p><button type="button" data-state="clear">Clear all Round 3 states</button></div></details><details class="statesmenu r4menu"><summary>Round 4</summary><div class="spanel" role="group" aria-label="Round 4 states"><p class="sp-h">List size</p>
<button type="button" data-r4state="size12">12 products</button><button type="button" data-r4state="size151">151 products (default)</button><button type="button" data-r4state="size240">240 products</button><button type="button" data-r4state="size1200">1,200 products</button>
<p class="sp-h">Prices</p><button type="button" data-r4state="gst">GST on or off</button><button type="button" data-r4state="stale12">12 prices out of date</button><button type="button" data-r4state="ravi">Ravi changed a price meanwhile</button><button type="button" data-r4state="asha">Asha changed the rate meanwhile</button><button type="button" data-r4state="batch">Ravi sent a batch</button><button type="button" data-r4state="big">More than 200 rows</button>
<p class="sp-h">Offers and dates</p><button type="button" data-r4state="d14">Today is 14 Dec</button><button type="button" data-r4state="d25">Today is 25 Dec</button><button type="button" data-r4state="d33">Today is 2 Jan</button>
<p class="sp-h">Errors and loading</p><button type="button" data-r4state="listfail">List fails to load</button><button type="button" data-r4state="morefail">Show more fails once</button><button type="button" data-r4state="skel">List skeleton</button><button type="button" data-r4state="counts">Chip counts loading</button><button type="button" data-r4state="revfail">Review fails to load</button></div></details><details class="statesmenu r5menu"><summary>Round 5</summary><div class="spanel" role="group" aria-label="Round 5 states"><p class="sp-h">Today and approvals</p>
<button type="button" data-r5state="tile">A Today row fails</button><button type="button" data-r5state="gs">Getting started 3 of 5</button><button type="button" data-r5state="apfail">Approvals fail to load</button><button type="button" data-r5state="stale">Asha changed the price meanwhile</button><button type="button" data-r5state="invalid">Request no longer valid</button><button type="button" data-r5state="ravioff">Ravi switched off</button>
<p class="sp-h">Hidden slots</p><button type="button" data-r5state="future">Show future: Orders and Add category</button><p class="sp-h">Set-up screens</p><button type="button" data-r5state="scrfail">Set-up screens fail to load</button><button type="button" data-r5state="typeclash">Silver type saved by someone else</button><button type="button" data-r5state="listclash">List saved by someone else</button><button type="button" data-r5state="roleclash">Role changed meanwhile</button><button type="button" data-r5state="setclash">Settings saved elsewhere</button><button type="button" data-r5state="refused">Open a page this role cannot use</button></div></details><details class="r6menu"><summary>Round 6</summary><div class="spanel" role="group" aria-label="Round 6 states"><p class="sp-h">Preview</p><button type="button" data-r6state="archived">Archived meanwhile</button><button type="button" data-r6state="published">Published meanwhile</button><button type="button" data-r6state="approve">Asha approves the waiting price</button><button type="button" data-r6state="sendback">Waiting price sent back</button><button type="button" data-r6state="fail">Preview fails to load</button><button type="button" data-r6state="slow">Slow load</button><button type="button" data-r6state="savefail">Save fails</button><button type="button" data-r6state="signout">Signed out</button><button type="button" data-r6state="notfound">Not found</button><button type="button" data-r6state="nolive">No live neighbours</button><button type="button" data-r6state="sample">Sample photo only</button></div></details><details class="statesmenu r7menu"><summary>Round 7</summary><div class="spanel" role="group" aria-label="Round 7 states"><p class="sp-h">Sign in</p><button type="button" data-r7state="out">Start signed out</button><button type="button" data-r7state="welcome">Welcome back (remembered)</button><button type="button" data-r7state="kiran">New person: Kiran</button><button type="button" data-r7state="half">Set-up left halfway</button><button type="button" data-r7state="google">Google on/off</button><button type="button" data-r7state="edcode">Editors need a code on/off (D1)</button><p class="sp-h">Problems</p><button type="button" data-r7state="wrong">Wrong password</button><button type="button" data-r7state="locked">Locked</button><button type="button" data-r7state="fast">Too fast</button><button type="button" data-r7state="used">Code used already</button><button type="button" data-r7state="codewait">Code step: 15 minutes pass</button><button type="button" data-r7state="tempold">Temporary password run out</button><button type="button" data-r7state="gfail">Google failed</button><button type="button" data-r7state="server">Server problem</button><p class="sp-h">Inside the admin</p><button type="button" data-r7state="idle">60 minutes idle</button><button type="button" data-r7state="ten">10 minutes left</button><button type="button" data-r7state="over">8 hours over</button><button type="button" data-r7state="tab">Signed out in another tab</button><button type="button" data-r7state="elsewhere">Signed out elsewhere</button><button type="button" data-r7state="role">Role changed meanwhile</button><button type="button" data-r7state="ravi10">10 wrong passwords for Ravi</button><button type="button" data-r7state="age">16 minutes pass</button><button type="button" data-r7state="d2">Fresh code on/off (D2)</button></div></details><span id="state-note" role="status" class="sp-note"></span>
<fieldset class="frame-toggle"><legend>Frame</legend>${seg('frm', 'f-phone', 'Phone', true)}${seg('frm', 'f-computer', 'Computer')}</fieldset>
<button class="linkbtn" id="go-comp" type="button">Component sheet</button><button class="linkbtn" id="go-cmp" type="button">Compare</button><button class="linkbtn" id="go-reset" type="button">Reset sample data</button>
<span class="grow"></span><a class="linkbtn" href="index.html">Light and dark side by side</a>
</header>
<div class="stage">
<div class="frame-wrap"><h2>Phone 390 x 844</h2><div class="frame frame--phone" data-frame="phone" data-practice="0"></div></div>
<div class="frame-wrap"><h2>Computer 1280 x 800</h2><div class="frame frame--computer" data-frame="computer" data-practice="0"></div></div>
</div>
<script>
${app.replace(/<\/script/g, '<\\/script')}
</script>
</body></html>`;
writeFileSync(join(here, d.file), page);

// index.html: light and dark side by side (phone and computer), plus the link to the one look.
const SC = 0.62; // iframe scale
const ifr = (mode, frame) => {
  const w = frame === 'phone' ? 440 : 1360, h = frame === 'phone' ? 900 : 880;
  return `<div class="slot" style="width:${Math.round(w * SC)}px;height:${Math.round(h * SC)}px"><iframe title="${mode} ${frame}" src="${d.file}?embed=1&mode=${mode}&frame=${frame}" width="${w}" height="${h}" style="transform:scale(${SC})"></iframe></div>`;
};
const row = (mode) => `<section><h2>${mode === 'light' ? 'Light' : 'Dark'}</h2><div class="pair">${ifr(mode, 'phone')}${ifr(mode, 'computer')}</div></section>`;
writeFileSync(join(here, 'index.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ARGIVA admin mock, Hallmark light and dark</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#F1F1EE;color:#17191A}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:16px 0 6px}p{margin:0 0 8px}a{color:#17191A;font-weight:600}.pair{display:flex;gap:24px;align-items:flex-start}.slot{flex:none;overflow:hidden;border:2px solid #17191A;background:#fff}iframe{border:0;transform-origin:0 0;display:block}</style></head>
<body><h1>ARGIVA admin mock: Hallmark, light and dark (sample data, made up)</h1>
<p>One look, two modes. Same layout, sizes and words; only the colours change. <a href="${d.file}">Open the full mock</a> (it has a Light / Dark / System switch, roles, Practice and a component sheet). Next to it: <a href="look-spec.md">the look spec</a>.</p>
${row('light')}${row('dark')}</body></html>`);
console.log('built:', d.file, '+ index.html');
