import type { ThemeId } from '@argiva/design-tokens';
import { envSchema, type Env } from './schema';

export type AppEnv = Env['APP_ENV'];
export type StorageConfig =
  | { driver: 'local'; localDir: string }
  | { driver: 'r2'; accountId: string; bucket: string; accessKeyId: string; secretAccessKey: string };
export interface AppConfig {
  appEnv: AppEnv;
  baseUrl: string;
  instagramUrl?: string;
  version: string;
  logLevel: Env['LOG_LEVEL'];
  databaseUrl: string;
  storage: StorageConfig;
  defaultThemeId: ThemeId;
  /** The look the shop wears (SHOP_LOOK_ID). The admin keeps `defaultThemeId`. */
  shopLookId: ThemeId;
  /** Sign-in settings. Optional here because migrate and seed run without them; the web app calls `requireAuthConfig`. */
  auth?: AuthConfig;
  /**
   * Proxies in front of the app whose X-Forwarded-For entries are skipped when finding the
   * client address (TRUSTED_PROXY_RANGES). Empty unless set, e.g. to Cloudflare's published ranges.
   */
  trustedProxyRanges: string[];
  /** Shared secret Cloudflare adds to every request (EDGE_SHARED_SECRET); the web app refuses requests without it. Absent unless set. */
  edgeSecret?: string;
}
export interface AuthConfig {
  secret: string;
  /** Present only when both Google values are set. */
  google?: { clientId: string; clientSecret: string };
}

export class ConfigError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

function storageFrom(env: Env): StorageConfig {
  if (env.STORAGE_DRIVER === 'local') return { driver: 'local', localDir: env.STORAGE_LOCAL_DIR! };
  return {
    driver: 'r2',
    accountId: env.R2_ACCOUNT_ID!,
    bucket: env.R2_BUCKET!,
    accessKeyId: env.R2_ACCESS_KEY_ID!,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
  };
}

export function loadConfig(source: Record<string, string | undefined> = process.env): AppConfig {
  const present = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const result = envSchema.safeParse(present);
  if (!result.success) {
    throw new ConfigError(result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`));
  }
  const env = result.data;
  return {
    appEnv: env.APP_ENV,
    baseUrl: env.APP_BASE_URL,
    ...(env.INSTAGRAM_URL ? { instagramUrl: env.INSTAGRAM_URL } : {}),
    version: env.APP_VERSION,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    storage: storageFrom(env),
    defaultThemeId: env.DEFAULT_THEME_ID,
    shopLookId: env.SHOP_LOOK_ID,
    ...(env.AUTH_SECRET ? { auth: authFrom(env, env.AUTH_SECRET) } : {}),
    trustedProxyRanges: env.TRUSTED_PROXY_RANGES ?? [],
    ...(env.EDGE_SHARED_SECRET ? { edgeSecret: env.EDGE_SHARED_SECRET } : {}),
  };
}

function authFrom(env: Env, secret: string): AuthConfig {
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    return { secret, google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } };
  }
  return { secret };
}

/** The web app cannot sign anyone in without these; call at start-up so a missing secret stops the server. */
export function requireAuthConfig(config: AppConfig): AuthConfig {
  if (!config.auth) throw new ConfigError(['AUTH_SECRET: required for sign-in (at least 32 characters)']);
  return config.auth;
}

/**
 * DATABASE_URL alone, for commands that only work on the database (such as the owner command), so
 * they need no other setting. Checked with the same rule as `loadConfig`; the value is never echoed.
 */
export function loadDatabaseUrl(source: Record<string, string | undefined> = process.env): string {
  const value = source.DATABASE_URL?.trim();
  if (!value) throw new ConfigError(['DATABASE_URL: is not set']);
  const result = envSchema.shape.DATABASE_URL.safeParse(value);
  if (!result.success) throw new ConfigError(result.error.issues.map((i) => `DATABASE_URL: ${i.message}`));
  return result.data;
}

let cached: AppConfig | undefined;
export function getConfig(): AppConfig {
  return (cached ??= loadConfig());
}
