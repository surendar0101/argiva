import { getConfig } from '@argiva/config';
import '@argiva/ui/fonts';
import '@argiva/ui/global.css';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { buildSiteMetadata } from '../lib/seo';
import { ThemeProvider } from './theme-provider';

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const config = getConfig();
  return buildSiteMetadata(config.baseUrl, config.appEnv === 'production');
}

/**
 * The document shared by the shop and the admin: fonts, global styles and the theme. The shop's
 * header, footer and cart are in `(shop)/layout.tsx`.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  const config = getConfig();
  return (
    <html lang="en-IN" data-theme={config.defaultThemeId}>
      <body>
        <ThemeProvider themeId={config.defaultThemeId}>{children}</ThemeProvider>
      </body>
    </html>
  );
}
