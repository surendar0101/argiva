import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig, loadDatabaseUrl, requireAuthConfig } from './index';

const valid = {
  APP_ENV: 'local',
  APP_BASE_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgres://argiva:secret-pw@localhost:5432/argiva',
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_DIR: './.data/uploads',
};

function problemsOf(env: Record<string, string | undefined>): string[] {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  throw new Error('expected ConfigError');
}

describe('loadConfig', () => {
  it('returns typed config with defaults', () => {
    expect(loadConfig(valid)).toEqual({
      appEnv: 'local',
      baseUrl: 'http://localhost:3000',
      version: 'dev',
      logLevel: 'info',
      databaseUrl: valid.DATABASE_URL,
      storage: { driver: 'local', localDir: './.data/uploads' },
      defaultThemeId: 'quiet-luxury',
      shopLookId: 'chandni',
      trustedProxyRanges: [],
    });
  });

  it('uses SHOP_LOOK_ID for the shop look and refuses unknown looks', () => {
    expect(loadConfig({ ...valid, SHOP_LOOK_ID: 'warm-craft' }).shopLookId).toBe('warm-craft');
    expect(problemsOf({ ...valid, SHOP_LOOK_ID: 'nope' }).join('\n')).toContain('SHOP_LOOK_ID');
  });

  it('includes an optional configured Instagram URL', () => {
    expect(loadConfig({ ...valid, INSTAGRAM_URL: 'https://www.instagram.com/argiva_silvers/' }).instagramUrl).toBe(
      'https://www.instagram.com/argiva_silvers/',
    );
  });

  it('rejects an invalid optional Instagram URL', () => {
    expect(problemsOf({ ...valid, INSTAGRAM_URL: 'not-a-url' })).toEqual([
      'INSTAGRAM_URL: Invalid URL',
    ]);
  });

  it('lists every problem at once, by variable name', () => {
    const problems = problemsOf({});
    for (const name of ['APP_ENV', 'APP_BASE_URL', 'DATABASE_URL', 'STORAGE_DRIVER']) {
      expect(problems.some((p) => p.startsWith(`${name}:`))).toBe(true);
    }
  });

  it('treats empty strings as missing', () => {
    expect(problemsOf({ ...valid, DATABASE_URL: '  ' }).some((p) => p.startsWith('DATABASE_URL:'))).toBe(true);
  });

  it('rejects a non-postgres database URL', () => {
    expect(problemsOf({ ...valid, DATABASE_URL: 'mysql://x@y/z' })).toEqual([
      'DATABASE_URL: must start with postgres:// or postgresql://',
    ]);
  });

  it('requires https outside local', () => {
    expect(problemsOf({ ...valid, APP_ENV: 'staging' })).toEqual(['APP_BASE_URL: must use https outside local']);
  });

  it('requires the local directory for local storage', () => {
    expect(problemsOf({ ...valid, STORAGE_LOCAL_DIR: undefined })).toEqual([
      'STORAGE_LOCAL_DIR: required when STORAGE_DRIVER=local',
    ]);
  });

  it('requires all R2 settings for r2 storage', () => {
    const problems = problemsOf({ ...valid, STORAGE_DRIVER: 'r2' });
    expect(problems).toEqual([
      'R2_ACCOUNT_ID: required when STORAGE_DRIVER=r2',
      'R2_BUCKET: required when STORAGE_DRIVER=r2',
      'R2_ACCESS_KEY_ID: required when STORAGE_DRIVER=r2',
      'R2_SECRET_ACCESS_KEY: required when STORAGE_DRIVER=r2',
    ]);
  });

  it('checks the R2 account id and bucket name, which go into the storage address', () => {
    const r2 = {
      ...valid,
      STORAGE_DRIVER: 'r2',
      R2_ACCOUNT_ID: 'a'.repeat(32),
      R2_BUCKET: 'argiva-photos',
      R2_ACCESS_KEY_ID: 'key',
      R2_SECRET_ACCESS_KEY: 'secret-value',
    };
    expect(loadConfig(r2).storage).toMatchObject({ driver: 'r2', bucket: 'argiva-photos' });
    expect(problemsOf({ ...r2, R2_ACCOUNT_ID: 'A'.repeat(32) })).toEqual([expect.stringMatching(/^R2_ACCOUNT_ID: must be the 32-character/)]);
    expect(problemsOf({ ...r2, R2_ACCOUNT_ID: 'abc' })).toHaveLength(1);
    for (const bucket of ['Argiva-Photos', 'ab', '-abc', 'abc-', 'a_b_c', 'x'.repeat(64), 'a.b.c']) {
      expect(problemsOf({ ...r2, R2_BUCKET: bucket }), bucket).toEqual([expect.stringMatching(/^R2_BUCKET: must be 3 to 63/)]);
    }
    expect(loadConfig({ ...r2, R2_BUCKET: 'x'.repeat(63) }).storage).toMatchObject({ driver: 'r2' });
  });

  it('rejects an unknown theme id', () => {
    expect(problemsOf({ ...valid, DEFAULT_THEME_ID: 'neon-pink' })).toEqual([
      'DEFAULT_THEME_ID: must be a registered theme id',
    ]);
  });

  it('never puts secret values in the error message', () => {
    try {
      loadConfig({ ...valid, APP_ENV: 'nope' });
    } catch (error) {
      expect(String(error)).not.toContain('secret-pw');
      return;
    }
    throw new Error('expected ConfigError');
  });

  describe('sign-in settings', () => {
    const secret = 'local-only-test-secret-0123456789abcdef';

    it('allows sign-in settings to be absent (migrate and seed do not need them)', () => {
      expect(loadConfig(valid).auth).toBeUndefined();
    });

    it('reads the sign-in secret', () => {
      expect(loadConfig({ ...valid, AUTH_SECRET: secret }).auth).toEqual({ secret });
    });

    it('refuses a sign-in secret shorter than 32 characters without echoing it', () => {
      const problems = problemsOf({ ...valid, AUTH_SECRET: 'short-secret-value' });
      expect(problems).toEqual(['AUTH_SECRET: must be at least 32 characters']);
      expect(problems.join()).not.toContain('short-secret-value');
    });

    it('reads Google credentials when both are set', () => {
      expect(
        loadConfig({ ...valid, AUTH_SECRET: secret, GOOGLE_CLIENT_ID: 'id.local', GOOGLE_CLIENT_SECRET: 'not-real' }).auth,
      ).toEqual({ secret, google: { clientId: 'id.local', clientSecret: 'not-real' } });
    });

    it.each([
      ['GOOGLE_CLIENT_ID', { GOOGLE_CLIENT_ID: 'id.local' }, 'GOOGLE_CLIENT_SECRET'],
      ['GOOGLE_CLIENT_SECRET', { GOOGLE_CLIENT_SECRET: 'not-real' }, 'GOOGLE_CLIENT_ID'],
    ])('refuses %s without its partner', (_name, extra, missing) => {
      expect(problemsOf({ ...valid, AUTH_SECRET: secret, ...extra })).toEqual([
        `${missing}: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together`,
      ]);
    });

    it('refuses Google credentials without a sign-in secret', () => {
      expect(problemsOf({ ...valid, GOOGLE_CLIENT_ID: 'id.local', GOOGLE_CLIENT_SECRET: 'not-real' })).toEqual([
        'AUTH_SECRET: required when Google sign-in is configured',
      ]);
    });

    it('requireAuthConfig returns the settings or throws a ConfigError naming AUTH_SECRET', () => {
      expect(requireAuthConfig(loadConfig({ ...valid, AUTH_SECRET: secret }))).toEqual({ secret });
      expect(() => requireAuthConfig(loadConfig(valid))).toThrow(ConfigError);
      expect(() => requireAuthConfig(loadConfig(valid))).toThrow(/AUTH_SECRET: required/);
    });
  });

  describe('sign-in secret outside local', () => {
    const https = { ...valid, APP_BASE_URL: 'https://staging.example.test' };

    it.each(['staging', 'production'])('refuses a local-only secret when APP_ENV=%s', (appEnv) => {
      expect(problemsOf({ ...https, APP_ENV: appEnv, AUTH_SECRET: 'local-only-example-secret-change-me-0123456789' })).toEqual([
        'AUTH_SECRET: a local-only example secret cannot be used outside local',
      ]);
    });

    it('accepts a local-only secret locally and a real one elsewhere', () => {
      expect(loadConfig({ ...valid, AUTH_SECRET: 'local-only-example-secret-change-me-0123456789' }).auth).toBeDefined();
      expect(
        loadConfig({ ...https, APP_ENV: 'production', AUTH_SECRET: 'q7Vd9w2LkP0sX4mZ8rT1yB6nC3hJ5gF0aE' }).auth,
      ).toBeDefined();
    });
  });

  describe('edge shared secret', () => {
    const edge = 'e'.repeat(32);
    const https = { ...valid, APP_BASE_URL: 'https://staging.example.test' };

    it('has no edgeSecret key when not set', () => {
      expect('edgeSecret' in loadConfig(valid)).toBe(false);
    });

    it('reads a 32-character value', () => {
      expect(loadConfig({ ...valid, EDGE_SHARED_SECRET: edge }).edgeSecret).toBe(edge);
    });

    it('refuses a 31-character value, naming the setting', () => {
      expect(problemsOf({ ...valid, EDGE_SHARED_SECRET: 'e'.repeat(31) })).toEqual([
        'EDGE_SHARED_SECRET: must be at least 32 characters',
      ]);
    });

    it('treats an empty value as not set', () => {
      expect('edgeSecret' in loadConfig({ ...valid, EDGE_SHARED_SECRET: '' })).toBe(false);
    });

    it.each(['staging', 'production'])('refuses a local-only value when APP_ENV=%s', (appEnv) => {
      expect(
        problemsOf({ ...https, APP_ENV: appEnv, EDGE_SHARED_SECRET: 'local-only-edge-secret-0123456789abcdef' }),
      ).toEqual(['EDGE_SHARED_SECRET: a local-only example secret cannot be used outside local']);
    });

    it('accepts a local-only value locally', () => {
      expect(loadConfig({ ...valid, EDGE_SHARED_SECRET: 'local-only-edge-secret-0123456789abcdef' }).edgeSecret).toBeDefined();
    });
  });

  describe('trusted proxy ranges', () => {
    it('reads comma-separated IPv4 and IPv6 ranges, trimming spaces', () => {
      expect(loadConfig({ ...valid, TRUSTED_PROXY_RANGES: '203.0.113.0/24, 2001:db8::/32' }).trustedProxyRanges).toEqual([
        '203.0.113.0/24',
        '2001:db8::/32',
      ]);
    });

    // The deploy workflow's settings check is tested against the same list.
    const cases = JSON.parse(
      readFileSync(new URL('../../../scripts/proxy-range-cases.json', import.meta.url), 'utf8'),
    ) as { valid: string[]; invalid: string[] };

    it.each(cases.valid)('accepts %j', (value) => {
      expect(() => loadConfig({ ...valid, TRUSTED_PROXY_RANGES: value })).not.toThrow();
    });

    it.each(cases.invalid)('refuses %j', (value) => {
      expect(problemsOf({ ...valid, TRUSTED_PROXY_RANGES: value })).toEqual([
        'TRUSTED_PROXY_RANGES: must be comma-separated CIDR ranges such as 203.0.113.0/24',
      ]);
    });
  });
});

// The deploy workflow's settings check is tested against the same list, so the two cannot drift.
describe('deployment settings shared with the deploy check', () => {
  const cases = JSON.parse(
    readFileSync(new URL('../../../scripts/deploy-setting-cases.json', import.meta.url), 'utf8'),
  ) as { valid: Record<string, string>[]; invalid: { setting: string; value: string }[] };

  const deployed = { ...valid, APP_ENV: 'staging', APP_BASE_URL: 'https://staging.example.com' };

  it.each(cases.valid)('accepts %j', (settings) => {
    expect(() => loadConfig({ ...deployed, ...settings })).not.toThrow();
  });

  it.each(cases.invalid)('refuses %j', ({ setting, value }) => {
    expect(() => loadConfig({ ...deployed, [setting]: value })).toThrow(new RegExp(`${setting}: `));
  });
});

describe('loadDatabaseUrl (commands that only touch the database)', () => {
  it('reads DATABASE_URL alone, without any other setting', () => {
    expect(loadDatabaseUrl({ DATABASE_URL: valid.DATABASE_URL })).toBe(valid.DATABASE_URL);
  });

  it.each([{}, { DATABASE_URL: '' }, { DATABASE_URL: '   ' }])('refuses when it is missing (%j)', (env) => {
    expect(() => loadDatabaseUrl(env)).toThrow(ConfigError);
    expect(() => loadDatabaseUrl(env)).toThrow(/DATABASE_URL: is not set/);
  });

  it('refuses an address that is not Postgres, without echoing it', () => {
    try {
      loadDatabaseUrl({ DATABASE_URL: 'mysql://user:secret-pw@host/db' });
      throw new Error('expected ConfigError');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as ConfigError).problems).toEqual(['DATABASE_URL: must start with postgres:// or postgresql://']);
      expect((error as Error).message).not.toContain('secret-pw');
    }
  });
});
