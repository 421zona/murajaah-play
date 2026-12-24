import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIO_CACHE,
  AUDIO_QARI,
  AUDIO_MARKER_PAKET,
  formatMB,
  formatDurasi,
  perkiraanDetik,
  urlAudio,
  urlAudioRemote,
  urlPenandaSurah,
} from '../audio.js';

test('alamat audio memakai nomor surah dan ayat tiga digit', () => {
  assert.equal(urlAudio(1, 1), 'audio/qari/001/001.mp3');
  assert.equal(urlAudio(114, 6), 'audio/qari/114/006.mp3');
  assert.equal(
    urlAudioRemote(2, 255),
    'https://everyayah.com/data/Alafasy_128kbps/002255.mp3'
  );
  assert.match(AUDIO_CACHE, /^hafalan-juz30-audio-v\d+$/);
  assert.equal(AUDIO_QARI.nama, 'Mishary Rashid Alafasy');
  assert.match(AUDIO_MARKER_PAKET, /paket-juz30\.json$/);
  assert.equal(urlPenandaSurah('al-fatihah'), './audio/qari/status/surah-al-fatihah.json');
});

test('ukuran dan perkiraan waktu ditampilkan ramah', () => {
  assert.match(formatMB(53_714_255), /^51,2 MB$/);
  assert.match(formatMB(1_000_000), /^1,0 MB$/);
  assert.equal(formatDurasi(30), '±30 detik');
  assert.equal(formatDurasi(61), '±2 menit');
  assert.ok(perkiraanDetik(51 * 1024 * 1024, 10) > 30);
  assert.ok(perkiraanDetik(51 * 1024 * 1024, 1) > perkiraanDetik(51 * 1024 * 1024, 10));
});
