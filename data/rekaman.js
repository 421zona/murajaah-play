// MP-14: rekam suara sendiri — hanya di memori, maksimal 60 detik,
// tidak disimpan dan tidak dikirim. Modul ini tanpa jaringan dan tanpa blob.

export const BATAS_REKAM_DETIK = 60;

/** Gabungkan potongan PCM mono menjadi satu Float32Array. */
export function gabungPotongan(potongan) {
  const total = potongan.reduce((n, p) => n + p.length, 0);
  const hasil = new Float32Array(total);
  let posisi = 0;
  for (const p of potongan) {
    hasil.set(p, posisi);
    posisi += p.length;
  }
  return hasil;
}

/** Panjang rekaman dalam detik (dibatasi 60 detik). */
export function durasiPotongan(potongan, sampleRate) {
  if (!sampleRate) return 0;
  const detik = gabungPotongan(potongan).length / sampleRate;
  return Math.min(BATAS_REKAM_DETIK, Math.round(detik * 10) / 10);
}

/** Bangun berkas WAV 16-bit PCM mono di memori (ArrayBuffer). */
export function buatWav(potongan, sampleRate) {
  const sampel = gabungPotongan(potongan);
  const bita = sampel.length * 2;
  const buffer = new ArrayBuffer(44 + bita);
  const lihat = new DataView(buffer);
  const tulis = (offset, teks) => {
    for (let i = 0; i < teks.length; i += 1) lihat.setUint8(offset + i, teks.charCodeAt(i));
  };
  tulis(0, 'RIFF');
  lihat.setUint32(4, 36 + bita, true);
  tulis(8, 'WAVE');
  tulis(12, 'fmt ');
  lihat.setUint32(16, 16, true);
  lihat.setUint16(20, 1, true);
  lihat.setUint16(22, 1, true);
  lihat.setUint32(24, sampleRate, true);
  lihat.setUint32(28, sampleRate * 2, true);
  lihat.setUint16(32, 2, true);
  lihat.setUint16(34, 16, true);
  tulis(36, 'data');
  lihat.setUint32(40, bita, true);
  for (let i = 0; i < sampel.length; i += 1) {
    const s = Math.max(-1, Math.min(1, sampel[i]));
    lihat.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}
