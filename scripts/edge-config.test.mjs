import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const file = readFileSync(new URL('../apps/edge/wrangler.jsonc', import.meta.url), 'utf8');
// Comments only ever start a line or follow a value here, never sit inside an address.
const config = JSON.parse(file.replace(/(^|\s)\/\/.*$/gm, '$1'));

test('staging shows the shop', () => {
  assert.equal(config.env.staging.vars.SITE_MODE, 'open');
});

test('production stays closed while its shop address is a placeholder', () => {
  const { SITE_MODE, ORIGIN_URL } = config.env.production.vars;
  if (ORIGIN_URL.includes('REPLACE')) assert.equal(SITE_MODE, 'closed');
});

test('the coming-soon page has its contact links in production', () => {
  const { INSTAGRAM_URL, SUPPORT_EMAIL } = config.env.production.vars;
  assert.match(INSTAGRAM_URL, /^https:\/\/www\.instagram\.com\//);
  assert.match(SUPPORT_EMAIL, /^support@/);
});
