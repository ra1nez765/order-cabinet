import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Страница загружает только свои файлы. В режиме разработки правило мешало бы горячей перезагрузке Vite. */
const csp: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'",
      },
    },
  ],
};

// Относительный base: одна и та же сборка работает и в корне домена, и в подпапке GitHub Pages.
// assetsInlineLimit: 0 оставляет шрифты файлами, иначе мелкие попали бы в CSS как data: и CSP их не пустил бы.
export default defineConfig({ base: './', build: { assetsInlineLimit: 0 }, plugins: [react(), csp] });
