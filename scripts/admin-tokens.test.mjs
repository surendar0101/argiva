// The admin look: tokens scoped to [data-admin-mode], built into @argiva/design-tokens/admin.css.
// Reads the built CSS, so "pnpm tokens:build" has to run first (CI and "pnpm test" both build it).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contrast, flatten, loadShared, loadThemes } from '../packages/design-tokens/scripts/lib.mjs';

const css = readFileSync('packages/design-tokens/dist/css/admin.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const MODES = ['light', 'dark'];

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim(),
  declarations: [...body.matchAll(/([-\w]+)\s*:\s*((?:'[^']*'|"[^"]*"|[^;])+)/g)].map((m) => [m[1], m[2].trim()]),
}));
const styleRules = rules.filter((r) => r.selector !== '@font-face');
// Split at the list's commas only, not at those inside :where(...) and :not(...).
const parts = (rule) => rule.selector.split(/,(?![^()]*(?:\([^()]*\)[^()]*)*\))/).map((part) => part.trim());

/** What a wrapper in this mode ends up with. */
function tokensFor(mode) {
  const out = new Map();
  for (const rule of styleRules) {
    if (parts(rule).includes('[data-admin-mode]') || parts(rule).includes(`[data-admin-mode='${mode}']`)) {
      const { declarations } = rule;
      for (const [name, value] of declarations) out.set(name, value);
    }
  }
  return out;
}

function value(tokens, name) {
  const raw = tokens.get(name);
  assert.ok(raw, `${name} is not set`);
  const ref = raw.match(/^var\((--[\w-]+)\)$/);
  return ref ? value(tokens, ref[1]) : raw;
}

const chandni = loadThemes().find((t) => t.manifest.id === 'chandni');
const colourNames = [...flatten(chandni.tokens).keys()]
  .filter((k) => k.startsWith('color.'))
  .map((k) => `--argiva-${k.replaceAll('.', '-')}`);
const componentNames = [...flatten(loadShared().components).keys()].map((k) => `--argiva-${k.replaceAll('.', '-')}`);

// The look spec's names and values (1.1, 2.1 and the 2px radii), [light, dark].
// Held here so that a changed value fails even when it still has enough contrast.
const SPEC = {
  'bg': ['#F1F1EE', '#121413'],
  'surface': ['#FFFFFF', '#1C1F1E'],
  'raised': ['#FFFFFF', '#262A28'],
  'ink': ['#17191A', '#ECEAE4'],
  'ink-soft': ['#53585B', '#A5A9A6'],
  'field': ['#7A7F82', '#7C837F'],
  'field-bg': ['#FFFFFF', '#121413'],
  'hair': ['#D3D4CF', '#343937'],
  'mark': ['#A0740A', '#D9B26A'],
  'glow': ['#FFD24D', '#D9B26A'],
  'sel-bg': ['#FFF1C2', '#2E2A1F'],
  'focus': ['#17191A', '#ECEAE4'],
  'focus-halo': ['#FFD24D', '#8A7238'],
  'live': ['#1E6B3A', '#6FCF97'],
  'draft-text': ['#53585B', '#A5A9A6'],
  'draft-border': ['#7A7F82', '#7C837F'],
  'needs': ['#8A4B00', '#F2B866'],
  'waiting': ['#1F4E9A', '#8AB4F8'],
  'problem': ['#B3261E', '#FF8A80'],
  'hatch-a': ['#F1F1EE', '#121413'],
  'hatch-b': ['#E6E3D6', '#1E1A15'],
  'band-bg': ['#17191A', '#2B241A'],
  'band-fg': ['#FFD24D', '#D9B26A'],
  'vband-bg': ['#FFD24D', '#D9B26A'],
  'vband-fg': ['#17191A', '#121413'],
  'toast-bg': ['#17191A', '#262A28'],
  'toast-fg': ['#FFFFFF', '#ECEAE4'],
  'toast-action': ['#FFD24D', '#D9B26A'],
  'toast-border': ['#17191A', '#7C837F'],
  'skel': ['#E3E4E0', '#262A28'],
  'btn-primary-bg': ['#17191A', '#ECEAE4'],
  'btn-primary-fg': ['#FFFFFF', '#121413'],
  'btn-disabled-bg': ['#FFFFFF', '#1C1F1E'],
  'btn-disabled-fg': ['#53585B', '#A5A9A6'],
  'badge-bg': ['#17191A', '#ECEAE4'],
  'badge-fg': ['#FFFFFF', '#121413'],
  'badge-warn-fg': ['#FFFFFF', '#121413'],
  'thumb-bg': ['#E3E4E0', '#262A28'],
  'thumb-fg': ['#53585B', '#A5A9A6'],
  'shop-bg': ['#FFFFFF', '#FFFFFF'],
  'shop-ink': ['#17191A', '#17191A'],
  'shop-soft': ['#53585B', '#53585B'],
  'stamp-bg': ['var(--admin-surface)', 'var(--admin-surface)'],
  scrim: ['rgba(23,25,26,.45)', 'rgba(0,0,0,.6)'],
  'shadow-sheet': ['0 -8px 8px rgba(23,25,26,.12)', 'none'],
  'shadow-dialog': ['0 8px 8px rgba(23,25,26,.12)', 'none'],
};
const SHARED = {
  'font-body': "'Schibsted Grotesk Variable', 'Rupee Fallback', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  'font-num': 'var(--admin-font-body)',
  'font-mono': "'Martian Mono Variable', 'Rupee Fallback', ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
  'r-panel': '2px',
  'r-btn': '2px',
  'r-field': '2px',
};
// Left to the shop theme on <html>: the admin changes the control radius only.
const FROM_THEME = ['--argiva-radius-badge', '--argiva-radius-media', '--argiva-radius-hero-media'];

test('the --admin-* names and values are the look spec\'s', () => {
  MODES.forEach((mode, i) => {
    const actual = Object.fromEntries([...tokensFor(mode)].filter(([name]) => name.startsWith('--admin-')));
    const spec = Object.entries(SPEC).map(([name, values]) => [`--admin-${name}`, values[i]]);
    const shared = Object.entries(SHARED).map(([name, v]) => [`--admin-${name}`, v]);
    assert.deepEqual(actual, Object.fromEntries([...spec, ...shared]), mode);
  });
});

test('every variable the wrapper refers to is defined', () => {
  for (const mode of MODES) {
    const tokens = tokensFor(mode);
    for (const [name, raw] of tokens) {
      for (const [, ref] of raw.matchAll(/var\(\s*(--[\w-]+)/g)) {
        assert.ok(tokens.has(ref) || FROM_THEME.includes(ref), `${mode} ${name} refers to ${ref}, which is not set`);
      }
    }
  }
});

test('the wrapper paints itself with the admin ink, page and font', () => {
  for (const mode of MODES) {
    const tokens = tokensFor(mode);
    assert.equal(tokens.get('color'), 'var(--admin-ink)');
    assert.equal(tokens.get('background'), 'var(--admin-bg)');
    assert.equal(tokens.get('font-family'), 'var(--admin-font-body)');
  }
});

test('the rupee fallback face is there', () => {
  const face = rules.find((r) => r.selector === '@font-face');
  assert.ok(face, 'no @font-face');
  const declarations = Object.fromEntries(face.declarations);
  assert.equal(declarations['font-family'], "'Rupee Fallback'");
  assert.equal(declarations['unicode-range'], 'U+20B9');
  assert.match(declarations.src, /^local\('Arial'\)/);
});

test('old primary buttons change on hover, and old inputs use the field background', () => {
  for (const mode of MODES) {
    const tokens = tokensFor(mode);
    assert.equal(tokens.get('--argiva-color-action-bg-hover'), 'var(--admin-ink-soft)', mode);
    assert.equal(tokens.get('--argiva-component-input-bg'), 'var(--admin-field-bg)', mode);
  }
});

test('both modes define the same names', () => {
  const names = (mode) => [...tokensFor(mode).keys()].sort();
  assert.ok(names('light').includes('--admin-bg'));
  assert.deepEqual(names('light'), names('dark'));
});

test('every --argiva-color-* of the Chandni theme is set in both modes, from an admin token', () => {
  for (const mode of MODES) {
    const tokens = tokensFor(mode);
    for (const name of colourNames) {
      assert.match(tokens.get(name) ?? '', /^var\(--admin-[\w-]+\)$/, `${mode} ${name}`);
      assert.match(value(tokens, name), /^#[0-9A-F]{6}$/i, `${mode} ${name}`);
    }
  }
});

test('every component token is declared again on the wrapper', () => {
  for (const mode of MODES) {
    for (const name of componentNames) assert.ok(tokensFor(mode).has(name), `${mode} ${name}`);
  }
});

test('controls have a 2px radius and the admin fonts', () => {
  for (const mode of MODES) {
    const tokens = tokensFor(mode);
    assert.equal(value(tokens, '--argiva-radius-control'), '2px');
    assert.match(value(tokens, '--argiva-font-family-body'), /^'Schibsted Grotesk Variable',.*'Rupee Fallback'/);
    assert.match(value(tokens, '--argiva-font-family-display'), /^'Schibsted Grotesk Variable'/);
    assert.match(value(tokens, '--admin-font-mono'), /^'Martian Mono Variable',.*'Rupee Fallback'/);
    assert.equal(tokens.get('color-scheme'), mode);
    assert.equal(tokens.get('min-height'), '100dvh');
  }
});

// Outside the wrapper there is only the page behind it, and only while the wrapper is on the page: the
// root takes the mode's --admin-* and color-scheme (its scrollbar), and body the admin background.
const WRAPPER = /^\[data-admin-mode(='(light|dark)')?\]$/;
const BODY = ':root:has([data-admin-mode]) body';
// Something inside the wrapper. No sibling combinator, which could lead out of it.
const INSIDE = /^:where\(\[data-admin-mode\]\) [^~+]+$/;

test('no rule can match outside the admin wrapper, but for the root and body behind it', () => {
  assert.ok(!css.includes('@import'));
  // The parser reads the rules inside this one block like any other, so they are checked below too.
  assert.ok(!/@(media|supports|layer)/.test(css.replaceAll('@media (forced-colors: active)', '')), 'the simple parser here does not read nested rules');
  for (const rule of styleRules) {
    if (rule.selector === BODY) {
      assert.deepEqual(rule.declarations, [['background', 'var(--admin-bg)']]);
      continue;
    }
    for (const part of parts(rule)) {
      if (WRAPPER.test(part) || INSIDE.test(part)) continue;
      // The root shares the wrapper's own rule for the same mode, so no value is written twice.
      const mode = part.match(/^:root:has\(\[data-admin-mode='(light|dark)'\]\)$/)?.[1];
      assert.ok(mode, `${part} can match outside the wrapper`);
      assert.ok(parts(rule).includes(`[data-admin-mode='${mode}']`), `${part} is not beside its own mode`);
      for (const [name] of rule.declarations) assert.match(name, /^(color-scheme$|--admin-)/, `${part} sets ${name}`);
    }
  }
});

test('the root and body follow the mode while the wrapper is there', () => {
  for (const mode of MODES) {
    assert.ok(styleRules.some((r) => parts(r).includes(`:root:has([data-admin-mode='${mode}'])`)), mode);
  }
  assert.ok(styleRules.some((r) => r.selector === BODY));
});

// Look spec 1.3: [foreground, background, minimum].
const TEXT = 4.5;
const UI = 3;
const each = (min, fgs, bgs) => fgs.flatMap((fg) => bgs.map((bg) => [fg, bg, min]));
const PAIRS = [
  ...each(TEXT, ['ink', 'ink-soft'], ['bg', 'surface', 'raised', 'sel-bg']),
  ...each(TEXT, ['ink-soft'], ['thumb-bg']),
  ...each(TEXT, ['ink', 'ink-soft'], ['hatch-b']),
  ...each(TEXT, ['live', 'draft-text', 'needs', 'waiting', 'problem'], ['surface', 'raised', 'bg']),
  ...each(UI, ['live', 'draft-border', 'needs', 'waiting', 'problem'], ['surface', 'sel-bg']),
  ...each(UI, ['field'], ['surface', 'bg', 'raised', 'thumb-bg']),
  ...each(TEXT, ['problem'], ['thumb-bg']),
  ...each(UI, ['mark'], ['surface', 'bg', 'sel-bg', 'raised']),
  ...each(UI, ['focus'], ['bg', 'surface', 'raised', 'sel-bg', 'focus-halo']),
  ['band-fg', 'band-bg', TEXT],
  ['vband-fg', 'vband-bg', TEXT],
  ['toast-fg', 'toast-bg', TEXT],
  ['toast-action', 'toast-bg', TEXT],
  ['btn-primary-fg', 'btn-primary-bg', TEXT],
  ['btn-primary-bg', 'bg', UI],
  ['btn-disabled-fg', 'btn-disabled-bg', TEXT],
  ['badge-fg', 'badge-bg', TEXT],
  ['badge-warn-fg', 'problem', TEXT],
  ['ink', 'field-bg', TEXT],
  ['shop-ink', 'shop-bg', TEXT],
  ['shop-soft', 'shop-bg', TEXT],
];

test('every pair of look spec 1.3 passes in both modes', () => {
  const failures = [];
  for (const mode of MODES) {
    const tokens = tokensFor(mode);
    for (const [fg, bg, min] of PAIRS) {
      const ratio = contrast(value(tokens, `--admin-${fg}`), value(tokens, `--admin-${bg}`));
      if (ratio < min) failures.push(`${mode} ${fg} on ${bg}: ${ratio.toFixed(2)}, needs ${min}`);
    }
  }
  // The dark Practice band's edge is its brass hatch strip against the page.
  const dark = tokensFor('dark');
  assert.ok(contrast(value(dark, '--admin-band-fg'), value(dark, '--admin-bg')) >= UI);
  assert.deepEqual(failures, []);
});

// The same pairs the shop themes are checked with (validate.mjs), for what old screens read,
// and a few that old admin screens also draw.
const EXTRA = [
  [null, 'border.strong', 'surface.page', 'UI'],
  [null, 'border.strong', 'surface.muted', 'UI'],
  [null, 'feedback.error', 'surface.muted', 'TEXT'],
  [null, 'feedback.error', 'surface.raised', 'TEXT'],
];
test('the --argiva-color-* mapping keeps text and controls readable', () => {
  const argiva = (tokens, k) => value(tokens, `--argiva-color-${k}`);
  const source = readFileSync('packages/design-tokens/scripts/validate.mjs', 'utf8');
  const pairs = [...source.matchAll(/\['color\.([\w.-]+)', 'color\.([\w.-]+)', (TEXT|UI)\]/g)];
  assert.ok(pairs.length >= 25);
  for (const mode of MODES) {
    const tokens = tokensFor(mode);
    for (const [, fg, bg, min] of [...pairs, ...EXTRA]) {
      const ratio = contrast(argiva(tokens, fg.replaceAll('.', '-')), argiva(tokens, bg.replaceAll('.', '-')));
      assert.ok(ratio >= (min === 'TEXT' ? TEXT : UI), `${mode} ${fg} on ${bg}: ${ratio.toFixed(2)}`);
    }
  }
});
