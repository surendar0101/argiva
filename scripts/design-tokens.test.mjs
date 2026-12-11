import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const tokensDir = path.resolve('packages/design-tokens/tokens');
const validate = path.resolve('packages/design-tokens/scripts/validate.mjs');

/** Runs the real validator against a copy of the tokens that `change` has edited. */
function run(change) {
  const dir = mkdtempSync(path.join(tmpdir(), 'argiva-tokens-'));
  try {
    cpSync(tokensDir, dir, { recursive: true });
    change?.(dir);
    return spawnSync(process.execPath, [validate], { encoding: 'utf8', env: { ...process.env, ARGIVA_TOKENS_DIR: dir } });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const editJson = (file, edit) => {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  edit(data);
  writeFileSync(file, JSON.stringify(data, null, 2));
};

test('the shipped themes pass', () => {
  const result = run();
  assert.equal(result.status, 0, result.stderr);
});

test('refuses a theme with no opening', () => {
  const result = run((dir) => editJson(path.join(dir, 'themes/chandni/theme.json'), (m) => delete m.ornaments.opening));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ornaments\.opening must be one of orb, plain/);
});

test('refuses a theme with no sky colours', () => {
  const result = run((dir) => editJson(path.join(dir, 'themes/chandni/tokens.json'), (t) => delete t.color.sky));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /missing token color\.sky\.top/);
});

test('refuses sky colours the inverse text cannot be read on', () => {
  const result = run((dir) =>
    editJson(path.join(dir, 'themes/chandni/tokens.json'), (t) => { t.color.sky.bottom.$value = '#F1F4FF'; }),
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /color\.text\.inverse .* on color\.sky\.bottom/);
});
