// @vitest-environment node
import { afterEach, describe, expect, test, vi } from 'vitest';

const load = async (address: string | undefined) => {
  vi.resetModules();
  vi.stubEnv('E2E_POSTGRES_URL', address);
  return import('./databases.mjs');
};

afterEach(() => vi.unstubAllEnvs());

describe('the address of the throwaway test database server', () => {
  test('is the one given, without a trailing slash', async () => {
    const databases = await load('postgres://u:p@127.0.0.1:55433/');
    expect(databases.databaseUrl('argiva_e2e')).toBe('postgres://u:p@127.0.0.1:55433/argiva_e2e');
  });

  test.each([undefined, ''])('is never guessed when E2E_POSTGRES_URL is %j', async (address) => {
    await expect(load(address)).rejects.toThrow(/Set E2E_POSTGRES_URL/);
  });

  test.each([
    ['no port', 'postgres://u:hunter2@127.0.0.1'],
    ['a database name', 'postgres://u:hunter2@127.0.0.1:55433/argiva'],
    ['a connection option', 'postgres://u:hunter2@127.0.0.1:55433?host=db.example.com'],
    ['another protocol', 'https://u:hunter2@127.0.0.1:55433'],
    ['text that is not an address', 'hunter2'],
  ])('is refused with %s, without repeating the password', async (_what, address) => {
    const refusal = await load(address).then(
      () => '',
      (error: Error) => error.message,
    );
    expect(refusal).toMatch(/E2E_POSTGRES_URL must/);
    expect(refusal).not.toContain('hunter2');
  });
});
