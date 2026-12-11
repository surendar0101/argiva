// Draws the picture shown when a link to the shop is shared: the night sky, the moon and the wordmark.
// Brand art only: the live site sends it, and the live site never shows a drawn or sample piece.
// Run from apps/web: node scripts/share-image.mjs
// Colours match the Chandni look's sky and moon tokens; this file is a one-off build tool, not shop code.
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const WIDTH = 1200;
const HEIGHT = 630;
const output = fileURLToPath(new URL('../public/images/shop/share.jpg', import.meta.url));

const sky = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0e1538"/><stop offset="0.55" stop-color="#1d2a66"/><stop offset="1" stop-color="#4a5aa6"/>
    </linearGradient>
    <radialGradient id="moon" cx="0.4" cy="0.35" r="0.75">
      <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#94a2d4"/>
    </radialGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#94a2d4" stop-opacity="0.45"/><stop offset="1" stop-color="#94a2d4" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#sky)"/>
  <circle cx="930" cy="190" r="230" fill="url(#glow)"/>
  <circle cx="930" cy="190" r="110" fill="url(#moon)"/>
  <text x="80" y="300" font-family="Georgia, serif" font-size="96" letter-spacing="14" fill="#f1f4ff">ARGIVA</text>
  <text x="84" y="360" font-family="Georgia, serif" font-size="30" fill="#aab4e0">Generations of Silver.</text>
</svg>`);

await sharp(sky)
  .jpeg({ quality: 82, mozjpeg: true })
  .toFile(output);
console.log('Wrote public/images/shop/share.jpg');
