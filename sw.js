/**
 * sw.js — Service Worker Offline untuk PWA Hafalan Juz 30
 * Memastikan seluruh shell aplikasi, teks Al-Qur'an (JSON), ikon, dan font
 * tersimpan di cache sehingga dapat dibuka 100% offline, termasuk di GitHub Pages.
 */

const CACHE_NAME = 'hafalan-juz30-cache-v36';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './tajwid.js',
  './storage.js',
  './sfx.js',
  './murajaah.js',
  './latar.js',
  './halaman.js',
  './rak.js',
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
  './audio/an-nas-1.mp3',
  './audio/an-nas-2.mp3',
  './audio/an-nas-3.mp3',
  './audio/an-nas-4.mp3',
  './audio/an-nas-5.mp3',
  './audio/an-nas-6.mp3',
  './audio/al-falaq-1.mp3',
  './audio/al-falaq-2.mp3',
  './audio/al-falaq-3.mp3',
  './audio/al-falaq-4.mp3',
  './audio/al-falaq-5.mp3',
  './audio/al-ikhlas-1.mp3',
  './audio/al-ikhlas-2.mp3',
  './audio/al-ikhlas-3.mp3',
  './audio/al-ikhlas-4.mp3',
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

/**
 * Audio: selalu simpan berkas utuh, lalu layani permintaan Range dengan potongan 206.
 * Safari/iOS menolak memutar media bila permintaan Range dijawab 200, dan Cache API
 * tidak bisa menyimpan respons 206.
 */
async function layaniAudio(request) {
  const cache = await caches.open(CACHE_NAME);
  let utuh = await cache.match(request.url);
  if (!utuh) {
    utuh = await fetch(request.url);
    if (utuh.status !== 200) return utuh;
    await cache.put(request.url, utuh.clone()).catch(() => {});
  }

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range || (!range[1] && !range[2])) return utuh;

  const isi = await utuh.arrayBuffer();
  const total = isi.byteLength;
  const awal = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2]));
  const akhir = range[1] && range[2] ? Math.min(Number(range[2]), total - 1) : total - 1;
  if (awal > akhir) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  }
  return new Response(isi.slice(awal, akhir + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': utuh.headers.get('content-type') || 'audio/mpeg',
      'Content-Range': `bytes ${awal}-${akhir}/${total}`,
      'Content-Length': String(akhir - awal + 1),
      'Accept-Ranges': 'bytes',
    },
  });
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
  const allowedCaches = new Set([CACHE_NAME]);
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

  // Abaikan permintaan lintas-origin dan endpoint internal dev/proxy
  if (url.origin !== self.location.origin || isInternalDevPath(url.pathname)) {
    return;
  }

  if (url.pathname.endsWith('.mp3')) {
    event.respondWith(layaniAudio(request));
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
