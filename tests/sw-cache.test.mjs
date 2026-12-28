import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Aplikasi di 421zona.github.io berbagi Cache Storage. Saat service worker baru aktif,
// yang boleh terhapus hanya cache versi lama milik Murajaah-play sendiri.
async function jalankanActivate(isiCache) {
  const kode = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const cache = new Set(isiCache);
  const pendengar = {};
  const caches = {
    keys: async () => [...cache],
    delete: async (nama) => cache.delete(nama),
  };
  const self = {
    addEventListener: (jenis, fn) => { pendengar[jenis] = fn; },
    location: new URL('https://421zona.github.io/Murajaah-play/sw.js'),
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
  };
  vm.runInNewContext(kode, { self, caches, URL, Set, Promise, console });
  let tunggu;
  pendengar.activate({ waitUntil: (p) => { tunggu = p; } });
  await tunggu;
  return { sisa: cache };
}

test('service worker: activate tidak menghapus cache aplikasi lain, versi lama sendiri tetap dibersihkan', async () => {
  const lain = ['reel-studio-v3-shell', 'reel-studio-v3-static', 'aplikasi-lain-v1'];
  const lama = ['hafalan-juz30-cache-v10', 'hafalan-juz30-cache-v81'];
  const unduhan = ['hafalan-juz30-audio-v1', 'hafalan-juz30-surah-v1'];
  const kode = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  const sekarang = kode.match(/CACHE_NAME = '([^']+)'/)[1];
  const { sisa } = await jalankanActivate([...lain, ...lama, ...unduhan, sekarang]);
  assert.deepEqual(lain.filter((n) => !sisa.has(n)), [], 'cache aplikasi lain ikut terhapus');
  assert.deepEqual(lama.filter((n) => sisa.has(n)), [], 'cache versi lama masih tersisa');
  assert.deepEqual([...unduhan, sekarang].filter((n) => !sisa.has(n)), [], 'cache yang dipakai ikut terhapus');
});
