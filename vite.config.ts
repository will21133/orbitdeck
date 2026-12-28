import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { target: 'safari16', chunkSizeWarningLimit: 1500 }, server: { port: 5188, strictPort: true, host: '127.0.0.1' }, clearScreen: false });
