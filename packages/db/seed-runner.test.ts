import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const packageRoot = fileURLToPath(new URL('.', import.meta.url));

function runSeedRunner(env: Record<string, string>) {
  const runner = fileURLToPath(new URL('./seed-runner.ts', import.meta.url));
  const result = spawnSync(process.execPath, ['--import', 'tsx', runner], {
    cwd: packageRoot,
    encoding: 'utf8',
    timeout: 15_000,
    env: { PATH: process.env.PATH, ...env },
  });
  return { ...result, output: `${result.stdout ?? ''}\n${result.stderr ?? ''}` };
}

describe('database seed runner', () => {
  test('exposes a db:seed package command', () => {
    const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
      scripts?: Record<string, string>;
    };

    expect(manifest.scripts?.['db:seed']).toBe('tsx seed-runner.ts');
  });

  test('passes a configured database to the seed and closes the pool after a connection failure', () => {
    const runner = fileURLToPath(new URL('./seed-runner.ts', import.meta.url));
    const result = spawnSync(process.execPath, ['--import', 'tsx', runner], {
      cwd: packageRoot,
      encoding: 'utf8',
      timeout: 15_000,
      env: {
        PATH: process.env.PATH,
        APP_ENV: 'local',
        APP_BASE_URL: 'http://localhost:3000',
        DATABASE_URL: 'postgres://test:test@127.0.0.1:1/argiva',
        STORAGE_DRIVER: 'local',
        STORAGE_LOCAL_DIR: './.data/uploads',
        LOG_LEVEL: 'error',
      },
    });
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(output).toContain('ECONNREFUSED');
    expect(output).not.toContain("Cannot read properties of undefined (reading 'insert')");
  }, 20_000);

  // Like db:migrate: a deploy gives this step the database address and not the web app's settings.
  test('needs DATABASE_URL only, and gets as far as connecting', () => {
    const result = runSeedRunner({ DATABASE_URL: 'postgres://test:test@127.0.0.1:1/argiva' });

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.output).toContain('ECONNREFUSED');
    expect(result.output).not.toContain('Invalid configuration');
  }, 20_000);

  test('stops when no database is named instead of falling back to one', () => {
    const result = runSeedRunner({});

    expect(result.status).toBe(1);
    expect(result.output).toContain('DATABASE_URL: is not set');
  }, 20_000);

  test('never prints the address it was given when it cannot use it', () => {
    const result = runSeedRunner({ DATABASE_URL: 'mysql://someone:do-not-print@127.0.0.1:1/argiva' });

    expect(result.status).toBe(1);
    expect(result.output).toContain('DATABASE_URL: must start with postgres://');
    expect(result.output).not.toContain('do-not-print');
  }, 20_000);

  // CI logs are kept and widely readable; a failed query's message carries every value it was sent.
  test('prints the failed query and its code, never the values it was sending', () => {
    const result = runSeedRunner({ DATABASE_URL: 'postgres://test:do-not-print@127.0.0.1:1/argiva' });

    expect(result.status).toBe(1);
    expect(result.output).toContain('Database query failed: ');
    expect(result.output).toContain('(code ECONNREFUSED)');
    expect(result.output).not.toContain('params');
    expect(result.output).not.toContain('Chains & Pendants');
    expect(result.output).not.toContain('do-not-print');
  }, 20_000);

  test('never prints an address the database driver cannot read', () => {
    const result = runSeedRunner({ DATABASE_URL: 'postgres://test:do-not-print@[' });

    expect(result.status).toBe(1);
    expect(result.output).toContain('Database seed failed');
    expect(result.output).not.toContain('do-not-print');
  }, 20_000);
});
