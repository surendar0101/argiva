import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = (name: string) => readFileSync(join(__dirname, name), 'utf8');
const rule = (source: string, selector: string) => {
  const match = source.match(new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`no rule for ${selector}`);
  return match[1]!;
};

describe('shop type', () => {
  it('never lets the browser fake a bold, which makes hollow, faded letters in the display face', () => {
    expect(rule(css('shop-look.module.css'), '.look')).toMatch(/font-synthesis-weight:\s*none/);
  });

  it('sets the footer headings in the display weight, the only weight the display face has', () => {
    const footer = css('site-footer.module.css');
    for (const selector of ['.brandName', '.linksTitle']) {
      expect(rule(footer, selector), selector).toMatch(/font-weight:\s*var\(--argiva-font-weight-display\)/);
    }
  });
});
