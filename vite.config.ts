/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import pkg from './package.json' with { type: 'json' };

// Verze v aplikaci: číslo z package.json + datum buildu + krátký hash commitu (na GitHubu).
const d = new Date();
const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sha = process.env.GITHUB_SHA ? ` · ${process.env.GITHUB_SHA.slice(0, 7)}` : '';
const define = { __APP_VERSION__: JSON.stringify(`${pkg.version} · ${stamp}${sha}`) };

// `--mode artifact`: jednosouborový build pro Claude artifact (artifact nepovoluje service worker).
// Relativní base: funguje na GitHub Pages v podadresáři (/repo/) i lokálně.
export default defineConfig(({ mode }) =>
  mode === 'artifact'
    ? { base: './', define, resolve: { alias: { 'virtual:pwa-register': fileURLToPath(new URL('./src/ui/pwa-stub.ts', import.meta.url)) } }, plugins: [svelte(), viteSingleFile()], build: { outDir: 'dist-artifact', emptyOutDir: true } }
    : {
        base: './',
        define,
        plugins: [
          svelte(),
          VitePWA({
            registerType: 'prompt',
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
