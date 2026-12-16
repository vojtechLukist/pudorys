/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode artifact`: jednosouborový build pro Claude artifact (artifact nepovoluje service worker).
// Relativní base: funguje na GitHub Pages v podadresáři (/repo/) i lokálně.
export default defineConfig(({ mode }) =>
  mode === 'artifact'
    ? { base: './', plugins: [svelte(), viteSingleFile()], build: { outDir: 'dist-artifact', emptyOutDir: true } }
    : {
        base: './',
        plugins: [
          svelte(),
          VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icon.svg', 'apple-touch-icon.png'],
            manifest: {
              name: 'Půdorys',
              short_name: 'Půdorys',
              description: 'Kreslení půdorysu jednoho patra na iPadu',
              lang: 'cs',
              start_url: './',
              scope: './',
              display: 'standalone',
              orientation: 'any',
              background_color: '#1d2125',
              theme_color: '#1d2125',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
            workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'], navigateFallback: 'index.html' },
          }),
        ],
        test: { include: ['src/**/*.test.ts'], environment: 'node' },
      },
);
