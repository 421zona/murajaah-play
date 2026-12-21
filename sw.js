/**
 * sw.js — Service Worker Offline untuk PWA Hafalan Juz 30
 * Memastikan seluruh shell aplikasi, teks Al-Qur'an (JSON), ikon, dan font
 * tersimpan di cache sehingga dapat dibuka 100% offline, termasuk di GitHub Pages.
 */

const CACHE_NAME = 'hafalan-juz30-cache-v14';
const FONT_CACHE_NAME = 'hafalan-juz30-fonts-v4';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './tajwid.js',
  './storage.js',
  './sfx.js',
  './manifest.json',
  './fonts/scheherazade-new-arabic-700.woff2',
  './fonts/amiri-quran-arabic-400.woff2',
  './fonts/lpmq-isep-misbah.ttf',
  './fonts/noto-naskh-arabic-regular.ttf',
  './data/juz30-sample.json',
  './data/juz30-tengah.json',
  './data/juz30-ramah-anak.json',
  './icons/icon.svg',
  './icons/apple-touch-icon.png',
  './icons/pwa-192x192.png',
  './icons/pwa-512x512.png',
  './icons/pwa-maskable-512x512.png',
];

function isInternalDevPath(pathname) {
  return (
    pathname.startsWith('/@') ||
    pathname.startsWith('/__') ||
    pathname.includes('/node_modules/')
  );
}

function isAppCodePath(pathname) {
  return (
    pathname.endsWith('.html') ||
    pathname.endsWith('.js') ||
    pathname.endsWith('.css') ||
    pathname.endsWith('/')
  );
}

function isCacheableResponse(pathname, response) {
  if (!response || !response.ok) return false;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (pathname.endsWith('.css') && !contentType.includes('text/css')) {
    return false;
  }
  if (pathname.endsWith('.json') && !contentType.includes('json')) {
    return false;
  }
  return true;
}

// 1. Install: simpan seluruh aset inti dan dataset ke cache
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_ASSETS.map((asset) => {
            const headers = asset.endsWith('.css')
              ? { Accept: 'text/css,*/*;q=0.1' }
              : undefined;
            const req = new Request(asset, { headers, cache: 'reload' });
            return fetch(req).then((response) => {
              const pathname = new URL(req.url).pathname;
              if (isCacheableResponse(pathname, response)) {
                return cache.put(asset, response);
              }
              return undefined;
            });
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});

// 2. Activate: bersihkan semua cache versi lama agar tidak terjadi bentrok versi
self.addEventListener('activate', (event) => {
  const allowedCaches = new Set([CACHE_NAME, FONT_CACHE_NAME]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !allowedCaches.has(key))
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

// 3. Fetch:
//    - Cache-First untuk font, ikon, manifest, dan dataset teks Al-Qur'an (JSON)
//    - Network-First dengan fallback penuh ke cache saat offline untuk HTML/CSS/JS
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cache-First untuk Google Fonts (Amiri Quran, Amiri, Plus Jakarta Sans)
  if (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.open(FONT_CACHE_NAME).then((cache) =>
        cache.match(request).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          return fetch(request)
            .then((networkResponse) => {
              if (
                networkResponse &&
                (networkResponse.status === 200 || networkResponse.type === 'opaque')
              ) {
                cache.put(request, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch(() => cachedResponse || new Response('', { status: 504 }));
        })
      )
    );
    return;
  }

  // Abaikan permintaan lintas-origin dan endpoint internal dev/proxy
  if (url.origin !== self.location.origin || isInternalDevPath(url.pathname)) {
    return;
  }

  // HTML, CSS, JS: Network-First agar selalu sinkron saat online, fallback penuh ke cache saat offline
  if (request.mode === 'navigate' || isAppCodePath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        fetch(request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.type === 'basic' &&
              isCacheableResponse(url.pathname, networkResponse)
            ) {
              const cacheKey = request.mode === 'navigate' ? './index.html' : request;
              cache.put(cacheKey, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => {
            if (request.mode === 'navigate') {
              return cache
                .match('./index.html')
                .then((cached) => cached || cache.match('./'));
            }
            return cache.match(request).then(
              (cached) =>
                cached ||
                new Response('Konten tidak tersedia saat luring.', {
                  status: 503,
                  statusText: 'Offline',
                  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
                })
            );
          })
      )
    );
    return;
  }

  // Cache-First untuk dataset teks Al-Qur'an (JSON), ikon, dan manifest
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((cachedResponse) => {
        if (cachedResponse && isCacheableResponse(url.pathname, cachedResponse)) {
          return cachedResponse;
        }

        return fetch(request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.type === 'basic' &&
              isCacheableResponse(url.pathname, networkResponse)
            ) {
              cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(
            () =>
              new Response('Konten tidak tersedia saat luring.', {
                status: 503,
                statusText: 'Offline',
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
              })
          );
      })
    )
  );
});
