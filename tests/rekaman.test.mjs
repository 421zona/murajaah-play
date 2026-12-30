// Tes unit MP-14: WAV di memori, batas 60 detik.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BATAS_REKAM_DETIK, buatWav, durasiPotongan, gabungPotongan } from '../data/rekaman.js';

test('MP-14: batas rekaman 60 detik', () => {
  assert.equal(BATAS_REKAM_DETIK, 60);
  const potongan = [new Float32Array(44100), new Float32Array(44100)];
  assert.equal(durasiPotongan(potongan, 44100), 2);
  assert.equal(durasiPotongan([new Float32Array(44100 * 90)], 44100), 60);
});

test('MP-14: buatWav menghasilkan RIFF/WAVE 16-bit mono yang benar', () => {
  const potongan = [new Float32Array([0.5, -0.5, 0]), new Float32Array([1, -1])];
  const wav = buatWav(potongan, 8000);
  const lihat = new DataView(wav);
  const teks = (o) => String.fromCharCode(...new Uint8Array(wav, o, 4));
  assert.equal(teks(0), 'RIFF');
  assert.equal(teks(8), 'WAVE');
  assert.equal(teks(12), 'fmt ');
  assert.equal(teks(36), 'data');
  assert.equal(lihat.getUint16(20, true), 1, 'PCM');
  assert.equal(lihat.getUint16(22, true), 1, 'mono');
  assert.equal(lihat.getUint32(24, true), 8000);
  assert.equal(lihat.getUint16(34, true), 16);
  assert.equal(lihat.getUint32(40, true), 5 * 2);
  assert.equal(wav.byteLength, 44 + 10);
  assert.equal(lihat.getUint32(4, true), 36 + 10);
  assert.equal(gabungPotongan(potongan).length, 5);
  assert.ok(lihat.getInt16(44, true) > 16000);
  assert.ok(lihat.getInt16(46, true) < -16000);
});
