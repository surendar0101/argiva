import { defaultThemeId, isThemeId, type ThemeId } from '@argiva/design-tokens';
import { isIP } from 'node:net';
import { z } from 'zod';

export const R2_ACCOUNT_ID_PATTERN = /^[0-9a-f]{32}$/;
export const R2_BUCKET_PATTERN = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const R2_KEYS = ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'] as const;
const optionalText = z.string().min(1).optional();

/** `203.0.113.0/24` or `2001:db8::/32`. */
function isCidr(value: string): boolean {
  const match = /^([^/\s]+)\/(\d{1,3})$/.exec(value);
  if (!match) return false;
  const kind = isIP(match[1]!);
  const prefix = Number(match[2]);
  return kind === 4 ? prefix <= 32 : kind === 6 ? prefix <= 128 : false;
}

const cidrList = z
  .string()
  .transform((value) => value.split(',').map((part) => part.trim()))
  .refine((ranges) => ranges.every(isCidr), 'must be comma-separated CIDR ranges such as 203.0.113.0/24');

/** Example secrets in this repository start with this, so they can never be used outside local. */
export const LOCAL_ONLY_SECRET_PREFIX = 'local-only';

export const envSchema = z
  .object({
    APP_ENV: z.enum(['local', 'staging', 'production']),
    APP_BASE_URL: z.url(),
    INSTAGRAM_URL: z.url().optional(),
    APP_VERSION: z.string().min(1).default('dev'),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    DATABASE_URL: z.string().regex(/^postgres(?:ql)?:\/\/.+/, 'must start with postgres:// or postgresql://'),
    STORAGE_DRIVER: z.enum(['local', 'r2']),
    STORAGE_LOCAL_DIR: optionalText,
    R2_ACCOUNT_ID: optionalText,
    R2_BUCKET: optionalText,
    R2_ACCESS_KEY_ID: optionalText,
    R2_SECRET_ACCESS_KEY: optionalText,
    DEFAULT_THEME_ID: z
      .custom<ThemeId>((v) => typeof v === 'string' && isThemeId(v), { message: 'must be a registered theme id' })
      .default(defaultThemeId),
    SHOP_LOOK_ID: z
      .custom<ThemeId>((v) => typeof v === 'string' && isThemeId(v), { message: 'must be a registered theme id' })
      .default('chandni'),
    AUTH_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
    EDGE_SHARED_SECRET: z.string().min(32, 'must be at least 32 characters').optional(),
    GOOGLE_CLIENT_ID: optionalText,
    GOOGLE_CLIENT_SECRET: optionalText,
    TRUSTED_PROXY_RANGES: cidrList.optional(),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENV !== 'local' && !env.APP_BASE_URL.startsWith('https://')) {
      ctx.addIssue({ code: 'custom', path: ['APP_BASE_URL'], message: 'must use https outside local' });
    }
    if (env.STORAGE_DRIVER === 'local' && !env.STORAGE_LOCAL_DIR) {
      ctx.addIssue({ code: 'custom', path: ['STORAGE_LOCAL_DIR'], message: 'required when STORAGE_DRIVER=local' });
    }
    if (env.STORAGE_DRIVER === 'r2') {
      for (const key of R2_KEYS) {
        if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'required when STORAGE_DRIVER=r2' });
      }
      // Both go into the storage address, so a wrong one is refused at start-up, not on the photo screens.
      if (env.R2_ACCOUNT_ID && !R2_ACCOUNT_ID_PATTERN.test(env.R2_ACCOUNT_ID)) {
        ctx.addIssue({ code: 'custom', path: ['R2_ACCOUNT_ID'], message: 'must be the 32-character account id from Cloudflare (letters a-f and digits)' });
      }
      if (env.R2_BUCKET && !R2_BUCKET_PATTERN.test(env.R2_BUCKET)) {
        ctx.addIssue({ code: 'custom', path: ['R2_BUCKET'], message: 'must be 3 to 63 lowercase letters, digits or hyphens, not starting or ending with a hyphen' });
      }
    }
    if (env.APP_ENV !== 'local' && env.AUTH_SECRET?.startsWith(LOCAL_ONLY_SECRET_PREFIX)) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SECRET'],
        message: 'a local-only example secret cannot be used outside local',
      });
    }
    if (env.APP_ENV !== 'local' && env.EDGE_SHARED_SECRET?.startsWith(LOCAL_ONLY_SECRET_PREFIX)) {
      ctx.addIssue({
        code: 'custom',
        path: ['EDGE_SHARED_SECRET'],
        message: 'a local-only example secret cannot be used outside local',
      });
    }
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      const missing = env.GOOGLE_CLIENT_ID ? 'GOOGLE_CLIENT_SECRET' : 'GOOGLE_CLIENT_ID';
      ctx.addIssue({
        code: 'custom',
        path: [missing],
        message: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together',
      });
    } else if (env.GOOGLE_CLIENT_ID && !env.AUTH_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['AUTH_SECRET'], message: 'required when Google sign-in is configured' });
    }
  });

export type Env = z.infer<typeof envSchema>;
