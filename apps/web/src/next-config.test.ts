import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';
import { MAX_PHOTO_BYTES } from './lib/photo-files';

describe('next config', () => {
  it('keeps the image optimiser away from the staff-only photo route and everything but /images', () => {
    const patterns = nextConfig.images?.localPatterns ?? [];
    const allowed = (path: string) => patterns.some((one) => new RegExp(`^${String(one.pathname).replace('**', '.*')}$`).test(path));
    expect(patterns.length).toBeGreaterThan(0);
    expect(allowed('/images/logo.png')).toBe(true);
    expect(allowed('/admin/photo-files/photos/a/b/400.webp')).toBe(false);
    expect(nextConfig.images?.remotePatterns).toEqual([]);
  });

  it('keeps photo uploads within the proxy body limit, or the proxy would silently truncate them', () => {
    // Uploads to the photo route pass through the proxy (for the edge gate), and Next buffers the
    // body up to this limit, cutting off anything larger. 10 MiB is Next's default.
    const limit = 10 * 1024 * 1024;
    expect((nextConfig as { experimental?: { proxyClientMaxBodySize?: unknown } }).experimental?.proxyClientMaxBodySize).toBeUndefined();
    expect(MAX_PHOTO_BYTES).toBeLessThanOrEqual(limit);
  });
});
