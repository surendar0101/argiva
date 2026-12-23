import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoreSheet } from './more-sheet';
import { You } from './you';

const route = vi.hoisted(() => ({ pathname: '/admin' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));
vi.mock('../../../app/admin/actions', () => ({ signOutAction: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  route.pathname = '/admin';
});

const more = () => screen.getByRole('button', { name: 'More' });

describe('More', () => {
  it('opens as a sheet, grouped', async () => {
    render(<MoreSheet role="owner" />);
    expect(more()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Help' })).not.toBeInTheDocument();
    await userEvent.click(more());
    expect(more()).toHaveAttribute('aria-expanded', 'true');
    const sheet = within(screen.getByRole('dialog', { name: 'More' }));
    expect(sheet.getByRole('list', { name: 'Always' })).toHaveTextContent('PracticeHelp');
    expect(sheet.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('closes with Escape and gives the focus back', async () => {
    render(<MoreSheet role="owner" />);
    await userEvent.click(more());
    await userEvent.tab();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(more()).toHaveAttribute('aria-expanded', 'false');
    expect(more()).toHaveFocus();
  });

  it('closes with its close button', async () => {
    render(<MoreSheet role="owner" />);
    await userEvent.click(more());
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(more()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes after an entry is chosen', async () => {
    render(<MoreSheet role="owner" />);
    await userEvent.click(more());
    await userEvent.click(screen.getByRole('link', { name: 'Help' }));
    expect(more()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on a tap on the link to the page already open', async () => {
    route.pathname = '/admin/help';
    render(<MoreSheet role="owner" />);
    const button = screen.getByRole('button', { name: /^More/ });
    await userEvent.click(button);
    const link = screen.getByRole('link', { name: 'Help' });
    expect(link).toHaveAttribute('aria-current', 'page');
    await userEvent.click(link);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes when the screen crosses 48rem', async () => {
    const listeners = new Set<() => void>();
    const asked = vi.fn(() => ({
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    vi.stubGlobal('matchMedia', asked);
    render(<MoreSheet role="owner" />);
    await userEvent.click(more());
    expect(asked).toHaveBeenCalledWith('(min-width: 48rem)');
    act(() => listeners.forEach((listener) => listener()));
    expect(more()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(listeners.size).toBe(0);
  });

  it('closes on a tap outside the sheet', async () => {
    render(<MoreSheet role="owner" />);
    await userEvent.click(more());
    await userEvent.click(screen.getByRole('dialog'));
    expect(more()).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('You', () => {
  it('shows the name, the role, the Screen choice and Sign out', async () => {
    render(<You name="Asha Rao" role="catalog_editor" />);
    await userEvent.click(screen.getByRole('button', { name: 'You, Asha Rao' }));
    const sheet = within(screen.getByRole('dialog', { name: 'You' }));
    expect(sheet.getByText('Asha Rao')).toBeInTheDocument();
    expect(sheet.getByText('Catalog Editor')).toBeInTheDocument();
    expect(sheet.getByRole('group', { name: 'Screen' })).toBeInTheDocument();
    const out = sheet.getByRole('button', { name: 'Sign out' });
    expect(out.querySelector('svg')).toBeNull();
  });
});
