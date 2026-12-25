import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every link between admin screens carries `<LinkPending />`, so that a tap is seen to be taken. */
const src = join(__dirname, '../../..');
const ROOTS = ['app/admin', 'components/admin', 'modules'];

/** Links that may go without the mark, and why. A link that opens a new tab needs none. */
const EXCEPTIONS: Record<string, string> = {
  // It only hands its props to `Link` (or to a plain `a` in Practice): its callers carry the mark.
  'modules/products/nav.tsx': 'the wrapper itself',
  // Links between made-up screens drawn from this device: nothing is waited for.
  'components/admin/playground/': 'Practice',
};

/** Kept with Practice, but drawn on the real price page. */
const ON_A_REAL_PAGE = 'components/admin/playground/products/try-in-playground.tsx';

const files = ROOTS.flatMap((root) =>
  (readdirSync(join(src, root), { recursive: true }) as string[])
    .filter((name) => name.endsWith('.tsx') && !name.endsWith('.test.tsx'))
    .map((name) => join(src, root, name)),
);

const code = (file: string) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');

describe('admin links', () => {
  it('each show that a tap was taken', () => {
    const bare = files.flatMap((file) => {
      const name = relative(src, file);
      if (name !== ON_A_REAL_PAGE && Object.keys(EXCEPTIONS).some((one) => name.startsWith(one))) return [];
      const text = code(file);
      const links = text.match(/<(Link|ProductLink)[\s>][\s\S]*?<\/\1>/g) ?? [];
      // A plain anchor to an admin screen loads a whole page, and has no way to show the mark.
      const anchors = text.match(/<a\s[^>]*href=["'{`]+\/admin[^>]*>/g) ?? [];
      return [
        ...links.filter((link) => !link.includes('<LinkPending') && !link.includes('target="_blank"')),
        ...anchors.filter((anchor) => !anchor.includes('target="_blank"')),
      ].map((link) => `${name}: ${link.replace(/\s+/g, ' ').slice(0, 90)}`);
    });
    expect(bare).toEqual([]);
  });

  it('are found at all', () => {
    expect(files.filter((file) => /<(Link|ProductLink)[\s>]/.test(code(file))).length).toBeGreaterThan(15);
  });
});
