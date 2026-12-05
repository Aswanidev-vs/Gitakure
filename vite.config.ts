import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        workshop: resolve(__dirname, 'workshop.html'),
      },
      // Three.js is the heavy renderer, so the shipped build loads it from a
      // CDN through the import map in index.html / workshop.html. Vue and the
      // game code stay bundled locally. Dev and tests still resolve Three.js
      // from node_modules.
      external: (id) => id === 'three' || id.startsWith('three/'),
      output: {
        manualChunks: {
          vue: ['vue'],
        },
      },
    },
  },
});
