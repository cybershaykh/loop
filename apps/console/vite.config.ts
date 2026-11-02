import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The console talks to the API over HTTP, not by importing it: the point of
 * this app is to drive the same routes a reviewer can curl, so a proxy is used
 * rather than a direct import. `VITE_API_URL` overrides it for a deployment.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5_173,
    proxy: {
      '/api': {
        target: process.env['VITE_API_URL'] ?? 'http://127.0.0.1:4000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
