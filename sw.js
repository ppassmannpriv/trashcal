const CACHE = 'abfuhrkalender-2027-b5f18d3d49';
const ASSETS = [
  './',
  './index.html',
  './css/tokens.css',
  './css/base.css',
  './css/controls.css',
  './css/overview.css',
  './css/agenda.css',
  './css/info.css',
  './app.js',
  './js/waste-types.js',
  './js/dates.js',
  './js/dom.js',
  './js/state.js',
  './js/schedule.js',
  './js/render-place.js',
  './js/render-schedule.js',
  './js/render-info.js',
  './js/ics.js',
  './data/kalender.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(event.request, { ignoreSearch: true });
      const fresh = fetch(event.request).then((response) => {
        if (response.ok) cache.put(event.request, response.clone());
        return response;
      });
      if (!cached) return fresh;
      event.waitUntil(
        fresh.catch((error) => {
          if (!(error instanceof TypeError)) throw error;
          return cached;
        }),
      );
      return cached;
    }),
  );
});
