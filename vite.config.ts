import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Caminhos relativos: o site funciona em qualquer subpasta (ex.: usuario.github.io/deckmate/)
  base: './',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: {
    rollupOptions: {
      input: { main: 'index.html', debug: 'debug.html' },
    },
  },
  test: {
    globals: true,
    include: ['tests/**/*.test.ts'],
    testTimeout: 120000,
  },
});
