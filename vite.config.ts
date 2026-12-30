import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
const SITE = 'https://will21133.github.io/orbitdeck/play/';
/** The page on the web says what it is, also to search engines and in previews of links */
const page = (): Plugin => ({
  name: 'web-page',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'preview.jpg', source: readFileSync('docs/images/web.jpg') }); },
  transformIndexHtml: (h) => {
    const title = 'Orbitdeck: your computer, or your GitHub, as a star system', text = 'Try it in the browser. A sci-fi terminal and system monitor for macOS, Windows and Linux: programs are planets, the processor is the star, AI coding agents are ships. Or type a GitHub name and see that account as a star system.';
    const meta = [['property', 'og:title', title], ['property', 'og:description', text], ['property', 'og:type', 'website'], ['property', 'og:url', SITE], ['property', 'og:image', `${SITE}preview.jpg`], ['name', 'twitter:card', 'summary_large_image']].map(([k, n, v]) => `<meta ${k}="${n}" content="${v}" />`).join('\n    ');
    return h.replace(/<title>.*<\/title>/, `<title>${title}</title>\n    <link rel="canonical" href="${SITE}" />\n    ${meta}`).replace(/(<meta name="description" content=")[^"]*/, `$1${text}`).replace('<div id="deck"></div>', `<noscript><h1>Orbitdeck</h1><p>${text}</p><p><a href="https://github.com/will21133/orbitdeck">Orbitdeck on GitHub</a></p></noscript>\n    <div id="deck"></div>`);
  },
});
export default defineConfig(({ mode }) => ({ base: './', plugins: mode === 'web' ? [page()] : [], build: { target: 'safari16', chunkSizeWarningLimit: 1500, outDir: mode === 'web' ? 'dist-web' : 'dist' }, server: { port: 5188, strictPort: true, host: '127.0.0.1' }, clearScreen: false }));
