// Makes the one page that goes on the private link: the full mock itself as index.html (no inner frames, no link to a second file).
// Usage: node build.mjs && node publish.mjs [source.html]   -> publish/index.html
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
let h = readFileSync(process.argv[2] || join(here, 'direction-hallmark.html'), 'utf8');
const once = (a, b) => { if (h.split(a).length !== 2) throw new Error('expected exactly one: ' + a); h = h.replace(a, () => b); };
once('<a class="linkbtn" href="index.html">Light and dark side by side</a>', '');
once('</title>', '</title>\n<meta name="claude:search" content="Clickable mock of a jewellery shop admin, made of sample data. Use the menu inside the phone or computer frame to open Today, Products, Prices, Approvals and Settings; the strip on top switches role, light or dark mode, Practice and network states.">');
mkdirSync(join(here, 'publish'), { recursive: true }); writeFileSync(join(here, 'publish', 'index.html'), h); console.log('publish/index.html', h.length);
