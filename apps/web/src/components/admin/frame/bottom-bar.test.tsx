import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomBar } from './bottom-bar';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const root = () => document.documentElement.style.getPropertyValue('--admin-bottom-bar');

describe('the phone menu', () => {
  it('says how tall it is, as large text makes it taller, and takes that back when it goes', () => {
    let changed = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(run: () => void) {
          changed = run;
        }
        observe() {}
        disconnect() {}
      },
    );
    let height = 57;
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);
    const drawn = render(<BottomBar role="owner" />);
    act(() => changed());
    expect(root()).toBe('57px');
    height = 112;
    act(() => changed());
    expect(root()).toBe('112px');
    drawn.unmount();
    expect(root()).toBe('');
  });

  it('is what the foot of a price screen stands on, until a computer has no phone menu', () => {
    const css = readFileSync(join(__dirname, '../../../modules/prices/rate/rate.module.css'), 'utf8');
    expect(css).toContain('bottom: var(--admin-bottom-bar, calc(64px + env(safe-area-inset-bottom)));');
    expect(css).toMatch(/@media \(min-width: 48rem\) \{\s*\.foot \{\s*bottom: 0;/);
  });

  it('is what the Ready bar stands on', () => {
    const css = readFileSync(join(__dirname, '../../../modules/products/page/ready-bar.module.css'), 'utf8');
    expect(css).toContain('bottom: var(--admin-bottom-bar, calc(64px + env(safe-area-inset-bottom)));');
  });
});
