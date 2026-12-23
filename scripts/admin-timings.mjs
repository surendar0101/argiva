#!/usr/bin/env node
// Admin page speed from Cloud Run's request log. Reads the JSON of `gcloud logging read` on stdin:
//   gcloud logging read '<filter>' --format=json | node scripts/admin-timings.mjs
// The full command is in docs/runbook.md.
import { fileURLToPath } from 'node:url';
import { text } from 'node:stream/consumers';

const ID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi;

/** The admin page a log entry loaded, or null if it is not a successful full load of one. */
function pageOf({ requestMethod, requestUrl, status } = {}) {
  if (status !== 200 || requestMethod !== 'GET' || !requestUrl || requestUrl.includes('_rsc')) return null;
  const { pathname } = new URL(requestUrl);
  if (!/^\/admin(\/|$)/.test(pathname) || pathname.startsWith('/admin/photo-files/')) return null;
  return pathname.replace(ID, '[id]');
}

// Nearest rank: the time at position ceil(percent of count) in the sorted list; no averaging.
const percentile = (sorted, percent) => sorted[Math.ceil((percent * sorted.length) / 100) - 1];

/** One row per admin page, times in seconds. */
export function summarise(entries) {
  const times = new Map();
  for (const { httpRequest } of entries) {
    const path = pageOf(httpRequest);
    const seconds = Number.parseFloat(httpRequest?.latency);
    if (!path || !Number.isFinite(seconds)) continue;
    if (!times.has(path)) times.set(path, []);
    times.get(path).push(seconds);
  }
  return [...times.keys()].sort().map((path) => {
    const sorted = times.get(path).sort((a, b) => a - b);
    return {
      path,
      count: sorted.length,
      median: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      slowest: sorted.at(-1),
    };
  });
}

function table(rows) {
  const cells = [
    ['page', 'loads', 'median', '95th', 'slowest'],
    ...rows.map((row) => [
      row.path,
      String(row.count),
      ...[row.median, row.p95, row.slowest].map((seconds) => `${seconds.toFixed(2)}s`),
    ]),
  ];
  const widths = cells[0].map((_, column) => Math.max(...cells.map((line) => line[column].length)));
  return cells
    .map((line) => line.map((cell, i) => (i ? cell.padStart(widths[i]) : cell.padEnd(widths[i]))).join('  '))
    .join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let entries;
  try {
    entries = JSON.parse(await text(process.stdin));
  } catch {
    console.error('Could not read the input. Pipe in: gcloud logging read ... --format=json');
    process.exit(1);
  }
  const rows = summarise(entries);
  console.log(rows.length ? table(rows) : 'No admin page loads in this log.');
}
