// Runs the production build against one test database:
// node e2e/start-server.mjs <port> <database> [google-stand-in]
import { cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { databaseUrl } from './databases.mjs';
import { E2E_AUTH_SECRET, E2E_GOOGLE } from './test-settings.mjs';

const [port, database, extra] = process.argv.slice(2);

if (!port || !database?.endsWith('_e2e') || (extra !== undefined && extra !== 'google-stand-in')) {
  console.error('usage: node e2e/start-server.mjs <port> <database ending in _e2e> [google-stand-in]');
  process.exit(2);
}

// Only what is set below: nothing from the shell may switch Google sign-in on or off.
for (const name of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'TRUSTED_PROXY_RANGES']) delete process.env[name];

Object.assign(process.env, {
  APP_ENV: 'local',
  APP_BASE_URL: `http://127.0.0.1:${port}`,
  DATABASE_URL: databaseUrl(database),
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_DIR: './.data/uploads',
  // Local-only test value, not a real secret.
  AUTH_SECRET: E2E_AUTH_SECRET,
  ...(extra ? { GOOGLE_CLIENT_ID: E2E_GOOGLE.clientId, GOOGLE_CLIENT_SECRET: E2E_GOOGLE.clientSecret } : {}),
  PORT: port,
  HOSTNAME: '127.0.0.1',
});

// Next's standalone output leaves out `public` (the Dockerfile copies it), so copy it here too, or the
// shop's pictures would not be served.
cpSync(fileURLToPath(new URL('../public', import.meta.url)), fileURLToPath(new URL('../.next/standalone/apps/web/public', import.meta.url)), { recursive: true });

// The same for the built scripts and styles, so the browser tests see the page as a shopper does.
cpSync(fileURLToPath(new URL('../.next/static', import.meta.url)), fileURLToPath(new URL('../.next/standalone/apps/web/.next/static', import.meta.url)), { recursive: true });

await import(fileURLToPath(new URL('../.next/standalone/apps/web/server.js', import.meta.url)));
