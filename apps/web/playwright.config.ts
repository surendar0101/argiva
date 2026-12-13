import { defineConfig, devices } from '@playwright/test';
// Needs E2E_POSTGRES_URL (databases.mjs says so if it is missing).
import { EMPTY_DATABASE, FULL_DATABASE } from './e2e/databases.mjs';
import { EMPTY_URL, FULL_URL, GOOGLE_URL, LOGS_URL } from './e2e/test-settings.mjs';

/** Specs that belong to a project of their own. */
const OWN_SERVER = ['**/empty-shop.spec.ts', '**/server-log.spec.ts'];
/**
 * Turns the one shared WhatsApp setting on and off, so it runs alone: after the device projects have
 * finished, never beside them (a shopper page would show or hide the Ask link at random).
 */
const SHARED_SETTING = '**/admin-whatsapp.spec.ts';

const server = (url: string, database: string, extra = '') => ({
  command: `node e2e/start-server.mjs ${new URL(url).port} ${database} ${extra}`.trim(),
  url: `${url}/api/ready`,
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'phone', testIgnore: [...OWN_SERVER, SHARED_SETTING], use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, baseURL: FULL_URL } },
    { name: 'desktop', testIgnore: [...OWN_SERVER, SHARED_SETTING], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, baseURL: FULL_URL } },
    { name: 'shared-setting', testMatch: SHARED_SETTING, dependencies: ['phone', 'desktop'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, baseURL: FULL_URL } },
    { name: 'empty', testMatch: '**/empty-shop.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: EMPTY_URL } },
    // Starts its own server, so that it can read what the server writes.
    { name: 'server-log', testMatch: '**/server-log.spec.ts', use: { ...devices['Desktop Chrome'], baseURL: LOGS_URL } },
  ],
  webServer: [
    server(FULL_URL, FULL_DATABASE),
    server(EMPTY_URL, EMPTY_DATABASE),
    server(GOOGLE_URL, FULL_DATABASE, 'google-stand-in'),
  ],
});
