import { type AppConfig, ConfigError, getConfig, requireAuthConfig } from '@argiva/config';
import { redactDatabaseError } from '@argiva/db/redact';

/** Stops the server at start-up when settings are invalid, including a missing sign-in secret. */
export function validateConfigOrExit(load: () => AppConfig = getConfig): void {
  try {
    requireAuthConfig(load());
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

/** Marks a console method that already redacts. On `globalThis` terms, for every copy of this module. */
const REDACTS = Symbol.for('argiva.redactsDatabaseValues');

/**
 * Passes everything written with console.error and console.warn through the database redactor, so
 * that a failed query is logged without its values. That is every way this server logs an error:
 * its own code, the sign-in library, and Next.js (page, action and route errors, and errors nobody
 * caught). `register` calls this before the first request; calling it again changes nothing.
 */
export function redactServerLogs(target: Pick<Console, 'error' | 'warn'> = console): void {
  for (const method of ['error', 'warn'] as const) {
    const write = target[method] as Console['error'] & { [REDACTS]?: true };
    if (write[REDACTS]) continue;
    const redacting = (...values: unknown[]) => write.apply(target, values.map(redactDatabaseError));
    target[method] = Object.assign(redacting, { [REDACTS]: true as const });
  }
}
