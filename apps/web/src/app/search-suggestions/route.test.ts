import { beforeEach, describe, expect, test, vi } from 'vitest';
import { catalogProduct } from '../../../test/shop-fixtures';
import { getSearchSuggestions } from '../../lib/catalog';
import type { SearchSuggestions } from '../../lib/search-suggestions';
import * as route from './route';

vi.mock('../../lib/catalog', () => ({ getSearchSuggestions: vi.fn() }));

const ask = (q?: string) => route.GET(new Request(`http://shop.test/search-suggestions${q === undefined ? '' : `?q=${encodeURIComponent(q)}`}`));

beforeEach(() => {
  vi.mocked(getSearchSuggestions).mockReset();
});

describe('GET /search-suggestions', () => {
  test('answers only GET', () => {
    expect(Object.keys(route).filter((name) => /^(POST|PUT|PATCH|DELETE)$/.test(name))).toEqual([]);
  });

  test('gives only what the panel shows: no ids, stock or staff data', async () => {
    vi.mocked(getSearchSuggestions).mockResolvedValue({
      products: [
        catalogProduct({
          id: 'secret-id',
          name: 'Ghungroo anklets',
          slug: 'ghungroo-anklets',
          price: { paise: 210825, wasPaise: null, from: false },
          photo: { src: '/photos/a/1200.webp', srcSet: '/photos/a/400.webp 400w, /photos/a/1200.webp 1200w', width: 1200, height: 900, alt: 'x', sample: true },
        }),
      ],
      collections: [{ slug: 'anklets', name: 'Anklets' }],
    });
    const response = await ask('ankelt');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      products: [{ slug: 'ghungroo-anklets', name: 'Ghungroo anklets', price: { paise: 210825, wasPaise: null, from: false }, thumb: '/photos/a/400.webp', sample: true }],
      collections: [{ slug: 'anklets', name: 'Anklets' }],
    });
    expect(getSearchSuggestions).toHaveBeenCalledWith('ankelt');
  });

  test('has a null thumb and sample false for a product with no photo', async () => {
    vi.mocked(getSearchSuggestions).mockResolvedValue({ products: [catalogProduct({ slug: 'plain', name: 'Plain', price: null, photo: null })], collections: [] });
    const body = (await (await ask('plain')).json()) as SearchSuggestions;
    expect(body.products[0]).toEqual({ slug: 'plain', name: 'Plain', price: null, thumb: null, sample: false });
  });

  test.each([[undefined], [''], ['a'], [' a '], ['x'.repeat(61)]])('answers empty lists without asking the database for %j', async (q) => {
    const response = await ask(q);
    expect(await response.json()).toEqual({ products: [], collections: [] });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(getSearchSuggestions).not.toHaveBeenCalled();
  });

  test('reads 60 characters as long enough to ask, after trimming', async () => {
    vi.mocked(getSearchSuggestions).mockResolvedValue({ products: [], collections: [] });
    await ask(`  ${'x'.repeat(60)}  `);
    expect(getSearchSuggestions).toHaveBeenCalledWith('x'.repeat(60));
  });

  test('says 500, with nothing about the fault, when the database fails', async () => {
    vi.mocked(getSearchSuggestions).mockImplementation(() => {
      throw new Error('password authentication failed for user "argiva"');
    });
    const response = await ask('anklet');
    expect(response.status).toBe(500);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).not.toMatch(/password|argiva/);
  });
});
