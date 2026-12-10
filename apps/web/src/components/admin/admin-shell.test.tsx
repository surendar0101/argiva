import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminShell } from './admin-shell';
import { Refused } from './refused';
import { ADMIN_SECTIONS, sectionsFor } from './sections';

vi.mock('../../app/admin/actions', () => ({ signOutAction: vi.fn() }));

const viewer = (role: 'owner' | 'manager' | 'catalog_editor') => ({ id: 'u1', name: 'Asha', email: 'asha@example.test', role });
const nav = () => within(screen.getByRole('navigation', { name: 'Admin menu' }));
const more = () => nav().queryByRole('button', { name: /^More/ });
/** Every entry, as a person finds them: the ones along the bottom, then those under More. */
const menu = async () => {
  const button = more();
  if (button) await userEvent.click(button);
  return nav()
    .getAllByRole('link')
    .map((link) => link.textContent);
};

afterEach(cleanup);

describe('the menu', () => {
  it.each([
    ['owner', ['Home', 'Products', 'Prices', 'Lists', 'Categories', 'History', 'Playground', 'Settings', 'Staff', 'Help']],
    ['manager', ['Home', 'Products', 'Prices', 'Lists', 'Categories', 'History', 'Playground', 'Help']],
    ['catalog_editor', ['Home', 'Products', 'Categories', 'Playground', 'Help']],
  ] as const)('shows %s exactly the sections that exist and the role allows', async (role, labels) => {
    render(<AdminShell viewer={viewer(role)} current="home" title="Home" />);
    expect(await menu()).toEqual(labels);
  });

  it('shows nothing to a role without admin access', () => {
    expect(sectionsFor('support')).toEqual([]);
    expect(sectionsFor('toString')).toEqual([]);
  });

  it('only links to pages that exist', () => {
    expect(ADMIN_SECTIONS.map((s) => s.href)).toEqual([
      '/admin',
      '/admin/products',
      '/admin/prices',
      '/admin/lists',
      '/admin/categories',
      '/admin/history',
      '/admin/playground',
      '/admin/settings',
      '/admin/staff',
      '/admin/help',
    ]);
  });

  it('marks the current page', async () => {
    render(<AdminShell viewer={viewer('owner')} current="staff" title="Staff" />);
    await menu();
    expect(screen.getByRole('link', { name: 'Staff' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('says who is signed in, offers sign out, and has one main heading with a skip link to it', () => {
    render(<AdminShell viewer={viewer('catalog_editor')} current="home" title="Home" />);
    expect(screen.getByText('Asha')).toBeInTheDocument();
    expect(screen.getByText('Catalog Editor')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Home');
    expect(screen.getByRole('link', { name: 'Skip to the page' })).toHaveAttribute('href', `#${screen.getByRole('main').id}`);
  });
});

describe('the phone menu', () => {
  const along = () => within(screen.getByRole('navigation', { name: 'Admin menu' }).querySelector('ul')!).getAllByRole('link');
  const bottomRow = () => along().filter((link) => !link.closest('[data-more-panel]')).map((link) => link.textContent);

  it('is one row: Home, Products and Prices, with the rest under More', async () => {
    render(<AdminShell viewer={viewer('owner')} current="home" title="Home" />);
    expect(bottomRow()).toEqual(['Home', 'Products', 'Prices']);
    expect(more()).toHaveAttribute('aria-expanded', 'false');
    // Closed, the other entries are not in the page for a screen reader.
    expect(screen.queryByRole('link', { name: 'Playground' })).not.toBeInTheDocument();
    await userEvent.click(more()!);
    expect(more()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Playground' })).toBeVisible();
  });

  it('only puts what the role has along the bottom', () => {
    render(<AdminShell viewer={viewer('catalog_editor')} current="home" title="Home" />);
    expect(bottomRow()).toEqual(['Home', 'Products']);
  });

  it('closes with Escape and puts focus back on More', async () => {
    render(<AdminShell viewer={viewer('owner')} current="home" title="Home" />);
    await userEvent.click(more()!);
    await userEvent.tab();
    expect(screen.getByRole('link', { name: 'Lists' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(more()).toHaveAttribute('aria-expanded', 'false');
    expect(more()).toHaveFocus();
  });

  it('closes after an entry is chosen', async () => {
    render(<AdminShell viewer={viewer('owner')} current="home" title="Home" />);
    await userEvent.click(more()!);
    await userEvent.click(screen.getByRole('link', { name: 'Help' }));
    expect(more()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes when the person taps elsewhere', async () => {
    render(
      <>
        <AdminShell viewer={viewer('owner')} current="home" title="Home" />
        <p>Elsewhere</p>
      </>,
    );
    await userEvent.click(more()!);
    await userEvent.click(screen.getByText('Elsewhere'));
    expect(more()).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows which section is current when it is under More', async () => {
    render(<AdminShell viewer={viewer('owner')} current="staff" title="Staff" />);
    expect(more()).toHaveAccessibleName('More (current page: Staff)');
    expect(more()).toHaveAttribute('data-current');
    await userEvent.click(more()!);
    expect(screen.getByRole('link', { name: 'Staff' })).toHaveAttribute('aria-current', 'page');
  });

  it('does not call More current when the current section is along the bottom', () => {
    render(<AdminShell viewer={viewer('owner')} current="prices" title="Prices" />);
    expect(more()).toHaveAccessibleName('More');
    expect(more()).not.toHaveAttribute('data-current');
    expect(screen.getByRole('link', { name: 'Prices' })).toHaveAttribute('aria-current', 'page');
  });

  it('still reaches every entry before any script has run', () => {
    const html = renderToString(<AdminShell viewer={viewer('owner')} current="home" title="Home" />);
    expect(html).toContain('<details');
    expect(html).toContain('<summary');
    for (const label of ['Home', 'Products', 'Prices', 'Lists', 'Categories', 'History', 'Playground', 'Settings', 'Staff', 'Help']) {
      expect(html).toMatch(new RegExp(`<a [^>]*>${label}</a>`));
    }
  });
});

describe('Refused', () => {
  it('says plainly that the page cannot be opened, with the person’s own menu', async () => {
    render(<Refused viewer={viewer('manager')} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('You cannot open this page');
    expect(await menu()).toEqual(['Home', 'Products', 'Prices', 'Lists', 'Categories', 'History', 'Playground', 'Help']);
  });

  it('works for someone with no admin access: no menu, but sign out', () => {
    render(<Refused viewer={null} />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });
});
