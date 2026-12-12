// ReiseCockpit Angelreisen – Teilnehmer Web-App Service Worker (iPhone / Safari / Browser)
const CACHE_NAME = 'reisecockpit-client-pwa-20261212160114';

const APP_SHELL = [
  './',
  './index.html',
  './client.html',
  './legal.html',
  './delete-account.html',
  './supabase_config.js',
  './supabase_sync.js',
  './client_cloud_ui.js',
  './i18n.js',
  './i18n_en.js',
  './i18n_it.js',
  './i18n_pl.js',
  './manifest.json',
  './apple-touch-icon.png',
  './icons/client-icon.svg',
  './icons/client-192.png',
  './icons/client-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(
        APP_SHELL.map((asset) =>
          fetch(new Request(asset, { cache: 'no-cache' }))
            .then((res) => (res && res.ok ? cache.put(asset, res) : null))
            .catch(() => null)
        )
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => (k.startsWith('reisecockpit-play-pwa-') || k.startsWith('reisecockpit-client-pwa-')) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Supabase & Wechselkurs-APIs niemals abfangen oder cachen
  if (url.origin !== self.location.origin) {
    return;
  }

  // HTML & JS: Network-First mit Offline-Fallback, damit Updates sofort ankommen
  if (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('.js') || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }))
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./client.html')))
    );
    return;
  }

  // Icons & Manifest: Cache-First
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
