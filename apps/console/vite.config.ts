import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The console talks to the API over HTTP, not by importing it: the point of
 * this app is to drive the same routes a reviewer can curl. In development
 * same-origin `/api/*` is proxied to the API; the deployed build overrides the
 * API origin with `VITE_API_URL` (see src/config.ts).
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5_173,
    proxy: {
      '/api': {
        target: process.env['API_PROXY_TARGET'] ?? 'http://127.0.0.1:4000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
