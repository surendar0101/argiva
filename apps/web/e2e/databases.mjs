// Shared by the database preparation step, the test servers and the integration tests.

const NEEDED =
  'Set E2E_POSTGRES_URL to a throwaway Postgres server on this computer, with its port, ' +
  'for example postgres://postgres:throwaway_only@127.0.0.1:55433';

/**
 * The server on which the test databases are dropped and recreated. Never guessed: a default
 * would reach whatever database happens to listen there. The messages never repeat the address,
 * which carries a password.
 */
function postgresUrl(address) {
  if (!address) throw new Error(`E2E_POSTGRES_URL is not set. ${NEEDED}`);
  let parsed;
  try {
    parsed = new URL(address);
  } catch {
    parsed = undefined;
  }
  const usable =
    parsed !== undefined &&
    /^postgres(?:ql)?:$/.test(parsed.protocol) &&
    parsed.port !== '' &&
    (parsed.pathname === '' || parsed.pathname === '/') &&
    parsed.search === '' &&
    parsed.hash === '';
  if (!usable) throw new Error(`E2E_POSTGRES_URL must be a server address with a port and nothing after it. ${NEEDED}`);
  return address.replace(/\/+$/, '');
}

export const POSTGRES_URL = postgresUrl(process.env.E2E_POSTGRES_URL);

export const FULL_DATABASE = 'argiva_e2e';
export const EMPTY_DATABASE = 'argiva_empty_e2e';
/** The server-log test breaks this one on purpose, so no other server uses it. */
export const LOGS_DATABASE = 'argiva_logs_e2e';

export const databaseUrl = (name) => `${POSTGRES_URL}/${name}`;
