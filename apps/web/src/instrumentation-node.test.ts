// @vitest-environment node
import { ConfigError, loadConfig, type AppConfig } from '@argiva/config';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { register } from './instrumentation';
import { redactServerLogs, validateConfigOrExit } from './instrumentation-node';

const base = {
  APP_ENV: 'local',
  APP_BASE_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgres://test:test@localhost:5432/argiva',
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_DIR: './.data/uploads',
};

describe('validateConfigOrExit (server start-up check)', () => {
  afterEach(() => vi.restoreAllMocks());

  function startWith(load: () => AppConfig) {
    // The real process.exit never returns; stand in with a throw so the code after it cannot run.
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exited');
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let exited = false;
    try {
      validateConfigOrExit(load);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'exited') throw error;
      exited = true;
    }
    expect(exited).toBe(exit.mock.calls.length > 0);
    return { exit, log };
  }

  it('stops the server when the sign-in secret is missing', () => {
    const { exit, log } = startWith(() => loadConfig(base));
    expect(exit).toHaveBeenCalledWith(1);
    expect(String(log.mock.calls[0]?.[0])).toContain('AUTH_SECRET');
  });

  it('stops the server on any other configuration problem', () => {
    const { exit } = startWith(() => {
      throw new ConfigError(['APP_ENV: required']);
    });
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('starts when the configuration is complete', () => {
    const { exit } = startWith(() => loadConfig({ ...base, AUTH_SECRET: 'local-only-test-secret-0123456789abcdef' }));
    expect(exit).not.toHaveBeenCalled();
  });
});

const failedQuery = () =>
  new DrizzleQueryError('select * from "sessions" where "token" = $1', ['secret-session-token'], new Error('down'));

describe('redactServerLogs (what reaches the server log)', () => {
  const sinks = () => ({ error: vi.fn(), warn: vi.fn() });

  it.each(['error', 'warn'] as const)('takes query parameters out of everything written with console.%s', (method) => {
    const written = sinks();
    const target = { ...written };
    redactServerLogs(target);
    const error = failedQuery();
    target[method]('it failed', error, { nested: [error] }, error.message);

    const [first, second, third, fourth] = written[method].mock.calls[0] as [string, Error, { nested: Error[] }, string];
    expect(first).toBe('it failed');
    for (const message of [second.message, third.nested[0]!.message, fourth]) {
      expect(message).toContain('Database query failed: select * from "sessions"');
      expect(message).not.toContain('secret-session-token');
    }
    expect(second).not.toHaveProperty('params');
  });

  it('wraps once however often it is called', () => {
    const target = sinks();
    redactServerLogs(target);
    const { error, warn } = target;
    redactServerLogs(target);

    expect(target.error).toBe(error);
    expect(target.warn).toBe(warn);
  });

  it('is in place once the server has registered its instrumentation', async () => {
    const { error, warn } = console;
    const written = vi.fn();
    console.error = written;
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    for (const [name, value] of Object.entries({ ...base, AUTH_SECRET: 'local-only-test-secret-0123456789abcdef' })) {
      vi.stubEnv(name, value);
    }
    try {
      await register();
      console.error(failedQuery());
      expect((written.mock.calls[0]![0] as Error).message).toContain('Database query failed:');
    } finally {
      console.error = error;
      console.warn = warn;
      vi.unstubAllEnvs();
    }
  });
});
