import type { NextConfig } from 'next';
import path from 'node:path';
import { headerRules } from './src/security-headers';

const nextConfig: NextConfig = {
  output: 'standalone',
  // Trace files from the monorepo root so workspace packages land in the standalone output.
  // next build always runs with apps/web as the working directory.
  outputFileTracingRoot: path.resolve(process.cwd(), '../..'),
  transpilePackages: ['@argiva/ui', '@argiva/config'],
  poweredByHeader: false,
  // The app shows its own pictures without the optimiser. Naming where it may read from keeps it from
  // being pointed at the staff-only photo route, whose answers must not be cached for others.
  images: { localPatterns: [{ pathname: '/images/**' }], remotePatterns: [] },
  headers: () => Promise.resolve(headerRules(process.env.NODE_ENV === 'development')),
};

export default nextConfig;
