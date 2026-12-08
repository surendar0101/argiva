import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminShell } from './admin-shell';
import { Refused } from './refused';
import { ADMIN_SECTIONS, sectionsFor } from './sections';

vi.mock('../../app/admin/actions', () => ({ signOutAction: vi.fn() }));

const viewer = (role: 'owner' | 'manager' | 'catalog_editor') => ({ id: 'u1', name: 'Asha', email: 'asha@example.test', role });
const menu = () =>
  within(screen.getByRole('navigation', { name: 'Admin menu' }))
    .getAllByRole('link')
    .map((link) => link.textContent);

afterEach(cleanup);

describe('the menu', () => {
  it.each([
    ['owner', ['Home', 'Products', 'Lists', 'Categories', 'Playground', 'Settings', 'Staff', 'Help']],
    ['manager', ['Home', 'Products', 'Lists', 'Categories', 'Playground', 'Help']],
    ['catalog_editor', ['Home', 'Products', 'Categories', 'Playground', 'Help']],
  ] as const)('shows %s exactly the sections that exist and the role allows', (role, labels) => {
    render(<AdminShell viewer={viewer(role)} current="home" title="Home" />);
    expect(menu()).toEqual(labels);
  });

  it('shows nothing to a role without admin access', () => {
    expect(sectionsFor('support')).toEqual([]);
    expect(sectionsFor('toString')).toEqual([]);
  });

  it('only links to pages that exist', () => {
    expect(ADMIN_SECTIONS.map((s) => s.href)).toEqual([
      '/admin',
      '/admin/products',
      '/admin/lists',
      '/admin/categories',
      '/admin/playground',
      '/admin/settings',
      '/admin/staff',
      '/admin/help',
    ]);
  });

  it('marks the current page', () => {
    render(<AdminShell viewer={viewer('owner')} current="staff" title="Staff" />);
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

describe('Refused', () => {
  it('says plainly that the page cannot be opened, with the person’s own menu', () => {
    render(<Refused viewer={viewer('manager')} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('You cannot open this page');
    expect(menu()).toEqual(['Home', 'Products', 'Lists', 'Categories', 'Playground', 'Help']);
  });

  it('works for someone with no admin access: no menu, but sign out', () => {
    render(<Refused viewer={null} />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });
});
