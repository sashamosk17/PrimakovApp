import { defineConfig } from 'vite';

export default defineConfig({
  // Относительные пути: сборку можно положить в любую папку сайта
  base: './',
  worker: { format: 'es' },
  build: { target: ['es2023', 'chrome111', 'safari16.4', 'firefox115'], assetsInlineLimit: 0, sourcemap: false, modulePreload: { polyfill: false } },
  server: { port: 5180, strictPort: true, fs: { allow: ['.'] } },
});
