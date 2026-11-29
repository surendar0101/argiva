// Rebuilds the throwaway database that the integration tests use, once per run (Vitest global setup).
import { runMigrations } from '@argiva/db/migrate';
import postgres from 'postgres';
import { assertTestDatabaseUrl } from '../e2e/database-guard';
import { databaseUrl, POSTGRES_URL } from '../e2e/databases.mjs';

export const INTEGRATION_DATABASE = 'argiva_it_e2e';
export const integrationDatabaseUrl = databaseUrl(INTEGRATION_DATABASE);

/** Drops and recreates the integration database, then applies every migration. */
export async function prepareIntegrationDatabase(): Promise<void> {
  assertTestDatabaseUrl(integrationDatabaseUrl);
  const admin = postgres(`${POSTGRES_URL}/postgres`, { max: 1, onnotice: () => {} });
  try {
    await admin`drop database if exists ${admin(INTEGRATION_DATABASE)} with (force)`;
    await admin`create database ${admin(INTEGRATION_DATABASE)}`;
  } finally {
    await admin.end();
  }
  await runMigrations(integrationDatabaseUrl);
}

export default prepareIntegrationDatabase;
