import { defineConfig } from 'vite';
import { galleryHtml } from './scripts/gallery-html.js';

export default defineConfig({
  base: './',
  plugins: [{ name: 'gallery-html', transformIndexHtml: galleryHtml }],
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsDir: 'assets',
  },
});
