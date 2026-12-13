import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Database tests share one database, so test files must not overlap.
    fileParallelism: false,
    globalSetup: ['tests/support/global-setup.ts'],
    // Neon can take seconds to wake, and every query crosses the network.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      include: ['src/**/*.ts'],
      reporter: ['text', 'html'],
    },
  },
});
