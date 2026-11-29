import { getConfig } from '@argiva/config';
import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const { appEnv, baseUrl } = getConfig();
  const isProduction = appEnv === 'production';

  return {
    rules: {
      userAgent: '*',
      // The admin area is never for search engines (its pages are also marked noindex).
      ...(isProduction ? { allow: '/', disallow: '/admin' } : { disallow: ['/', '/admin'] }),
    },
    sitemap: new URL('/sitemap.xml', baseUrl).toString(),
  };
}
