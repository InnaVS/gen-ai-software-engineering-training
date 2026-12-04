import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/*
 * The UI calls the API under /api/* and Vite proxies it to the backend.
 * A prefix (instead of proxying /tickets directly) keeps SPA routes such as
 * /tickets/:id from colliding with API routes on page reload, and avoids CORS in dev.
 */
const apiProxy = {
  '/api': {
    target: process.env.API_PROXY_TARGET || 'http://localhost:3000',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ''),
  },
};

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: apiProxy },
  preview: { port: 4173, proxy: apiProxy },
});
