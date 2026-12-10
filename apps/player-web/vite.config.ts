// Player UI: a static single page, served on the player by the agent (localhost) and
// later inside the preview of the admin UI. No inline scripts or styles (strict CSP).
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte()],
  // Relative paths: on the player at /, in the preview below /vorschau/player/….
  base: './',
  build: {
    target: 'chrome120',
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
  preview: { port: 4180, strictPort: true, host: '127.0.0.1' },
  test: { include: ['src/**/*.test.ts'] },
});
