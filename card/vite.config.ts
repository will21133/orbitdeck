import { defineConfig } from 'vite';
/** Two files without anything else to install: `page` for the browser, `main` for Node. They are kept in Git, because GitHub runs them as they are. */
export default defineConfig(({ mode }) => ({
  logLevel: 'warn',
  build: { outDir: 'card/dist', emptyOutDir: false, copyPublicDir: false, assetsInlineLimit: 1e6, target: mode === 'main' ? 'node22' : 'chrome120', ...(mode === 'main' ? { ssr: 'card/main.ts', rollupOptions: { output: { entryFileNames: 'main.mjs' } } } : { lib: { entry: 'card/page.ts', name: 'card', formats: ['iife'], fileName: () => 'page.js' } }) },
}));
