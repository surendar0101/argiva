import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'e2e/**/*.test.ts'],
    // Integration tests need a real database: pnpm test:integration.
    exclude: [...configDefaults.exclude, 'src/**/*.integration.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
  },
});
