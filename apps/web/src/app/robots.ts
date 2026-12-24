import { getConfig } from '@argiva/config';
import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const { appEnv, baseUrl } = getConfig();
  const isProduction = appEnv === 'production';

  return {
    rules: {
      userAgent: '*',
      // The admin area (its pages are also marked noindex) and the search box's data are never for search engines.
      ...(isProduction ? { allow: '/', disallow: ['/admin', '/api/admin', '/search-suggestions'] } : { disallow: ['/', '/admin', '/api/admin'] }),
    },
    sitemap: new URL('/sitemap.xml', baseUrl).toString(),
  };
}
