import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PageHeader } from './page-header';
import { PageSkeleton } from './page-skeleton';
import { Waiting } from './waiting';

afterEach(cleanup);

const css = readFileSync(join(__dirname, 'frame.module.css'), 'utf8');

describe('the page header', () => {
  it('is one h1 with the title, and the action beside it', () => {
    render(<PageHeader title="Products" action={<button type="button">Add</button>} />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual(['Products']);
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
  });
});

describe('the loading skeleton', () => {
  it.each(['list', 'form', 'cards'] as const)('holds "Loading" once, and shows nothing else to a screen reader (%s)', (kind) => {
    const { container } = render(<PageSkeleton kind={kind} />);
    expect(container.textContent).toBe('Loading');
    // The frame announces it: a region that arrives already filled is often not read out.
    expect(screen.queryByRole('status')).toBeNull();
    const shapes = container.querySelector('[aria-hidden="true"]')!;
    expect(shapes.children.length).toBeGreaterThan(0);
    expect(shapes.textContent).toBe('');
  });

  it('is announced by a region that was there before it', () => {
    const page = (loading: boolean) => (
      <>
        <Waiting />
        {loading ? <PageSkeleton kind="list" /> : null}
      </>
    );
    const { rerender } = render(page(false));
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    rerender(page(true));
    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Loading');
    rerender(page(false));
    expect(region.textContent).toBe('');
  });

  it('draws each kind differently', () => {
    const html = (['list', 'form', 'cards'] as const).map((kind) => render(<PageSkeleton kind={kind} />).container.innerHTML);
    expect(new Set(html).size).toBe(3);
  });

  it('moves only for people who have not asked for less motion', () => {
    const [still, moving, ...rest] = css.split('@media (prefers-reduced-motion: no-preference)');
    expect(rest).toEqual([]);
    expect(still).not.toMatch(/animation|transition/);
    expect(moving).toMatch(/animation:\s*pulse 1\.2s/);
  });
});
