import { describe, expect, it, vi } from 'vitest';
import { leaveOwnPage } from './own-page';

const at = (framed: boolean, search = '') => {
  const replace = vi.fn();
  const win = { location: { pathname: '/admin/preview/products/abc/frame', search, replace } } as unknown as Window;
  Object.assign(win, { parent: framed ? ({} as Window) : win });
  return { win, replace };
};

describe('the shop page of a preview', () => {
  it('goes to its band page when it is a page of its own, keeping what was asked', () => {
    const { win, replace } = at(false, '?waiting=1');
    leaveOwnPage(win);
    expect(replace).toHaveBeenCalledWith('/admin/preview/products/abc?waiting=1');
  });

  it('stays where it is inside a frame', () => {
    const { win, replace } = at(true);
    leaveOwnPage(win);
    expect(replace).not.toHaveBeenCalled();
  });
});
