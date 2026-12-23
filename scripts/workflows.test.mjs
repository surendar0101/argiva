import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const read = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');

function assertInOrder(text, markers) {
  let from = 0;
  for (const marker of markers) {
    const at = text.indexOf(marker, from);
    assert.notEqual(at, -1, `"${marker}" is missing or out of order`);
    from = at + marker.length;
  }
}

test('deploy prepares the database before the new version goes live', () => {
  assertInOrder(read('deploy.yml'), [
    'Install database tools',
    'google-github-actions/auth',
    'Migrate database and load reference data',
    'Deploy to Cloud Run',
    'Smoke test',
  ]);
});

test('deploy never writes the database address to the job-wide environment', () => {
  assert.doesNotMatch(read('deploy.yml'), /GITHUB_ENV/);
});

test('the CI container check prepares the database before the smoke test', () => {
  assertInOrder(read('ci.yml'), ['docker compose up', 'db:migrate', 'db:seed', 'smoke.mjs']);
});

test('CI runs the browser tests against its own database after the main checks', () => {
  assertInOrder(read('ci.yml'), [
    'e2e:',
    'needs: verify',
    'postgres:17-alpine',
    'playwright install --with-deps chromium',
    'pnpm build',
    'pnpm e2e',
    'playwright-report',
  ]);
});

// A fresh checkout has no built packages, and the seed loads settings that import a built one.
for (const file of ['deploy.yml', 'ci.yml']) {
  test(`${file} builds the seed's dependencies before running it`, () => {
    assertInOrder(read(file), [
      'pnpm install --frozen-lockfile --filter "@argiva/db..."',
      'pnpm --filter "@argiva/db^..." run build',
      'db:seed',
    ]);
  });
}

test('deploy builds those dependencies before signing in to Google', () => {
  assertInOrder(read('deploy.yml'), ['pnpm --filter "@argiva/db^..." run build', 'google-github-actions/auth']);
});

test('CI runs the integration tests in the database job, at a stated address', () => {
  assertInOrder(read('ci.yml'), [
    'e2e:',
    'E2E_POSTGRES_URL: postgres://argiva:argiva_ci_only@127.0.0.1:5432\n',
    'pnpm build',
    'run: pnpm test:integration',
    'run: pnpm e2e',
  ]);
});

/** The shell script of one named step, as the workflow file has it. */
function stepScript(file, name) {
  const lines = read(file).split('\n');
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  assert.notEqual(start, -1, `the step "${name}" is missing`);
  const indent = (line) => line.length - line.trimStart().length;
  for (let at = start + 1; at < lines.length && !lines[at].trimStart().startsWith('- '); at++) {
    if (lines[at].trim() !== 'run: |') continue;
    const body = [];
    for (let next = at + 1; next < lines.length; next++) {
      if (lines[next].trim() && indent(lines[next]) <= indent(lines[at])) break;
      body.push(lines[next]);
    }
    return body.join('\n');
  }
  assert.fail(`the step "${name}" has no script`);
}

const SETTINGS = {
  PATH: process.env.PATH,
  REGION: 'asia-south1',
  IMAGE: 'asia-south1-docker.pkg.dev/p/r/web:abc',
  SHA: 'abc',
  SERVICE: 'web',
  RUNTIME_SA: 'runtime@example.iam.gserviceaccount.com',
  APP_ENV: 'staging',
  APP_BASE_URL: 'https://staging.example.com',
  INSTAGRAM_URL: 'https://www.instagram.com/example_page/',
  DATABASE_URL_SECRET: 'db-url',
  MAX_INSTANCES: '2',
  AUTH_SECRET_NAME: 'auth-secret',
  // GitHub gives an unset variable as empty text.
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET_NAME: '',
  TRUSTED_PROXY_RANGES: '',
  SHOP_LOOK_ID: '',
  EDGE_SHARED_SECRET_NAME: '',
};

/** Runs a step's script the way GitHub does (`bash -e`), with only the given settings. */
const runScript = (script, settings) =>
  spawnSync('bash', ['-e', '-c', script], { env: { ...SETTINGS, ...settings }, encoding: 'utf8' });

const checkSettings = (settings) => runScript(stepScript('deploy.yml', 'Check deployment settings'), settings);

test('deploy checks its settings before it touches anything', () => {
  assertInOrder(read('deploy.yml'), [
    'Check deployment settings',
    'actions/checkout',
    'google-github-actions/auth',
    'docker push',
    'db:migrate',
    'gcloud run deploy',
  ]);
});

test('deploy hands the check and the release the same settings from GitHub variables', () => {
  const text = read('deploy.yml');
  for (const name of ['AUTH_SECRET_NAME', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET_NAME', 'TRUSTED_PROXY_RANGES', 'SHOP_LOOK_ID', 'EDGE_SHARED_SECRET_NAME']) {
    assert.ok(text.includes(`      ${name}: \${{ vars.${name} }}\n`), `${name} is not read from the variables`);
  }
  // Secret values stay in Secret Manager; only the database address (migration) and the edge
  // secret (smoke test) are read.
  assert.doesNotMatch(text, /secrets\./);
  assert.equal(text.match(/secrets versions access/g).length, 2);
});

const VALID_SETTINGS = [
  ['the sign-in secret only', {}],
  ['Google sign-in', { GOOGLE_CLIENT_ID: 'id.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET_NAME: 'google' }],
  ['proxy ranges', { TRUSTED_PROXY_RANGES: '203.0.113.0/24, 2001:db8::/32' }],
  [
    'Google sign-in and proxy ranges in production',
    {
      APP_ENV: 'production',
      GOOGLE_CLIENT_ID: 'id.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET_NAME: 'google',
      TRUSTED_PROXY_RANGES: '203.0.113.0/24',
    },
  ],
];
for (const [what, settings] of VALID_SETTINGS) {
  test(`the settings check accepts ${what}`, () => {
    const result = checkSettings(settings);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
}

for (const [what, settings, message] of [
  ['no sign-in secret', { AUTH_SECRET_NAME: '' }, /AUTH_SECRET_NAME is not set/],
  ['a Google client id alone', { GOOGLE_CLIENT_ID: 'id' }, /GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET_NAME/],
  ['a Google secret alone', { GOOGLE_CLIENT_SECRET_NAME: 'google' }, /GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET_NAME/],
  ['proxy ranges that are not addresses', { TRUSTED_PROXY_RANGES: 'cloudflare' }, /TRUSTED_PROXY_RANGES/],
  ['a value holding the list separator', { INSTAGRAM_URL: 'https://example.com/a|b' }, /must not contain \|/],
]) {
  test(`the settings check stops the deploy with ${what}`, () => {
    const result = checkSettings(settings);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, message);
  });
}

// The app refuses a bad value at start-up, after the database has been migrated, so the check
// must refuse exactly what the app refuses. packages/config tests the same list.
const proxyRanges = JSON.parse(readFileSync(new URL('./proxy-range-cases.json', import.meta.url), 'utf8'));
for (const ranges of proxyRanges.valid) {
  test(`the settings check accepts the proxy ranges ${JSON.stringify(ranges)}`, () => {
    const result = checkSettings({ TRUSTED_PROXY_RANGES: ranges });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
}
for (const ranges of proxyRanges.invalid) {
  test(`the settings check refuses the proxy ranges ${JSON.stringify(ranges)}`, () => {
    const result = checkSettings({ TRUSTED_PROXY_RANGES: ranges });
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /::error::TRUSTED_PROXY_RANGES/);
  });
}

const deploySettings = JSON.parse(readFileSync(new URL('./deploy-setting-cases.json', import.meta.url), 'utf8'));
for (const settings of deploySettings.valid) {
  test(`the settings check accepts ${JSON.stringify(settings)}`, () => {
    const result = checkSettings(settings);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
}
for (const { setting, value } of deploySettings.invalid) {
  test(`the settings check refuses ${setting}=${JSON.stringify(value)}`, () => {
    const result = checkSettings({ [setting]: value });
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, new RegExp(`::error::${setting} `));
  });
}

// The app also allows "local", which would switch off the https rule on a deployed site.
test('the settings check refuses to deploy APP_ENV=local', () => {
  const result = checkSettings({ APP_ENV: 'local' });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /::error::APP_ENV /);
});

/** The arguments the release step gives gcloud, with gcloud replaced by a recorder. */
function releaseArguments(settings) {
  const recorder = 'gcloud() { printf \'%s\\0\' "$@"; }\n';
  const result = runScript(recorder + stepScript('deploy.yml', 'Deploy to Cloud Run'), settings);
  assert.equal(result.status, 0, result.stderr);
  const args = result.stdout.split('\0').slice(0, -1);
  const value = (flag) => {
    assert.equal(args.filter((arg) => arg === flag).length, 1, `${flag} must be given once`);
    return args[args.indexOf(flag) + 1];
  };
  return { args, value };
}

/** gcloud's reading of a list flag: split on commas, or on D when it starts with ^D^ (gcloud topic escaping). */
function gcloudList(text) {
  const custom = /^\^([^^]+)\^/.exec(text);
  const items = custom ? text.slice(custom[0].length).split(custom[1]) : text.split(',');
  return Object.fromEntries(
    items.map((item) => {
      const equals = item.indexOf('=');
      assert.notEqual(equals, -1, `gcloud would refuse the list item "${item}"`);
      return [item.slice(0, equals), item.slice(equals + 1)];
    }),
  );
}

const PLAIN_ENV = {
  APP_ENV: 'staging',
  APP_BASE_URL: 'https://staging.example.com',
  INSTAGRAM_URL: 'https://www.instagram.com/example_page/',
  APP_VERSION: 'abc',
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_DIR: '/tmp/uploads',
};

test('the release passes the sign-in secret from Secret Manager and nothing about Google', () => {
  const { args, value } = releaseArguments({});
  assert.deepEqual(gcloudList(value('--set-secrets')), { DATABASE_URL: 'db-url:latest', AUTH_SECRET: 'auth-secret:latest' });
  assert.deepEqual(gcloudList(value('--set-env-vars')), PLAIN_ENV);
  assert.deepEqual(args.slice(0, 3), ['run', 'deploy', 'web']);
  assert.ok(args.includes('--allow-unauthenticated'));
});

test('the release adds Google sign-in when its variables are set', () => {
  const { value } = releaseArguments({ GOOGLE_CLIENT_ID: 'id.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET_NAME: 'google' });
  assert.deepEqual(gcloudList(value('--set-secrets')), {
    DATABASE_URL: 'db-url:latest',
    AUTH_SECRET: 'auth-secret:latest',
    GOOGLE_CLIENT_SECRET: 'google:latest',
  });
  assert.deepEqual(gcloudList(value('--set-env-vars')), { ...PLAIN_ENV, GOOGLE_CLIENT_ID: 'id.apps.googleusercontent.com' });
});

test('the release passes the shop look only when one is set', () => {
  const { value } = releaseArguments({ SHOP_LOOK_ID: 'warm-craft' });
  assert.deepEqual(gcloudList(value('--set-env-vars')), { ...PLAIN_ENV, SHOP_LOOK_ID: 'warm-craft' });
  assert.deepEqual(gcloudList(releaseArguments({}).value('--set-env-vars')), PLAIN_ENV);
});

test('the check refuses a shop look containing the separator', () => {
  const result = checkSettings({ SHOP_LOOK_ID: 'a|b' });
  assert.notEqual(result.status, 0);
});

test('the release keeps a comma-separated list of proxy ranges whole', () => {
  const ranges = '203.0.113.0/24,198.51.100.0/24, 2001:db8::/32';
  const { value } = releaseArguments({ TRUSTED_PROXY_RANGES: ranges });
  assert.deepEqual(gcloudList(value('--set-env-vars')), { ...PLAIN_ENV, TRUSTED_PROXY_RANGES: ranges });
});

/**
 * The `env:` block that starts at the first line matching `header`, as GitHub would read it with
 * these variables. Understands only what this workflow uses: one `NAME: value` per line.
 */
function envBlock(lines, from, header, settings) {
  const start = lines.findIndex((line, at) => at >= from && line === header);
  assert.notEqual(start, -1, `"${header.trim()}" is missing`);
  const env = {};
  for (let at = start + 1; at < lines.length; at++) {
    const line = lines[at];
    if (line.trim().startsWith('#')) continue;
    if (!line.startsWith(`${header.slice(0, header.indexOf('env:'))}  `)) break;
    const entry = /^\s+([A-Z0-9_]+):\s*(.*)$/.exec(line);
    assert.ok(entry, `cannot read the setting "${line.trim()}"`);
    const [, name, text] = entry;
    env[name] = text
      .replace(/^(['"])(.*)\1$/, '$2')
      .replace(/\$\{\{\s*(?:vars|inputs)\.([A-Za-z0-9_]+)\s*\}\}/g, (_all, key) => settings[key] ?? '');
    assert.doesNotMatch(env[name], /\$\{\{/, `cannot work out ${name}`);
  }
  return env;
}

/** What the migrate step's commands see: the job's settings, the step's own, and the address. */
function migrateEnvironment(settings) {
  const lines = read('deploy.yml').split('\n');
  const step = lines.findIndex((line) => line.trim() === '- name: Migrate database and load reference data');
  assert.notEqual(step, -1, 'the migrate step is missing');
  // GitHub variables go by their own names, which differ from the settings' names for these.
  const all = { ...SETTINGS, ...settings };
  const variables = {
    ...all,
    GCP_REGION: all.REGION,
    CLOUD_RUN_SERVICE: all.SERVICE,
    GCP_RUNTIME_SA: all.RUNTIME_SA,
    CLOUD_RUN_MAX_INSTANCES: all.MAX_INSTANCES,
    environment: all.APP_ENV,
    sha: all.SHA,
  };
  return {
    ...envBlock(lines, 0, '    env:', variables),
    ...envBlock(lines, step, '        env:', variables),
    DATABASE_URL: 'postgres://x@127.0.0.1:1/x',
  };
}

const databasePackage = fileURLToPath(new URL('../packages/db/', import.meta.url));

for (const [what, settings] of VALID_SETTINGS) {
  test(`the deploy's seed step gets as far as the database with ${what}`, () => {
    const env = migrateEnvironment(settings);
    // The settings really are there, so the seed is run as the deploy runs it.
    assert.equal(env.APP_ENV, settings.APP_ENV ?? 'staging');
    assert.equal(env.AUTH_SECRET_NAME, 'auth-secret');
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'seed-runner.ts'], {
      cwd: databasePackage,
      env: { PATH: process.env.PATH, ...env },
      encoding: 'utf8',
      timeout: 30_000,
    });
    const output = result.stdout + result.stderr;
    assert.equal(result.status, 1, output);
    assert.match(output, /ECONNREFUSED/);
    assert.doesNotMatch(output, /Invalid configuration|ConfigError|must be set together/);
  });
}

// A second guard: should a command of this step ever load every setting, these would be refused
// (the Google secret is not here), so the step blanks them. Empty settings count as unset.
test('the deploy blanks the sign-in settings the database step cannot satisfy', () => {
  const env = migrateEnvironment(VALID_SETTINGS.at(-1)[1]);
  assert.equal(env.GOOGLE_CLIENT_ID, '');
  assert.equal(env.TRUSTED_PROXY_RANGES, '');
});

// Photo uploads (stage 2b): four optional GitHub variables, all or none.
const R2_ALL = {
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_BUCKET: 'argiva-photos',
  R2_ACCESS_KEY_SECRET_NAME: 'r2-key-id',
  R2_SECRET_KEY_SECRET_NAME: 'r2-key-secret',
};
const R2_NAMES = Object.keys(R2_ALL);

test('deploy reads the four photo storage variables from GitHub variables', () => {
  const text = read('deploy.yml');
  for (const name of R2_NAMES) {
    assert.ok(text.includes(`      ${name}: \${{ vars.${name} }}\n`), `${name} is not read from the variables`);
  }
});

test('the settings check accepts all four photo storage variables, and none', () => {
  for (const settings of [R2_ALL, {}]) {
    const result = checkSettings(settings);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
});

for (const missing of R2_NAMES) {
  test(`the settings check stops the deploy when only ${missing} is missing`, () => {
    const result = checkSettings({ ...R2_ALL, [missing]: '' });
    assert.notEqual(result.status, 0);
    const output = result.stdout + result.stderr;
    assert.match(output, /::error::/);
    assert.ok(output.includes(missing), `the message does not name ${missing}`);
    for (const other of R2_NAMES.filter((name) => name !== missing)) {
      assert.ok(!new RegExp(`missing[^\\n]*${other}`).test(output), `${other} is wrongly named as missing`);
    }
  });
}

test('the settings check names every missing photo variable when only one is set', () => {
  const result = checkSettings({ R2_BUCKET: 'argiva-photos' });
  assert.notEqual(result.status, 0);
  const output = result.stdout + result.stderr;
  for (const name of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_SECRET_NAME', 'R2_SECRET_KEY_SECRET_NAME']) {
    assert.ok(output.includes(name), `${name} is not named`);
  }
});

test('the release with all four photo variables uses R2 and takes both keys from Secret Manager', () => {
  const { value } = releaseArguments(R2_ALL);
  assert.deepEqual(gcloudList(value('--set-secrets')), {
    DATABASE_URL: 'db-url:latest',
    AUTH_SECRET: 'auth-secret:latest',
    R2_ACCESS_KEY_ID: 'r2-key-id:latest',
    R2_SECRET_ACCESS_KEY: 'r2-key-secret:latest',
  });
  const plain = Object.fromEntries(Object.entries(PLAIN_ENV).filter(([name]) => name !== 'STORAGE_LOCAL_DIR'));
  assert.deepEqual(gcloudList(value('--set-env-vars')), {
    ...plain,
    STORAGE_DRIVER: 'r2',
    R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
    R2_BUCKET: 'argiva-photos',
  });
});

test('the release with none of them keeps uploading off, as before', () => {
  const { value } = releaseArguments({});
  const env = gcloudList(value('--set-env-vars'));
  assert.equal(env.STORAGE_DRIVER, 'local');
  assert.ok(!Object.keys(env).some((name) => name.startsWith('R2_')));
  assert.ok(!Object.keys(gcloudList(value('--set-secrets'))).some((name) => name.startsWith('R2_')));
});

test('the release gives the site 1Gi of memory', () => {
  const { value } = releaseArguments({});
  assert.equal(value('--memory'), '1Gi');
});

/** Why a workflow text may hold a pasted key, or null. Names and ${{ }} / $VAR references are fine. */
function secretProblem(text) {
  const assigned = /R2_(?:ACCESS_KEY_ID|SECRET_ACCESS_KEY)\s*[:=]\s*(?!\$|\s*$)\S/.exec(text);
  if (assigned) return `a value is assigned to ${assigned[0]}`;
  const longToken = text.match(/\b[A-Za-z0-9+/_-]{40,}\b/g)?.find((token) => !/^[A-Za-z_-]+$/.test(token) && /\d/.test(token));
  if (longToken) return 'a key-like token of 40 or more characters';
  return null;
}

test('no secret value is in the deploy workflow: only names, from variables', () => {
  const text = read('deploy.yml');
  assert.equal(secretProblem(text), null);
  assert.doesNotMatch(text, /secrets\./);
  assert.equal(text.match(/secrets versions access/g).length, 2);
});

test('the secret scan can fail: it catches a pasted key', () => {
  assert.match(secretProblem('R2_SECRET_ACCESS_KEY=abc123'), /assigned/);
  assert.match(secretProblem('  R2_ACCESS_KEY_ID: "0123456789abcdef"'), /assigned/);
  assert.match(secretProblem('x: 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'), /key-like/);
  assert.equal(secretProblem('R2_ACCESS_KEY_ID=$R2_ACCESS_KEY_SECRET_NAME:latest'), null);
});

test('CI proves sharp loads and works inside the Linux image, in the job that builds it', () => {
  const lines = read('ci.yml').split('\n');
  const jobAt = (pattern) => lines.findIndex((line) => pattern.test(line));
  const container = jobAt(/^ {2}container:/);
  const nextJob = lines.findIndex((line, at) => at > container && /^ {2}[a-z0-9-]+:\s*$/.test(line));
  const job = lines.slice(container, nextJob === -1 ? undefined : nextJob).join('\n');
  const step = stepScript('ci.yml', 'Check sharp works in the image');
  assert.ok(job.includes('Check sharp works in the image'), 'the step is not in the container job');
  assertInOrder(job, ['up -d --build', 'Check sharp works in the image', 'smoke.mjs']);
  assert.match(step, /^\s*docker compose exec -T web node -e '/m, 'it must run node inside the web image');
  assert.ok(step.includes('require("node:module")') && step.includes('("sharp")'), 'it must load sharp');
  assert.match(step, /\.resize\(/);
  assert.match(step, /process\.exit\(1\)/);
  assert.match(step, /could not be found or loaded in the image/);
  assert.match(step, /process\.arch/);
});

for (const [what, settings, message] of [
  ['an account id that is not 32 hex characters', { R2_ACCOUNT_ID: 'acct123' }, /R2_ACCOUNT_ID must be/],
  ['a bucket name with capitals', { R2_BUCKET: 'Argiva_Photos' }, /R2_BUCKET must be/],
]) {
  test(`the settings check stops the deploy with ${what}`, () => {
    const result = checkSettings({ ...R2_ALL, ...settings });
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, message);
  });
}

// The Cloudflare forwarder's shared secret (domain work): one optional GitHub variable holding the
// NAME of a Secret Manager secret.
const EDGE = { EDGE_SHARED_SECRET_NAME: 'argiva-staging-edge-secret' };

test('the settings check accepts the edge secret name, and none', () => {
  for (const settings of [EDGE, {}, { EDGE_SHARED_SECRET_NAME: 'a_B-9' }]) {
    const result = checkSettings(settings);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
});

for (const [what, value] of [
  ['a space', 'edge secret'],
  ['a list separator', 'edge|secret'],
  ['a comma', 'edge,secret'],
  ['a slash', 'projects/p/secrets/edge'],
  ['a trailing newline', 'edge\n'],
  ['more than 255 characters', 'a'.repeat(256)],
]) {
  test(`the settings check refuses an edge secret name with ${what}`, () => {
    const result = checkSettings({ EDGE_SHARED_SECRET_NAME: value });
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /::error::EDGE_SHARED_SECRET_NAME /);
  });
}

test('the release adds the edge secret from Secret Manager only when its variable is set', () => {
  const { value } = releaseArguments(EDGE);
  assert.deepEqual(gcloudList(value('--set-secrets')), {
    DATABASE_URL: 'db-url:latest',
    AUTH_SECRET: 'auth-secret:latest',
    EDGE_SHARED_SECRET: 'argiva-staging-edge-secret:latest',
  });
  assert.deepEqual(gcloudList(value('--set-env-vars')), PLAIN_ENV);
  const unset = gcloudList(releaseArguments({}).value('--set-secrets'));
  assert.ok(!('EDGE_SHARED_SECRET' in unset));
});

/** The smoke step with gcloud and node replaced by recorders that show what the step hands them. */
function smokeRun(settings) {
  const fakes = [
    'gcloud() {',
    '  case "$*" in',
    '    *"secrets versions access"*) echo "fake-edge-value"; echo "secretcall $*" >&2 ;;',
    '    *"run services describe"*) echo "https://web.example.run.app" ;;',
    '  esac',
    '}',
    'node() { echo "node secret=${EDGE_SHARED_SECRET-unset} args=$*"; }',
    '',
  ].join('\n');
  return runScript(fakes + stepScript('deploy.yml', 'Smoke test'), settings);
}

test('the smoke step reads the edge secret from Secret Manager, masks it and hands it to the smoke test', () => {
  const result = smokeRun(EDGE);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /secretcall .*--secret=argiva-staging-edge-secret/);
  assert.ok(result.stdout.includes('::add-mask::fake-edge-value'), 'the value is not masked');
  assert.ok(
    result.stdout.indexOf('::add-mask::') < result.stdout.indexOf('node secret='),
    'the value must be masked before the smoke test runs',
  );
  assert.match(result.stdout, /node secret=fake-edge-value args=scripts\/smoke\.mjs https:\/\/web\.example\.run\.app --noindex/);
});

test('the smoke step runs as before, with no secret read, when the variable is unset', () => {
  const result = smokeRun({});
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.doesNotMatch(result.stderr, /secretcall/);
  assert.doesNotMatch(result.stdout, /add-mask/);
  assert.match(result.stdout, /node secret=unset args=scripts\/smoke\.mjs https:\/\/web\.example\.run\.app --noindex/);
});

test('the edge secret value reaches only the smoke step, and is never written out', () => {
  const text = read('deploy.yml');
  // Only its name is a job-wide setting; the value is read inside the smoke step.
  assert.doesNotMatch(text, /^\s*EDGE_SHARED_SECRET:/m);
  assert.ok(!text.includes('EDGE_SHARED_SECRET >>'), 'the value must not be appended to a file');
  const smoke = stepScript('deploy.yml', 'Smoke test');
  assert.ok(smoke.includes('secrets versions access'));
  const others = text.replace(smoke, '');
  // The only other read is the database address, in the migrate step.
  assert.equal(others.match(/secrets versions access/g).length, 1);
  // Masking is the one place it is printed, and the runner hides it from then on.
  const echoed = smoke.split('\n').filter((line) => !line.includes('::add-mask::'));
  assert.ok(!echoed.some((line) => /\$\{?EDGE_SHARED_SECRET\b/.test(line) && /echo|printf|>>/.test(line)), 'the value is echoed');
});

// AWS's mirror limits downloads per address, and GitHub's shared runners can use the limit up.
test('CI starts the app from the second image mirror when the first refuses', () => {
  const docker = [
    'docker() {',
    '  echo "docker from ${IMAGE_MIRROR:-unset}: $*"',
    '  case "${IMAGE_MIRROR:-}" in mirror.gcr.io/library) return 0 ;; *) return 1 ;; esac',
    '}',
    'sleep() { :; }',
  ].join('\n');
  const step = stepScript('ci.yml', 'Start the app and database');
  const run = (stub) => spawnSync('bash', ['-e', '-c', `${stub}\n${step}`], { encoding: 'utf8' });
  const result = run(docker);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assertInOrder(result.stdout, ['docker from public.ecr.aws/docker/library:', 'docker from mirror.gcr.io/library:']);
  // It still fails when neither mirror works.
  assert.notEqual(run('docker() { return 1; }\nsleep() { :; }').status, 0);
});

test('docker-compose.yml takes both images from the chosen mirror', () => {
  const compose = readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
  const mirror = '${IMAGE_MIRROR:-public.ecr.aws/docker/library}';
  assert.ok(compose.includes(`image: ${mirror}/postgres:17-alpine`));
  assert.ok(compose.includes(`NODE_IMAGE: ${mirror}/node:22-alpine`));
});
