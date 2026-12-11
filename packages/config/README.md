# @argiva/config

The one place where ARGIVA reads its settings. It reads environment variables, checks them all at once, and hands the rest of the code a typed settings object. If anything is missing or wrong, it stops with a clear list of what to fix. This follows [ADR 0012](../../docs/adr/0012-config-driven.md): business values and environment settings live in configuration, not in code.

**Only this package may read `process.env`.** ESLint fails anywhere else under `apps/*/src` or `packages/*/src`. The one exception is `apps/web/src/instrumentation.ts`, which checks which Next.js runtime it is in.

## Settings

Every setting is listed with an example in the root `.env.example`. Empty or blank values count as missing.

| Variable | Required | Allowed values | Default |
| --- | --- | --- | --- |
| `APP_ENV` | Yes | `local`, `staging`, `production` | |
| `APP_BASE_URL` | Yes | A URL. Must start with `https://` unless `APP_ENV=local`. | |
| `INSTAGRAM_URL` | No | A URL for the approved public Instagram profile. | |
| `APP_VERSION` | No | Any text. The Docker build sets it. | `dev` |
| `LOG_LEVEL` | No | `debug`, `info`, `warn`, `error` | `info` |
| `DATABASE_URL` | Yes | Starts with `postgres://` or `postgresql://` | |
| `STORAGE_DRIVER` | Yes | `local`, `r2` | |
| `STORAGE_LOCAL_DIR` | When `STORAGE_DRIVER=local` | A folder path | |
| `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | All four when `STORAGE_DRIVER=r2` | Text | |
| `DEFAULT_THEME_ID` | No | A theme id registered in `@argiva/design-tokens` | The registry's default theme. The admin wears it |
| `SHOP_LOOK_ID` | No | A theme id registered in `@argiva/design-tokens`. The look the shop wears | `chandni` |
| `AUTH_SECRET` | For the web app (migrate and seed run without it); also whenever Google is set | Text, at least 32 characters. A value starting `local-only` is refused unless `APP_ENV=local`. | |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | No; both or neither | Text | |
| `TRUSTED_PROXY_RANGES` | No | Comma-separated CIDR ranges (IPv4 or IPv6) of proxies in front of the app, such as Cloudflare's published ranges | none |
| `EDGE_SHARED_SECRET` | No | Text, at least 32 characters. A value starting `local-only` is refused unless `APP_ENV=local`. Cloudflare adds it to every request so the app can refuse requests that did not come through Cloudflare. | none |

For what each setting means in each environment, see the [runbook's configuration reference](../../docs/runbook.md#2-configuration-reference).

## API

```ts
import { getConfig, ConfigError } from '@argiva/config';

const { appEnv, baseUrl, instagramUrl, databaseUrl, storage, defaultThemeId } = getConfig();
```

| Export | What it does |
| --- | --- |
| `getConfig()` | Reads `process.env` on the first call, checks it, and caches the result. Later calls return the same object. Use this in app code. |
| `loadConfig(source?)` | Same check without the cache. Takes any key/value object (default `process.env`). Useful in tests. |
| `ConfigError` | Thrown when settings are invalid. `problems` is a list such as `DATABASE_URL: must start with postgres:// or postgresql://`. The message lists every problem, one per line. |
| `loadDatabaseUrl(source?)` | Checks and returns `DATABASE_URL` alone (default `process.env`), for commands that only work on the database, such as the owner command and `db:seed`. Throws a `ConfigError` (`DATABASE_URL: is not set`, or the format rule) without echoing the value. |
| `requireAuthConfig(config)` | Returns `config.auth` (`{ secret, google? }`) or throws a `ConfigError` naming `AUTH_SECRET`. The web app calls it at start-up. |
| `envSchema` | The zod schema behind the check. |
| `AppConfig`, `AppEnv`, `AuthConfig`, `StorageConfig` | Types. |

`AppConfig` has `appEnv`, `baseUrl`, optional `instagramUrl`, `version`, `logLevel`, `databaseUrl`, `storage`, `defaultThemeId`, optional `auth` (`{ secret, google? }`, present when `AUTH_SECRET` is set), `trustedProxyRanges` (empty unless set) and optional `edgeSecret` (present only when `EDGE_SHARED_SECRET` is set). `storage` is either `{ driver: 'local', localDir }` or `{ driver: 'r2', accountId, bucket, accessKeyId, secretAccessKey }`.

### Fail fast

- All problems are reported together, by variable name, so you fix them in one go.
- Error messages name the variable and the rule, never the value. Passwords and keys don't end up in logs.
- `@argiva/web` calls `getConfig()` when the server starts. On a `ConfigError` it prints the problems and exits with code 1, so a misconfigured site never starts.

## Commands

Run from the repo root. We run pnpm through npx; the [runbook](../../docs/runbook.md#how-we-run-pnpm) explains why.

| What it does | Command |
| --- | --- |
| Run tests | `npx --loglevel=error pnpm@12.16.1 --filter @argiva/config test` |
| Type check | `npx --loglevel=error pnpm@12.16.1 --filter @argiva/config typecheck` |
| Lint (whole repo) | `npx --loglevel=error pnpm@12.16.1 lint` |

There is no build step. The package ships TypeScript source and apps compile it. The tests pass settings to `loadConfig()` directly, so they need no `.env` file or database.

## How it fits with other packages

- Depends on `@argiva/design-tokens` to check `DEFAULT_THEME_ID` and `SHOP_LOOK_ID` against the theme registry, and on `zod` for the schema.
- Used by `@argiva/web` and by the migrate and seed commands in `@argiva/db`.

## Rules for contributors

- Write the test first in `src/load.test.ts`, then change the schema.
- To add a setting: add it to `src/schema.ts`, map it in `AppConfig` in `src/load.ts`, add it to the root `.env.example` and to the runbook's configuration reference.
- Never put a real secret in `.env.example`, a test or an error message.
- No hard-coded business URLs, domains, emails, phone numbers or prices in `src/`. `lint:hardcoded` allows standard HTTPS Schema.org vocabulary identifiers used by JSON-LD and local addresses such as `localhost`.

## Related docs

- [ADR 0012: Configuration-driven, no hard-coded business values](../../docs/adr/0012-config-driven.md)
- [Runbook](../../docs/runbook.md)
- [Setup guide](../../docs/setup.md): where cloud settings and secrets are created ([sign-in settings](../../docs/setup.md#6-admin-sign-in-before-the-merge))
- [ADR 0017: Admin sign-in](../../docs/adr/0017-admin-sign-in.md)
- [ADR 0003: Cloud hosting](../../docs/adr/0003-cloud-hosting.md)
