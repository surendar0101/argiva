import { cleanup, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Viewer } from '../../../server/auth/guard';
import { AdminFrame } from './admin-frame';
import { Icon, type IconName } from './icons';
import { PricesBadge } from './prices-badge';

const route = vi.hoisted(() => ({ pathname: '/admin' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));
vi.mock('next/link', () => ({
  default: ({ prefetch, ...props }: ComponentProps<'a'> & { prefetch?: boolean | null }) => <a data-prefetch={String(prefetch)} {...props} />,
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock('../../../app/admin/actions', () => ({ signOutAction: vi.fn() }));

const viewer = (role: Viewer['role']): Viewer => ({ id: 'u1', name: 'Asha Rao', email: 'asha@example.test', role });
const show = (role: Viewer['role'] | null) =>
  render(
    <AdminFrame viewer={role ? viewer(role) : null}>
      <p>The page</p>
    </AdminFrame>,
  );
const part = (name: 'bar' | 'rail' | 'top') => document.querySelector<HTMLElement>(`[data-frame="${name}"]`)!;
/** What is on the bar itself: not what is inside a closed sheet. */
const slots = () => [...part('bar').querySelectorAll(':scope > ul > li')].map((li) => li.querySelector('a, summary, button')!.textContent);

beforeEach(() => {
  route.pathname = '/admin';
});
afterEach(cleanup);

describe('the phone bar', () => {
  it.each([
    ['owner', ['Today', 'Products', 'Add', 'Prices', 'More']],
    ['manager', ['Today', 'Products', 'Add', 'Prices', 'More']],
    ['catalog_editor', ['Today', 'Products', 'Add', 'More']],
  ] as const)('shows %s its slots in order', (role, labels) => {
    show(role);
    expect(slots()).toEqual(labels);
    expect(within(part('bar')).getByRole('link', { name: 'Add' })).toHaveAttribute('href', '/admin/products/new');
  });

  const path = (icon: Element) => icon.querySelector('path')!.getAttribute('d');
  const drawn = (name: IconName, filled = false) => path(render(<Icon name={name} filled={filled} />).container);

  it('marks the current entry, with the filled icon where there is one', () => {
    route.pathname = '/admin/products/new';
    show('owner');
    const current = within(part('bar')).getByRole('link', { name: 'Products' });
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(within(part('bar')).getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current');
    expect(within(part('bar')).getByRole('link', { name: 'Add' })).not.toHaveAttribute('aria-current');
    expect(drawn('products', true)).not.toBe(drawn('products'));
    expect(path(current)).toBe(drawn('products', true));
    expect(path(within(part('bar')).getByRole('link', { name: 'Today' }))).toBe(drawn('today'));
  });

  it('says on More that the current page is inside it', () => {
    route.pathname = '/admin/staff';
    show('owner');
    const more = within(part('bar')).getByRole('button', { name: 'More (current page: People)' });
    expect(more).toHaveAttribute('data-current');
  });

  it('leaves More unmarked when the current page is on the bar', () => {
    route.pathname = '/admin/prices';
    show('owner');
    expect(within(part('bar')).getByRole('button', { name: 'More' })).not.toHaveAttribute('data-current');
  });
});

describe('the side menu', () => {
  const links = () => [...part('rail').querySelectorAll('a')].map((a) => a.textContent);

  it('lists everything an Owner has, grouped, with You at the foot', () => {
    show('owner');
    expect(links()).toEqual(['Today', 'Products', 'Prices', 'Categories', 'Size lists and tags', 'Settings', 'People', 'History', 'Practice', 'Help']);
    expect(within(part('rail')).getByRole('list', { name: 'Shop set-up' })).toBeInTheDocument();
    expect(within(part('rail')).getByRole('list', { name: 'People and records' })).toBeInTheDocument();
    expect(within(part('rail')).getByRole('button', { name: 'You, Asha Rao' })).toBeInTheDocument();
  });

  it('lists only what an Editor has', () => {
    show('catalog_editor');
    expect(links()).toEqual(['Today', 'Products', 'Categories', 'Practice', 'Help']);
  });

  it('marks the current entry', () => {
    route.pathname = '/admin/history';
    show('owner');
    expect(within(part('rail')).getByRole('link', { name: 'History' })).toHaveAttribute('aria-current', 'page');
    expect(part('rail').querySelectorAll('[aria-current]')).toHaveLength(1);
  });
});

describe('the frame', () => {
  it('holds the only main, with a skip link to it, and "Add product" at the top', () => {
    show('owner');
    const main = screen.getByRole('main');
    expect(main).toHaveTextContent('The page');
    expect(screen.getByRole('link', { name: 'Skip to the page' })).toHaveAttribute('href', `#${main.id}`);
    expect(within(part('top')).getByRole('link', { name: 'Add product' })).toHaveAttribute('href', '/admin/products/new');
  });

  it('lets only one sheet be open at a time before any script has run', () => {
    const html = renderToString(
      <AdminFrame viewer={viewer('owner')}>
        <p>x</p>
      </AdminFrame>,
    );
    const names = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('details')].map((box) => box.getAttribute('name'));
    expect(names).toHaveLength(3);
    expect(names[0]).toBeTruthy();
    expect(new Set(names).size).toBe(1);
  });

  it('fetches no page in advance in Practice', () => {
    route.pathname = '/admin/playground';
    show('owner');
    const all = [...document.querySelectorAll('a[href^="/admin"]')];
    expect(all.length).toBeGreaterThan(10);
    expect(all.filter((a) => a.getAttribute('data-prefetch') !== 'false')).toEqual([]);
  });

  it('leaves fetching in advance alone elsewhere', () => {
    show('owner');
    expect(within(part('rail')).getByRole('link', { name: 'Products' })).toHaveAttribute('data-prefetch', 'null');
  });

  it('has no menu for a person with no admin access, only Sign out', () => {
    show(null);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Add/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Sign out']);
  });

  it('can reach every entry and sign out before any script has run', () => {
    const html = renderToString(
      <AdminFrame viewer={viewer('owner')}>
        <p>x</p>
      </AdminFrame>,
    );
    const page = new DOMParser().parseFromString(html, 'text/html');
    const boxes = [...page.querySelectorAll('[data-frame="bar"] details')];
    expect(boxes).toHaveLength(1);
    expect([...boxes[0]!.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Categories', 'Size lists and tags', 'Settings', 'People', 'History', 'Practice', 'Help']);
    expect(page.querySelector('[data-frame="top"] details form button')?.textContent).toBe('Sign out');
    expect(page.querySelector('[data-frame="rail"] details form button')?.textContent).toBe('Sign out');
  });
});

describe('the Prices badge', () => {
  const withBadge = () =>
    render(
      <AdminFrame viewer={viewer('owner')} pricesBadge={<PricesBadge count={12} />}>
        <p>The page</p>
      </AdminFrame>,
    );

  it('stands beside Prices on the bar and the side menu, and leaves the link’s name alone', () => {
    withBadge();
    for (const menu of [part('bar'), part('rail')]) {
      const link = within(menu).getByRole('link', { name: 'Prices' });
      expect(link.closest('li')).toHaveTextContent('12 prices out of date');
      expect(within(menu).getAllByText('12')).toHaveLength(1);
    }
  });

  it('is nothing when every price is up to date', () => {
    const { container } = render(<PricesBadge count={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says price for one', () => {
    const { container } = render(<PricesBadge count={1} />);
    expect(container).toHaveTextContent('1 price out of date');
  });
});
