/**
 * sw.js — Service Worker Offline untuk PWA Murajaah-play
 * Memastikan seluruh shell aplikasi, teks Al-Qur'an (JSON), ikon, dan font
 * tersimpan di cache sehingga dapat dibuka 100% offline, termasuk di GitHub Pages.
 */

const CACHE_NAME = 'hafalan-juz30-cache-v91';
const AUDIO_CACHE = 'hafalan-juz30-audio-v1';
// Berkas surah lengkap (data/full/) punya cache sendiri: tidak ikut terhapus
// saat CACHE_NAME naik, sama seperti audio. Versi di nama cache hanya naik bila
// format berkas surah berubah.
const FULL_CACHE = 'hafalan-juz30-surah-v1';
const AUDIO_QARI_URL = 'https://everyayah.com/data/Alafasy_128kbps/';
// Alamat kirim masukan (masukan.js). Permintaannya diurus langsung oleh halaman:
// service worker tidak menyalin, menunda, atau menghalangi apa pun ke alamat ini.
const ALAMAT_KIRIM_DIIABAIKAN = [
  'https://script.google.com',
  'https://script.googleusercontent.com',
];

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './audio.js',
  './tajwid.js',
  './storage.js',
  './sfx.js',
  './murajaah.js',
  './latar.js',
  './halaman.js',
  './rak.js',
  './data/masukan.js',
  './data/profil.js',
  './data/pengingat.js',
  './data/rekaman.js',
  './manifest.json',
  './fonts/scheherazade-new-arabic-700.woff2',
  './fonts/amiri-quran-arabic-400.woff2',
  './fonts/lpmq-isep-misbah.ttf',
  './fonts/noto-naskh-arabic-regular.ttf',
  './data/juz30-sample.json',
  './data/juz30-tengah.json',
  './data/juz30-ramah-anak.json',
  './data/katalog.json',
  './icons/icon.svg',
  './icons/apple-touch-icon.png',
  './icons/pwa-192x192.png',
  './icons/pwa-512x512.png',
  './icons/pwa-maskable-512x512.png',
  './latar/pesawat.svg',
  './latar/mobil.svg',
  './latar/panahan.svg',
  './latar/renang.svg',
  './latar/layang.svg',
  './latar/sepeda.svg',
];

// Audio qari tidak ikut precache: Juz 30 diunduh sebagai satu paket (±51 MB)
// dan surah 1–77 diunduh per surah. Berkas disimpan di AUDIO_CACHE yang tidak
// ikut dihapus saat versi aplikasi naik. Berkas data/full/ juga tidak ikut
// precache dan disimpan di FULL_CACHE dengan alasan yang sama.

function isInternalDevPath(pathname) {
  return (
    pathname.startsWith('/@') ||
    pathname.startsWith('/__') ||
    pathname.includes('/node_modules/')
  );
}

function isFullSurahPath(pathname) {
  return pathname.endsWith('.json') && pathname.includes('/data/full/');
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
function remoteAudioUrl(pathname) {
  const cocok = /\/audio\/qari\/(\d{3})\/(\d{3})\.mp3$/.exec(pathname);
  return cocok ? `${AUDIO_QARI_URL}${cocok[1]}${cocok[2]}.mp3` : null;
}

async function layaniAudio(request) {
  const cache = await caches.open(AUDIO_CACHE);
  let utuh = await cache.match(request.url);
  if (!utuh) {
    const sumber = remoteAudioUrl(new URL(request.url).pathname) || request.url;
    try {
      utuh = await fetch(sumber);
    } catch {
      return new Response('Audio tidak tersedia saat offline.', { status: 503 });
    }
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

/**
 * Berkas surah data/full/: cache-first di FULL_CACHE terpisah agar unduhan
 * pengguna selamat saat CACHE_NAME naik. Saat luring dan belum pernah diunduh,
 * jawab 503 supaya pemanggil bisa menampilkan pesan ramah.
 */
async function layaniSurahPenuh(request) {
  const cache = await caches.open(FULL_CACHE);
  const cached = await cache.match(request.url);
  if (cached && isCacheableResponse(new URL(request.url).pathname, cached)) {
    return cached;
  }
  try {
    const response = await fetch(request);
    if (
      response &&
      response.type === 'basic' &&
      isCacheableResponse(new URL(request.url).pathname, response)
    ) {
      await cache.put(request.url, response.clone());
    }
    return response;
  } catch {
    return new Response('Konten tidak tersedia saat offline.', {
      status: 503,
      statusText: 'Offline',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

// 1. Install: simpan seluruh aset inti ke cache. Gagal satu aset = instalasi
// gagal, supaya aplikasi tidak pernah mengaku "siap offline" dengan shell bolong.
async function precacheShell() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    PRECACHE_ASSETS.map(async (asset) => {
      const headers = asset.endsWith('.css')
        ? { Accept: 'text/css,*/*;q=0.1' }
        : undefined;
      const request = new Request(asset, { headers, cache: 'reload' });
      const response = await fetch(request);
      const pathname = new URL(request.url).pathname;
      if (!isCacheableResponse(pathname, response)) {
        throw new Error(`Aset inti gagal disimpan: ${asset}`);
      }
      await cache.put(asset, response);
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

// 2. Activate: bersihkan semua cache versi lama agar tidak terjadi bentrok versi
//    Aplikasi lain di alamat yang sama (421zona.github.io) berbagi Cache Storage,
//    jadi hanya cache berawalan milik aplikasi ini yang boleh dihapus.
self.addEventListener('activate', (event) => {
  const allowedCaches = new Set([CACHE_NAME, AUDIO_CACHE, FULL_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('hafalan-juz30-') && !allowedCaches.has(key))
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

  // Kirim masukan: biarkan lewat tanpa disentuh service worker
  if (ALAMAT_KIRIM_DIIABAIKAN.some((as) => url.origin === as)) return;

  // Abaikan permintaan lintas-origin dan endpoint internal dev/proxy
  if (url.origin !== self.location.origin || isInternalDevPath(url.pathname)) {
    return;
  }

  if (url.pathname.endsWith('.mp3')) {
    event.respondWith(layaniAudio(request));
    return;
  }

  // Berkas surah data/full/: cache tersendiri, tidak ikut terhapus saat versi naik
  if (isFullSurahPath(url.pathname)) {
    event.respondWith(layaniSurahPenuh(request));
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
                new Response('Konten tidak tersedia saat offline.', {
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
              new Response('Konten tidak tersedia saat offline.', {
                status: 503,
                statusText: 'Offline',
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
              })
          );
      })
    )
  );
});
