import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, 'src/content/index.ts'),
      name: 'BaitBuddyContent',
      formats: ['iife'],
      fileName: () => 'assets/content.js',
    },
  },
});
