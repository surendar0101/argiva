import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { summarise } from './admin-timings.mjs';

const script = fileURLToPath(new URL('./admin-timings.mjs', import.meta.url));
const ID = '0b8f6c2e-1d34-4a9b-8c7e-2f5a9d1e4b63';

const entry = (path, latency = '0.5s', requestMethod = 'GET', status = 200) => ({
  httpRequest: { requestMethod, requestUrl: `https://shop.example${path}`, latency, status },
});

test('groups by admin page, with ids shown as [id]', () => {
  const rows = summarise([
    entry('/admin/products', '0.2s'),
    entry('/admin/products?q=ring', '0.4s'),
    entry(`/admin/products/${ID}/photos`, '1s'),
    entry('/admin/products/9c1e7a54-6f0b-4d2a-b3c8-5e4d2a1f0b97/photos', '3s'),
    entry('/admin'),
  ]);
  assert.deepEqual(rows, [
    { path: '/admin', count: 1, median: 0.5, p95: 0.5, slowest: 0.5 },
    { path: '/admin/products', count: 2, median: 0.2, p95: 0.4, slowest: 0.4 },
    { path: '/admin/products/[id]/photos', count: 2, median: 1, p95: 3, slowest: 3 },
  ]);
});

test('takes the time at the nearest rank', () => {
  // 0.01s to 1.00s, out of order: rank 50 is the median and rank 95 the 95th percentile.
  const entries = Array.from({ length: 100 }, (_, i) => entry('/admin', `${(100 - i) / 100}s`));
  assert.deepEqual(summarise(entries), [{ path: '/admin', count: 100, median: 0.5, p95: 0.95, slowest: 1 }]);
  const three = ['9.5s', '0.412s', '0.6s'].map((latency) => entry('/admin', latency));
  assert.deepEqual(summarise(three), [{ path: '/admin', count: 3, median: 0.6, p95: 9.5, slowest: 9.5 }]);
});

test('leaves out photos, other addresses, other methods and every _rsc address', () => {
  const rows = summarise([
    entry('/admin/photo-files/products/a.webp'),
    entry('/'),
    entry('/products/administrator'),
    entry('/administrator'),
    entry('/search?q=/admin'),
    entry('/admin/products', '0.1s', 'POST'),
    entry('/admin/products', '0.1s', 'HEAD'),
    entry('/admin/products?_rsc=1abc', '0.1s'),
    entry('/admin/products?q=ring&_rsc=1abc', '0.1s'),
  ]);
  assert.deepEqual(rows, []);
});

test('counts only loads that succeeded', () => {
  const failed = [302, 404, 500].map((status) => entry('/admin', '0.01s', 'GET', status));
  const noStatus = entry('/admin', '0.01s');
  delete noStatus.httpRequest.status;
  assert.deepEqual(summarise([...failed, noStatus]), []);
  assert.equal(summarise([...failed, noStatus, entry('/admin')])[0].count, 1);
});

test('skips entries with no latency or no request, and takes an empty list', () => {
  const noLatency = { httpRequest: { requestMethod: 'GET', requestUrl: 'https://shop.example/admin', status: 200 } };
  assert.deepEqual(summarise([noLatency, { textPayload: 'started' }]), []);
  assert.equal(summarise([noLatency, entry('/admin')])[0].count, 1);
  assert.deepEqual(summarise([]), []);
});

const run = (input) => spawnSync(process.execPath, [script], { input, encoding: 'utf8' });

test('prints a table of the piped log', () => {
  const { status, stdout } = run(JSON.stringify([entry('/admin', '0.412s')]));
  assert.equal(status, 0);
  assert.match(stdout, /page\s+loads\s+median\s+95th\s+slowest/);
  assert.match(stdout, /\/admin\s+1\s+0\.41s\s+0\.41s\s+0\.41s/);
});

test('says so when there are no page loads, and fails on input that is not JSON', () => {
  const empty = run('[]');
  assert.equal(empty.status, 0);
  assert.match(empty.stdout, /No admin page loads/);
  const bad = run('not json');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /--format=json/);
});
