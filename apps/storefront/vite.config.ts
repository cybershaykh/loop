import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5_174,
    proxy: {
      '/api': {
        // Same-origin `/api/*` in development; the browser build overrides the
        // API origin with VITE_API_URL (see src/config.ts).
        target: process.env['API_PROXY_TARGET'] ?? 'http://127.0.0.1:4000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});

