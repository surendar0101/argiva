import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { getCategories } from '../../lib/catalog';
import { getWhatsapp } from '../../server/shop-settings';
import { SiteFooter } from './site-footer';

vi.mock('../../lib/catalog', () => ({
  getCategories: vi.fn(),
}));

vi.mock('../../server/shop-settings', () => ({
  getWhatsapp: vi.fn(),
}));

afterEach(cleanup);

describe('SiteFooter', () => {
  beforeEach(() => {
    vi.mocked(getWhatsapp).mockResolvedValue(null);
    vi.mocked(getCategories).mockResolvedValue([
      {
        id: 'category-1',
        name: 'Chains & Pendants',
        slug: 'chains-and-pendants',
        description: null,
      },
    ]);
  });

  test('uses the active category slug for collection links', async () => {
    render(await SiteFooter());

    expect(screen.getByRole('link', { name: 'Chains & Pendants' })).toHaveAttribute(
      'href',
      '/collections/chains-and-pendants',
    );
  });

  test('keeps a collections link when no active categories exist', async () => {
    vi.mocked(getCategories).mockResolvedValueOnce([]);

    render(await SiteFooter());

    expect(screen.getByRole('link', { name: 'Shop All Collections' })).toHaveAttribute(
      'href',
      '/collections',
    );
  });

  test('offers Ask on WhatsApp when it is on', async () => {
    vi.mocked(getWhatsapp).mockResolvedValue({ number: '919876543210' });
    render(await SiteFooter());
    const link = screen.getByRole('link', { name: 'Ask on WhatsApp' });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(link).toHaveAttribute('target', '_blank');
  });

  test('leaves no empty list item or gap when it is off', async () => {
    const { container } = render(await SiteFooter());
    expect(container.querySelectorAll('li:empty, ul:empty, h3 + :empty')).toHaveLength(0);
    expect(container.querySelector('[class*="social"]')?.children.length).toBe(1);
  });

  test('uses the configured Instagram profile URL', async () => {
    render(await SiteFooter());

    expect(screen.getByRole('link', { name: 'Follow us on Instagram' })).toHaveAttribute(
      'href',
      'https://www.instagram.com/argiva_silvers/',
    );
  });

  test('links all eight policy pages and does not expose a broken WhatsApp URL', async () => {
    render(await SiteFooter());

    for (const href of [
      '/policies/terms',
      '/policies/privacy',
      '/policies/shipping',
      '/policies/returns',
      '/policies/cancellation',
      '/policies/care',
      '/policies/cookies',
      '/policies/contact-disclosures',
    ]) {
      expect(document.querySelector(`a[href="${href}"]`)).not.toBeNull();
    }

    expect(screen.queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/WhatsApp/);
    expect(document.body.textContent).not.toContain('TODO(owner)');
  });
});
