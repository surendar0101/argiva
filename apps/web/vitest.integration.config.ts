import { defineConfig } from 'vitest/config';
import { databaseUrl } from './e2e/databases.mjs';

// Integration tests run against a real, throwaway Postgres: E2E_POSTGRES_URL, database argiva_it_e2e.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.integration.test.ts'],
    globalSetup: ['./test/integration-database.ts'],
    // One database for every file, so files run one after another.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      APP_ENV: 'local',
      APP_BASE_URL: 'http://localhost:3000',
      // Same database as test/integration-database.ts (INTEGRATION_DATABASE).
      DATABASE_URL: databaseUrl('argiva_it_e2e'),
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_DIR: './.data/uploads',
      LOG_LEVEL: 'error',
      // Local-only test value, not a real secret.
      AUTH_SECRET: 'local-only-integration-secret-not-for-real-use',
    },
  },
});
