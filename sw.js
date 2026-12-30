// VERSION et FICHIERS sont écrits par outils/version.mjs.
const VERSION = 'd0571052';
const FICHIERS = [
  './',
  './cartes.json',
  './icones/icone-180.png',
  './icones/icone-192.png',
  './icones/icone-512-pleine.png',
  './icones/icone-512.png',
  './index.html',
  './js/app.js',
  './js/config.js',
  './js/ligne.js',
  './js/maths.js',
  './js/regles.js',
  './js/stockage.js',
  './js/version.js',
  './katex/fonts/KaTeX_AMS-Regular.woff2',
  './katex/fonts/KaTeX_Caligraphic-Bold.woff2',
  './katex/fonts/KaTeX_Caligraphic-Regular.woff2',
  './katex/fonts/KaTeX_Fraktur-Bold.woff2',
  './katex/fonts/KaTeX_Fraktur-Regular.woff2',
  './katex/fonts/KaTeX_Main-Bold.woff2',
  './katex/fonts/KaTeX_Main-BoldItalic.woff2',
  './katex/fonts/KaTeX_Main-Italic.woff2',
  './katex/fonts/KaTeX_Main-Regular.woff2',
  './katex/fonts/KaTeX_Math-BoldItalic.woff2',
  './katex/fonts/KaTeX_Math-Italic.woff2',
  './katex/fonts/KaTeX_SansSerif-Bold.woff2',
  './katex/fonts/KaTeX_SansSerif-Italic.woff2',
  './katex/fonts/KaTeX_SansSerif-Regular.woff2',
  './katex/fonts/KaTeX_Script-Regular.woff2',
  './katex/fonts/KaTeX_Size1-Regular.woff2',
  './katex/fonts/KaTeX_Size2-Regular.woff2',
  './katex/fonts/KaTeX_Size3-Regular.woff2',
  './katex/fonts/KaTeX_Size4-Regular.woff2',
  './katex/fonts/KaTeX_Typewriter-Regular.woff2',
  './katex/katex.min.css',
  './katex/katex.min.js',
  './manifest.webmanifest',
  './polices/cmu-serif-500-roman.woff2',
  './polices/cmu-serif-700-roman.woff2',
  './polices/playwrite-fr-moderne-latin-400-normal.woff2',
  './style.css',
];
const PREFIXE = 'soit-epsilon-';
const CACHE = PREFIXE + VERSION;

self.addEventListener('install', (ev) => {
  ev.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (ev) => {
  // Seulement nos caches : les autres sites du compte github.io partagent la même origine.
  ev.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k.startsWith(PREFIXE) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (ev) => {
  const { request } = ev;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  ev.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cle = request.mode === 'navigate' ? './' : request;
    return (await cache.match(cle, { ignoreSearch: true })) ?? fetch(request);
  })());
});
