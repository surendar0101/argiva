import js from '@eslint/js';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import { existsSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import tseslint from 'typescript-eslint';

// eslint-config-next loads `next` (its Babel parser) on import, so it can only load once apps/web installs Next.
const nextVitals = existsSync('apps/web/package.json')
  ? (await import('eslint-config-next/core-web-vitals')).default
  : [];

// A screen module keeps to itself. A path pattern cannot say this: from inside a module, a neighbour is
// only `../../name`, so each import is followed to where it leads.
const MODULES = resolve(import.meta.dirname, 'apps/web/src/modules') + sep;
const moduleOf = (path) => (path.startsWith(MODULES) ? path.slice(MODULES.length).split(sep)[0] : null);
const ownModuleOnly = {
  meta: { type: 'problem', schema: [], messages: { other: 'A module may not import from another module ({{name}}).' } },
  create(context) {
    const own = moduleOf(context.filename);
    const check = ({ source }) => {
      if (typeof source?.value !== 'string' || !source.value.startsWith('.')) return;
      const name = moduleOf(resolve(dirname(context.filename), source.value));
      if (own && name && name !== own) context.report({ node: source, messageId: 'other', data: { name } });
    };
    return { ImportDeclaration: check, ImportExpression: check, ExportNamedDeclaration: check, ExportAllDeclaration: check };
  },
};

export default defineConfig([
  globalIgnores([
    '**/node_modules/**', '**/dist/**', '**/.next/**', '**/.turbo/**',
    '**/next-env.d.ts', '**/playwright-report/**', '**/test-results/**', 'sdd/**', '.github/skills/**', '.claude/**', '.agents/**', '.ua/**',
  ]),
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  { files: ['apps/web/**/*.{js,mjs,ts,tsx}'], extends: [nextVitals], settings: { next: { rootDir: 'apps/web' } } },
  {
    files: ['packages/ui/src/**/*.tsx', 'apps/ui-preview/src/**/*.tsx'],
    extends: [jsxA11y.flatConfigs.recommended, reactHooks.configs.flat.recommended],
  },
  {
    // Phase 1 ButtonLink: children reach <a> through {...rest}, which the rule cannot see.
    files: ['packages/ui/src/components/Button/Button.tsx'],
    rules: { 'jsx-a11y/anchor-has-content': 'off' },
  },
  {
    // ADR 0012: only @argiva/config reads the environment.
    files: ['apps/*/src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}'],
    ignores: ['packages/config/**', 'apps/web/src/instrumentation.ts'],
    rules: {
      'no-restricted-properties': ['error', {
        object: 'process', property: 'env',
        message: 'Read settings through @argiva/config (ADR 0012).',
      }],
    },
  },
  {
    files: ['apps/web/src/modules/**/*.{ts,tsx}'],
    plugins: { argiva: { rules: { 'own-module-only': ownModuleOnly } } },
    rules: { 'argiva/own-module-only': 'error' },
  },
  {
    // ADR 0022: how the shop works must not depend on how it looks.
    files: ['apps/web/src/lib/**/*.{ts,tsx}', 'apps/web/src/server/**/*.{ts,tsx}', 'packages/domain/src/**/*.{ts,tsx}', 'packages/pricing/src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          regex: '(^|/)(components|modules|app)(/|$)|^@argiva/ui(/|$)|\\.css$',
          message: 'Rules must not depend on screens: see docs/adr/0022-shop-core-and-looks.md.',
        }],
      }],
    },
  },
]);
