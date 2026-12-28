/// <reference types="vitest/config" />
import { copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// These mirror the light-theme --color-canvas / --color-accent tokens
// (src/presentation/design/tokens.css). The design-token module is the
// source of truth for visual values; these are duplicated only because a
// web app manifest cannot read CSS custom properties. Keep them in sync by
// hand, or generate them from the tokens in a later phase.
const MANIFEST_BACKGROUND = '#fafcfc';
const MANIFEST_THEME = '#141414';

// GitHub Pages serves a project repo (not a <user>.github.io repo) from
// https://<owner>.github.io/<repo>/ — every asset URL and the PWA
// manifest's start_url/icons must be rooted there, not at "/". The
// deploy workflow (.github/workflows/deploy.yml) sets GITHUB_PAGES=true;
// every other context (dev server, preview, CI's own test:e2e build)
// stays at root "/".
const BASE = process.env.GITHUB_PAGES === 'true' ? '/gym-log-app/' : '/';

// A test-only page Playwright loads to run the storage-adapter contract suite
// in a real browser (spec 003 research.md §3): jsdom has neither IndexedDB nor
// File System Access. Only playwright.config.ts sets this, so a published
// build never contains the page (spec 011 FR-011).
const WITH_STORAGE_HARNESS = process.env.STORAGE_HARNESS === 'true';

// GitHub Pages has no file at a screen's address (`/diary`, …) and serves
// 404.html instead: a copy of the app's page, whose router then shows that
// screen (ADR-0049). Its asset URLs are rooted at BASE, so it works at any
// depth.
function fallbackPage(): Plugin {
  let outDir = '';
  return {
    name: 'gym-log:fallback-page',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    // Once the page is written, with everything other plugins add to it.
    async closeBundle() {
      await copyFile(
        resolve(outDir, 'index.html'),
        resolve(outDir, '404.html'),
      );
    },
  };
}

export default defineConfig({
  base: BASE,
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
  build: {
    // A font inlined as a data: URI would be blocked by `font-src 'self'`.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
    rollupOptions: {
      output: {
        // The libraries every screen needs, in their own file: an update of
        // the app alone doesn't download them again. Named one by one, so a
        // library only a lazy screen uses (the charts) stays out.
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|dexie|zustand)[\\/]/,
            },
          ],
        },
      },
      input: {
        main: new URL('./index.html', import.meta.url).pathname,
        ...(WITH_STORAGE_HARNESS
          ? {
              storageHarness: new URL(
                './test/e2e/fixtures/storage-harness.html',
                import.meta.url,
              ).pathname,
            }
          : {}),
      },
    },
  },
  plugins: [
    react(),
    fallbackPage(),
    VitePWA({
      // Spec 009: 'prompt', not 'autoUpdate' — a new version is downloaded
      // and held until PwaLifecycleAdapter's onNeedRefresh callback lets
      // the app decide when to apply it (never silently, never mid-set,
      // Principle II). See src/infrastructure/pwa-lifecycle-adapter.ts.
      registerType: 'prompt',
      // Phase 0: precache the app shell so it is usable offline after first
      // load (ADR-0002). No runtime caching rules yet — there are no data
      // requests to cache.
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // The installed app answers every address with index.html already.
        globIgnores: ['**/node_modules/**/*', '404.html'],
      },
      manifest: {
        name: 'gym-log',
        short_name: 'gym-log',
        description: 'A personal training diary.',
        display: 'standalone',
        start_url: BASE,
        scope: BASE,
        background_color: MANIFEST_BACKGROUND,
        theme_color: MANIFEST_THEME,
        // Drawn from public/icon.svg (ADR-0046). Chromium requires at least
        // a 192px and a 512px icon, plus a maskable icon, for the shell to be
        // treated as installable.
        icons: [
          {
            src: `${BASE}icon-192.png`,
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: `${BASE}icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: `${BASE}icon-maskable-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/support/setup.ts'],
    include: [
      'test/unit/**/*.test.{ts,tsx}',
      'test/integration/**/*.test.{ts,tsx}',
      'test/boundaries/**/*.test.{ts,tsx}',
    ],
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
    },
  },
});
