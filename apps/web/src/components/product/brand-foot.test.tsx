import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { getConfig } from '@argiva/config';
import { TAGLINE } from '../../lib/seo';
import { BrandFoot } from './brand-foot';

vi.mock('@argiva/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@argiva/config')>();
  return { ...actual, getConfig: vi.fn(actual.getConfig) };
});

const collections = [
  { id: 'c1', name: 'Chains & Pendants', slug: 'chains-and-pendants', description: null },
  { id: 'c2', name: 'Anklets — Our Heritage Collection', slug: 'anklets', description: null },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BrandFoot', () => {
  test('says whose shop this is: the tagline and a line of the positioning statement', () => {
    render(<BrandFoot collections={collections} />);
    expect(screen.getByText(TAGLINE)).toBeInTheDocument();
    expect(
      screen.getByText(
        'ARGIVA Silvers is a third-generation family silver jewellery business bringing traditional craftsmanship into the modern world.',
      ),
    ).toBeInTheDocument();
  });

  test('links each collection by name, then all silver and the story', () => {
    render(<BrandFoot collections={collections} />);
    expect(screen.getByRole('link', { name: 'Chains & Pendants' })).toHaveAttribute('href', '/collections/chains-and-pendants');
    expect(screen.getByRole('link', { name: 'Anklets' })).toHaveAttribute('href', '/collections/anklets');
    expect(screen.getByRole('link', { name: 'Shop all silver' })).toHaveAttribute('href', '/shop');
    expect(screen.getByRole('link', { name: 'Get to know ARGIVA' })).toHaveAttribute('href', '/our-story');
  });

  test('shows Instagram from the configured address', () => {
    render(<BrandFoot collections={collections} />);
    expect(screen.getByRole('link', { name: 'Follow us on Instagram' })).toHaveAttribute(
      'href',
      getConfig().instagramUrl,
    );
  });

  test('leaves Instagram out when no address is set', () => {
    const config = { ...getConfig() };
    delete config.instagramUrl;
    vi.mocked(getConfig).mockReturnValue(config);
    render(<BrandFoot collections={collections} />);
    expect(screen.queryByText(/instagram/i)).not.toBeInTheDocument();
  });

  test('has no empty list with no collections', () => {
    const { container } = render(<BrandFoot collections={[]} />);
    expect(container.querySelectorAll('ul:empty, li:empty')).toHaveLength(0);
    expect(screen.queryByRole('heading', { name: 'Collections' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop all silver' })).toBeInTheDocument();
  });
});
