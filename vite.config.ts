import { defineConfig } from 'vite';
import { inlineBrand } from './scripts/inline-brand.mjs';

export default defineConfig({
  base: './',
  plugins: [{ name: 'inline-brand', transformIndexHtml: { order: 'pre', handler: inlineBrand } }],
  server: { host: '0.0.0.0', port: 5173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: {
          'three-vendor': ['three']
        }
      }
    }
  }
});
