import { defineConfig, type Connect } from 'vite';
import react from '@vitejs/plugin-react';

function rewriteStaticSubpages(): Connect.NextHandleFunction {
  return (req, _res, next) => {
    if (req.url) {
      const [pathname, query] = req.url.split('?');
      if (
        pathname === '/learn' ||
        pathname === '/learn/' ||
        pathname === '/lab' ||
        pathname === '/lab/' ||
        pathname === '/guide' ||
        pathname === '/guide/' ||
        pathname === '/arcade' ||
        pathname === '/arcade/'
      ) {
        const clean = pathname.replace(/\/$/, '');
        req.url = `${clean}/index.html${query ? `?${query}` : ''}`;
      }
    }
    next();
  };
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'static-subpage-index',
      configureServer(server) {
        server.middlewares.use(rewriteStaticSubpages());
      },
      configurePreviewServer(server) {
        server.middlewares.use(rewriteStaticSubpages());
      },
    },
  ],
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
  },
});
