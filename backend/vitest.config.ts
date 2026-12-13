import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Database tests share one database, so test files must not overlap.
    fileParallelism: false,
    coverage: {
      include: ['src/**/*.ts'],
      reporter: ['text', 'html'],
    },
  },
});
