import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The product screens have sections and Quick add, no numbered steps: nothing staff read names one. */
const FILES = [
  'app/admin/(signed-in)/help/page.tsx',
  'app/admin/(signed-in)/products/[id]/price/page.tsx',
  'components/admin/guide/steps.ts',
  'components/admin/products/price-step.tsx',
  'lib/refusal-messages.ts',
];

const words = (file: string) =>
  readFileSync(join(__dirname, '../../..', file), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');

describe('words about products', () => {
  it.each(FILES)('%s names no old step', (file) => {
    expect(words(file).match(/\bsteps? [1-5]\b|\bPrice step\b|\bRestore it\b/gi)).toBeNull();
  });
});
