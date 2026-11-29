import { pathToFileURL } from 'node:url';
import { ConfigError, loadDatabaseUrl } from '@argiva/config';
import { getDb, redactDatabaseError, seedDatabase } from './src/index.js';

/**
 * Adds the reference data. It needs DATABASE_URL only, like `db:migrate`: a deploy runs both
 * without the web app's settings.
 */
export async function runSeed(): Promise<void> {
  let db: ReturnType<typeof getDb> | undefined;
  try {
    db = getDb(loadDatabaseUrl());
    await seedDatabase(db);
    console.log('✓ Database seeded successfully');
  } catch (error) {
    // A missing or unusable address is explained by its message alone, which never repeats it.
    console.error('✗ Database seed failed:', error instanceof ConfigError ? error.message : redactDatabaseError(error));
    process.exitCode = 1;
  } finally {
    // A client made for a named address is ours to close; `closeDb` knows only the app's shared one.
    await (db as { $client?: { end(): Promise<void> } } | undefined)?.$client?.end();
  }
}

const scriptPath = process.argv[1];
if (scriptPath && import.meta.url === pathToFileURL(scriptPath).href) {
  await runSeed();
}
