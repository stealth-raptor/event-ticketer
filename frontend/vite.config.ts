import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The browser talks to one origin; the dev server forwards API calls.
    proxy: { '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000' },
  },
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost:5173' } },
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.tsx'],
    // A fixed zone, so date conversions give the same answer on every machine.
    env: { TZ: 'Asia/Kolkata' },
    coverage: { include: ['src/**/*.{ts,tsx}'] },
  },
});
