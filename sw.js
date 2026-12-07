/* Service worker – Gestor de Préstamos Pro
   Cambia CACHE_VERSION cada vez que subas cambios al index.html
   para que los teléfonos descarguen la versión nueva. */
const CACHE_VERSION = 'v4.1.1';
const APP_CACHE = `prestamos-app-${CACHE_VERSION}`;
const CDN_CACHE = `prestamos-cdn-${CACHE_VERSION}`;

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

// Librerías externas que sí se pueden guardar (no datos)
const CDN_HOSTS = ['cdnjs.cloudflare.com', 'www.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(APP_SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('prestamos-') && k !== APP_CACHE && k !== CDN_CACHE)
          .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

// La página pide activar la versión nueva cuando el usuario acepta
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Nunca interceptar Firebase (datos y autenticación): siempre en vivo
  if (url.hostname.endsWith('firebaseio.com') ||
      url.hostname.endsWith('googleapis.com') ||
      url.hostname.endsWith('firebaseapp.com')) {
    return;
  }

  // Página principal: primero red (para tener siempre lo último), si falla, caché
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(APP_CACHE);
        cache.put('./index.html', fresh.clone());
        return fresh;
      } catch {
        return (await caches.match('./index.html')) || (await caches.match('./'));
      }
    })());
    return;
  }

  // Archivos propios (íconos, manifiesto): caché primero
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req))
    );
    return;
  }

  // Librerías de CDN: usa la copia guardada y actualízala en segundo plano
  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CDN_CACHE);
      const hit = await cache.match(req);
      const network = fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      }).catch(() => hit);
      return hit || network;
    })());
  }
});
