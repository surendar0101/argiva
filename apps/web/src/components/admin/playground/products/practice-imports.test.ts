import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const HERE = resolve(process.cwd(), 'src/components/admin/playground/products');
const DESKS = ['practice-desk.ts', 'practice-price-desk.ts', 'practice-bulk-desk.ts', 'practice-answers.ts', 'batch-actions.ts'];
/** The screens themselves, which draw the real ones. */
const SCREENS = ['products-practice.tsx', '../playground.tsx'];

/** What a file needs when it runs: type-only imports are erased. */
function imports(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  const found = source.matchAll(/^(?:import|export)\s+(?!type[\s{])(?:[^'";]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm);
  return [...found].map(([, path]) => {
    const base = resolve(dirname(file), path!);
    return [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')].find((one) => /\.(tsx?|css)$/.test(one) && existsSync(one))!;
  });
}

describe('the practice desks and screens', () => {
  it('reach no server action and nothing of the server', () => {
    const seen = new Set<string>();
    const look = (file: string) => {
      if (seen.has(file) || !/\.tsx?$/.test(file)) return;
      seen.add(file);
      imports(file).forEach(look);
    };
    const entries = [...DESKS, ...SCREENS];
    entries.forEach((name) => look(join(HERE, name)));
    expect(seen.size).toBeGreaterThan(entries.length);
    const names = [...seen].map((file) => relative(resolve(process.cwd(), 'src'), file));
    expect(names.filter((name) => /^(app|server)\//.test(name))).toEqual([]);
    expect([...seen].filter((file) => /^\s*['"]use server['"]/m.test(readFileSync(file, 'utf8')))).toEqual([]);
  });
});
