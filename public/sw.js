const CACHE_PREFIX = 'fibula-static-';
const CACHE_NAME = `${CACHE_PREFIX}v4`;
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/capa.webp'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/auth/') ||
    url.pathname.includes('/rest/') ||
    url.pathname.includes('/realtime/')
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    const networkResponse = fetch(request, { cache: 'no-cache' });
    event.respondWith(
      networkResponse.catch(async () => {
        const cached = await caches.match('/index.html') || await caches.match('/');
        return cached || Response.error();
      }),
    );
    event.waitUntil(
      networkResponse
        .then((response) => {
          if (!response.ok) return undefined;
          return caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', response.clone()));
        })
        .catch(() => undefined),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    const networkResponse = fetch(request, { cache: 'no-cache' });
    event.respondWith(
      networkResponse.catch(async () => {
        const cached = await caches.match(request);
        return cached || Response.error();
      }),
    );
    event.waitUntil(
      networkResponse
        .then((response) => {
          if (!response.ok || response.type !== 'basic') return undefined;
          return caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
        })
        .catch(() => undefined),
    );
  }
});
