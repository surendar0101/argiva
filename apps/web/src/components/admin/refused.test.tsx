import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminFrame } from './frame/admin-frame';
import { Refused } from './refused';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/settings' }));
vi.mock('../../app/admin/actions', () => ({ signOutAction: vi.fn() }));

const viewer = { id: 'u1', name: 'Asha', email: 'asha@example.test', role: 'manager' as const };

afterEach(cleanup);

describe('Refused', () => {
  it('says plainly that the page cannot be opened, with the person’s own menu and a way to Today', () => {
    render(
      <AdminFrame viewer={viewer}>
        <Refused viewer={viewer} />
      </AdminFrame>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('You cannot open this page');
    const rail = within(document.querySelector<HTMLElement>('[data-frame="rail"]')!);
    expect(rail.getAllByRole('link').map((link) => link.textContent)).toEqual(['Today', 'Products', 'Prices', 'Categories', 'Size lists and tags', 'History', 'Practice', 'Help']);
    expect(screen.getByRole('link', { name: 'Go to Today' })).toHaveAttribute('href', '/admin');
  });

  it('works for someone with no admin access: no menu, but sign out', () => {
    render(
      <AdminFrame viewer={null}>
        <Refused viewer={null} />
      </AdminFrame>,
    );
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });
});
