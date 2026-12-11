import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';

const status = vi.hoisted(() => ({ pending: false }));
vi.mock('next/link', async () => {
  const actual = await vi.importActual<typeof import('next/link')>('next/link');
  return { ...actual, default: actual.default, useLinkStatus: () => status };
});

import { TapLink } from './tap-link';

afterEach(() => {
  cleanup();
  status.pending = false;
});

describe('TapLink', () => {
  test('is a link with its text and no pending mark at rest', () => {
    render(<TapLink href="/faq">FAQ</TapLink>);
    const link = screen.getByRole('link', { name: 'FAQ' });
    expect(link).toHaveAttribute('href', '/faq');
    expect(link.querySelector('[data-pending]')).toBeNull();
  });

  test('marks itself pending while the page loads', () => {
    status.pending = true;
    render(<TapLink href="/faq">FAQ</TapLink>);
    expect(screen.getByRole('link', { name: 'FAQ' }).querySelector('[data-pending]')).not.toBeNull();
  });
});
