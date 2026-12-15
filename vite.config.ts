import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { readFileSync } from 'fs';

// Magic Import reads photos in the browser with Tesseract (src/lib/magicImportPhotos.js). Its
// worker, WebAssembly core and language data are served from our own origin under /ocr/
// (never from a CDN), straight from node_modules: in dev by a middleware, in the build as
// emitted files. Only the files of the LSTM engine that createWorker(..., 1) loads.
const OCR_FILES: Record<string, string> = {
  'ocr/worker.min.js': 'node_modules/tesseract.js/dist/worker.min.js',
  'ocr/core/tesseract-core-lstm.wasm.js':
    'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
  'ocr/core/tesseract-core-simd-lstm.wasm.js':
    'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js':
    'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'ocr/lang/deu.traineddata.gz':
    'node_modules/@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz',
  'ocr/lang/eng.traineddata.gz':
    'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
};

function ocrAssets(): Plugin {
  const read = (file: string) => readFileSync(path.resolve(__dirname, OCR_FILES[file]));
  return {
    name: 'magic-import-ocr-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = (req.url ?? '').split('?')[0].replace(/^\//, '');
        if (!OCR_FILES[file]) return next();
        res.setHeader(
          'Content-Type',
          file.endsWith('.gz') ? 'application/octet-stream' : 'text/javascript'
        );
        res.end(read(file));
      });
    },
    generateBundle() {
      for (const fileName of Object.keys(OCR_FILES)) {
        this.emitFile({ type: 'asset', fileName, source: read(fileName) });
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    ocrAssets(),
    VitePWA({
      // The site already has a fully-configured manifest at
      // public/site.webmanifest (icons, theme_color, lang, scope, etc.).
      // Telling the plugin to NOT generate one keeps the manifest a single
      // source of truth and avoids drift if either side changes shape.
      manifest: false,
      // autoUpdate registers a SW that activates in the background so users
      // never see a "new version available, reload" prompt. For a content
      // site that already prerenders per-event HTML, instant updates matter.
      registerType: 'autoUpdate',
      // Default `inline` is fine for our SPA — the registration snippet ends
      // up in the head, well under CSP's script-src 'self'. We explicitly
      // do NOT enable the SW in dev (workbox + HMR fight each other).
      injectRegister: 'auto',
      devOptions: {
        enabled: false,
      },
      workbox: {
        // SPA fallback: any navigation request that doesn't match a precached
        // file falls through to /index.html so React Router can take over.
        // Matches the `rewrites: [{ source: '**', destination: '/index.html' }]`
        // block in firebase.json — the SW won't ever serve a real 404 page.
        navigateFallback: '/index.html',
        // The calendar downloads are served by a Cloud Function (firebase.json
        // rewrites); the SW must not answer them with the app shell.
        navigateFallbackDenylist: [/^\/calendar\/(feed|event\/)/, /^\/api\//],
        // Don't precache index.html itself: every prerendered route already
        // lives at /event/<slug>/index.html and we don't want the SW to short-
        // circuit a fresh navigation to the shell with a stale copy.
        // woff2 only: every browser with service-worker support reads woff2,
        // so precaching the .woff fallbacks just downloaded ~1 MB nobody uses.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webp,woff2}'],
        // The map of "Wo bist du?" (MapLibre, ~300 kB gzip) needs the network anyway: it is
        // loaded when the pop-up opens, not precached for every visitor.
        // Same for the OCR files of the Magic Import (several MB, loaded on the first photo).
        globIgnores: ['**/index.html', '**/assets/PlaceMap-*', 'ocr/**'],
        // Web Push (docs/push-notifications.md): `push` + `notificationclick`
        // handlers live in public/push-sw.js and are pulled into the generated
        // worker, so there is one service worker and autoUpdate stays as it is.
        importScripts: ['/push-sw.js'],
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
