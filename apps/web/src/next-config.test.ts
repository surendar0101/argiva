import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';

describe('next config', () => {
  it('keeps the image optimiser away from the staff-only photo route and everything but /images', () => {
    const patterns = nextConfig.images?.localPatterns ?? [];
    const allowed = (path: string) => patterns.some((one) => new RegExp(`^${String(one.pathname).replace('**', '.*')}$`).test(path));
    expect(patterns.length).toBeGreaterThan(0);
    expect(allowed('/images/logo.png')).toBe(true);
    expect(allowed('/admin/photo-files/photos/a/b/400.webp')).toBe(false);
    expect(nextConfig.images?.remotePatterns).toEqual([]);
  });
});
