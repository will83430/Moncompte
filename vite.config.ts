import { defineConfig } from 'vitest/config';
import { resolve } from 'path';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  root: 'src',
  plugins: [tailwindcss()],
  build: {
    outDir: '../www',
    emptyOutDir: true,   // vide www/ à chaque build : pas d'anciens assets ni de données embarquées dans l'APK
    rollupOptions: {
      input: resolve(__dirname, 'src/index.html'),
    },
  },
  test: {
    environment: 'node',
    include: ['../tests/**/*.test.ts'],
  },
});
