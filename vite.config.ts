import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

/**
 * The asset manifest is authored at the repo root and is not part of `public/`,
 * so a production build would ship without it and fall back to placeholders.
 * Copy it next to the built assets when it exists; when the pipeline has not run
 * yet, the build still succeeds.
 */
function shipAssetManifest() {
  return {
    name: 'ship-asset-manifest',
    apply: 'build' as const,
    closeBundle() {
      const source = resolve(__dirname, 'asset-manifest.json');
      if (!existsSync(source)) return;
      const outDir = resolve(__dirname, 'dist');
      mkdirSync(outDir, { recursive: true });
      copyFileSync(source, resolve(outDir, 'asset-manifest.json'));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [vue(), shipAssetManifest()],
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
