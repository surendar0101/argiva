import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(__dirname, 'admin.module.css'), 'utf8');
/** The declarations of the first rule whose selector list matches. */
const rule = (selector: RegExp) => css.split('}').find((block) => selector.test(block.split('{')[0] ?? '')) ?? '';

describe('disclosure toggles in the admin', () => {
  it('look tappable: underlined, with a marker, and a touch-sized target', () => {
    const summary = rule(/details[^{]*> summary\s*$/);
    expect(summary).toMatch(/text-decoration:\s*underline/);
    expect(summary).toMatch(/min-height:\s*var\(--argiva-size-tap-min\)/);
    expect(summary).toMatch(/cursor:\s*pointer/);
  });

  it('show with a marker whether they are open or closed', () => {
    expect(rule(/summary::before\s*$/)).toMatch(/content:\s*''/);
    expect(rule(/details\[open\] > summary::before\s*$/)).toMatch(/transform:\s*rotate/);
  });

  it('are shared by every admin screen, not set one by one', () => {
    expect(css).toMatch(/\.screen details/);
    expect(css).toMatch(/\.stepShell details/);
  });
});
