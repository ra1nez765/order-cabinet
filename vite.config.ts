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

/** Шрифты и детали первого экрана браузер начинает качать сразу, не дожидаясь скрипта. */
const FIRST_SCREEN = [
  /sofia-sans(-extra-condensed)?-(cyrillic|latin)-wght-normal-.+\.woff2$/,
  /\/(part|shadow)-\d+-.+\.webp$/,
  /\/blank-10-.+\.webp$/,
];
const preload: Plugin = {
  name: 'preload',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (_, { bundle = {} }) =>
      Object.keys(bundle)
        .filter((file) => FIRST_SCREEN.some((pattern) => pattern.test(file)))
        .map((file) => ({
          tag: 'link',
          injectTo: 'head',
          attrs: file.endsWith('.woff2')
            ? { rel: 'preload', as: 'font', type: 'font/woff2', href: `./${file}`, crossorigin: true }
            : { rel: 'preload', as: 'image', type: 'image/webp', href: `./${file}` },
        })),
  },
};

// Относительный base: одна и та же сборка работает и в корне домена, и в подпапке GitHub Pages.
// assetsInlineLimit: 0 оставляет шрифты файлами, иначе мелкие попали бы в CSS как data: и CSP их не пустил бы.
export default defineConfig({ base: './', build: { assetsInlineLimit: 0 }, plugins: [react(), csp, preload] });
