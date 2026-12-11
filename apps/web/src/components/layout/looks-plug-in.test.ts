import { themeIds } from '@argiva/design-tokens';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const roots = ['apps/web/src/app', 'apps/web/src/components', 'packages/ui/src/components'].map((r) =>
  path.resolve(__dirname, '../../../../..', r),
);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe('looks plug in', () => {
  it('no shop or ui source names a look, so a new look needs no code change', () => {
    const hits = roots
      .flatMap(files)
      .filter((f) => {
        const text = readFileSync(f, 'utf8');
        return themeIds.some((id) => text.includes(id));
      })
      .map((f) => path.relative(path.resolve(__dirname, '../../../../..'), f));
    expect(hits).toEqual([]);
  });
});
