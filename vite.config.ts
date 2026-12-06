/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // Served from https://chaiti93.github.io/spendlens/
  base: '/spendlens/',
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'SpendLens',
        short_name: 'SpendLens',
        description: 'Private credit-card statement analyser. Everything stays on your device.',
        start_url: '/spendlens/',
        scope: '/spendlens/',
        display: 'standalone',
        background_color: '#f6f6f3',
        theme_color: '#2f5d8a',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Cache the whole app, including the PDF reader, so it works offline.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
    // One worker thread keeps memory use low; the suite is small.
    pool: 'threads',
    maxWorkers: 1,
    minWorkers: 1,
  },
})
