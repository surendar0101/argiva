import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { getConfig } from '@argiva/config';
import { getCategories } from '../../lib/catalog';
import { getWhatsapp } from '../../server/shop-settings';
import { SiteFooter } from './site-footer';

vi.mock('@argiva/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@argiva/config')>();
  return { ...actual, getConfig: vi.fn(actual.getConfig) };
});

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

  test('shows the Instagram name as plain text, not styled like a link, when there is no profile address', async () => {
    const { instagramUrl: _unused, ...rest } = getConfig();
    void _unused;
    vi.mocked(getConfig).mockReturnValue(rest);
    try {
      render(await SiteFooter());
      expect(screen.queryByRole('link', { name: /instagram/i })).not.toBeInTheDocument();
      const text = screen.getByText('Instagram: @argiva_silvers');
      expect(text.className).not.toMatch(/socialLink/);
      const css = readFileSync(join(__dirname, 'site-footer.module.css'), 'utf8');
      expect(css.match(/\.socialText\s*{[^}]*}/)?.[0]).not.toMatch(/underline/);
    } finally {
      vi.mocked(getConfig).mockRestore();
    }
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

  test('names a collection by its short name, the lead collection first', async () => {
    vi.mocked(getCategories).mockResolvedValue([
      { id: 'c1', name: 'Rings', slug: 'rings', description: null },
      { id: 'c2', name: 'Anklets — Our Heritage Collection', slug: 'anklets', description: null },
    ]);
    render(await SiteFooter());
    const links = screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/collections/'));
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Anklets', '/collections/anklets'],
      ['Rings', '/collections/rings'],
    ]);
  });

  test('wears the night sky with light text, keeps links underlined and focus visible', () => {
    const css = readFileSync(join(__dirname, 'site-footer.module.css'), 'utf8');
    expect(css).toMatch(/\.footer\s*\{[^}]*background:\s*var\(--argiva-color-sky-top\)/);
    expect(css).toMatch(/\.footer\s*\{[^}]*color:\s*var\(--argiva-color-text-inverse\)/);
    expect(css).toMatch(/\.link[^{]*\{[^}]*text-decoration:\s*underline/);
    expect(css).toMatch(/:focus-visible/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(/);
  });

  test('the light text is at least 4.5:1 on the night sky in every look', () => {
    const look = (id: string) => readFileSync(join(__dirname, `../../../../../packages/design-tokens/dist/css/themes/${id}.css`), 'utf8');
    const value = (css: string, name: string) => new RegExp(`--argiva-color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1] ?? '';
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    for (const id of ['chandni', 'warm-craft', 'quiet-luxury', 'modern-bold']) {
      const css = look(id);
      const sky = value(css, 'sky-top');
      expect(ratio(value(css, 'text-inverse'), sky), id).toBeGreaterThanOrEqual(4.5);
      expect(ratio(value(css, 'text-inverse-muted'), sky), id).toBeGreaterThanOrEqual(4.5);
    }
  });
});
