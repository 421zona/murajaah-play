// Validasi integritas dataset Juz 30 (tanpa dependency). Jalankan: npm run validate
import { readFileSync, readdirSync } from 'node:fs';

// Hilangkan harakat, tanda waqf, tatweel, dan samakan varian huruf agar perbandingan adil.
const norm = (t) =>
  t
    .normalize('NFC')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u08D3-\u08FF]/g, '')
    .replace(/[\u0671\u0622\u0623\u0625]/g, '\u0627')
    .replace(/\s+/g, '');

let errors = 0, warns = 0;
const seen = new Set();
for (const f of readdirSync('data').filter((x) => x.endsWith('.json'))) {
  const d = JSON.parse(readFileSync(`data/${f}`, 'utf8'));
  for (const s of d.surah) {
    if (seen.has(s.id)) { console.error(`ERROR ${f}: surah ganda ${s.id}`); errors++; }
    seen.add(s.id);
    if (s.jumlahAyat !== s.ayat.length) { console.error(`ERROR ${s.id}: jumlahAyat ${s.jumlahAyat} != ${s.ayat.length}`); errors++; }
    s.ayat.forEach((a, i) => {
      if (a.nomor !== i + 1) { console.error(`ERROR ${s.id}: nomor ayat ${a.nomor} di posisi ${i + 1}`); errors++; }
      if (!a.potongan?.length || a.potongan.some((p) => !p.arab || !p.arti)) { console.error(`ERROR ${s.id}:${a.nomor} potongan kosong`); errors++; return; }
      if (norm(a.potongan.map((p) => p.arab).join('')) !== norm(a.arab)) { console.warn(`WARN  ${s.id}:${a.nomor} potongan != teks ayat (rasmnya berbeda)`); warns++; }
    });
  }
}
console.log(`Selesai: ${errors} error, ${warns} peringatan, ${seen.size} surah.`);
process.exit(errors ? 1 : 0);
