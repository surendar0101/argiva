import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeaveGuard, unlessTyped } from './leave-guard';

afterEach(cleanup);

const LINK = '/admin/products';

function show(atRisk = () => true) {
  const fallback = vi.fn();
  render(
    <>
      <a href={LINK}>Products</a>
      <LeaveGuard atRisk={atRisk} fallback={fallback} snapshot={() => 12}>
        {(count, leaving) => (
          <div role="dialog" aria-label={`${count} prices not published.`}>
            <button type="button" onClick={leaving.stay}>
              Stay
            </button>
            <button type="button" onClick={leaving.leave}>
              Leave without publishing
            </button>
          </div>
        )}
      </LeaveGuard>
    </>,
  );
}
const tap = (element: HTMLElement) => act(() => void fireEvent.click(element));

describe('LeaveGuard', () => {
  it('holds what would drop the work, until told to leave', () => {
    show();
    const run = vi.fn();
    act(() => unlessTyped(run));
    expect(run).not.toHaveBeenCalled();
    tap(screen.getByRole('button', { name: 'Stay' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => unlessTyped(run));
    tap(screen.getByRole('button', { name: 'Leave without publishing' }));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('asks before a link in the admin and before the tab closes', () => {
    show();
    tap(screen.getByRole('link', { name: 'Products' }));
    expect(screen.getByRole('dialog', { name: '12 prices not published.' })).toBeInTheDocument();
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
  });

  it('lets everything go when nothing is at risk', () => {
    show(() => false);
    const run = vi.fn();
    act(() => unlessTyped(run));
    expect(run).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
