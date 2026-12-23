/**
 * tajwid.js — Rentang warna tajwid untuk teks Arab.
 *
 * Anotasi berasal dari Kode Pintar (kodepandai/colorful-quran, MIT) yang
 * dihitung ulang untuk teks Mushaf Standar Indonesia. Offset memakai indeks
 * karakter JavaScript (UTF-16) terhadap teks ayat penuh.
 *
 * Pewarnaan memakai CSS Custom Highlight API: rentang diwarnai tanpa memecah
 * text node, sehingga huruf Arab tetap tersambung dan harakat tidak bergeser.
 */

export const TAJWEED_RULES = [
  { class: 'ghunnah', label: 'Ghunnah', hint: 'Dengung 2 harakat' },
  { class: 'idgham-bighunnah', label: 'Idgam Bigunnah', hint: 'Dengung, huruf berikutnya melebur' },
  { class: 'idgham-bilaghunnah', label: 'Idgam Bilagunnah', hint: 'Tanpa dengung' },
  { class: 'idgham-mimi', label: 'Idgam Mimi', hint: 'Mim bertemu mim, dengung' },
  { class: 'ikhfa', label: 'Ikhfa', hint: 'Dengung samar' },
  { class: 'ikhfa-syafawi', label: 'Ikhfa Syafawi', hint: 'Mim sukun bertemu ba' },
  { class: 'iqlab', label: 'Iqlab', hint: 'Nun/tanwin menjadi mim' },
  { class: 'qalqalah', label: 'Qalqalah', hint: 'Pantulan huruf qalqalah' },
  { class: 'madd-wajib', label: 'Mad Wajib Muttasil', hint: '4–5 harakat' },
  { class: 'madd-jaiz', label: 'Mad Jaiz Munfasil', hint: '4–5 harakat' },
  { class: 'madd-arid-lissukun', label: 'Mad Arid Lissukun', hint: '2–6 harakat saat waqaf' },
  { class: 'madd-lazim-harfi', label: 'Mad Lazim Harfi', hint: '6 harakat' },
];

const KNOWN = new Set(TAJWEED_RULES.map((rule) => rule.class));
const PRIORITY = new Map(TAJWEED_RULES.map((rule, index) => [rule.class, index]));

/** Browser mendukung pewarnaan rentang tanpa memecah kata? */
export const HIGHLIGHT_SUPPORTED =
  typeof CSS !== 'undefined' &&
  'highlights' in CSS &&
  typeof Highlight === 'function' &&
  typeof Range === 'function';

/**
 * Awal rentang warna yang tidak membelah ligatur lam-alif. Bila rentang mulai
 * di alif/alif madda yang langsung didahului lam (boleh berharakat), awalnya
 * mundur ke lam itu; selain itu tidak berubah. Hanya untuk tampilan: anotasi
 * hukumnya sendiri tetap di alif.
 */
function lamAlifStart(text, from) {
  if (text[from] !== '\u0627' && text[from] !== '\u0622') return from;
  const lam = /\u0644\p{M}*$/u.exec(text.slice(0, from));
  return lam ? lam.index : from;
}

/**
 * Akhir rentang warna yang tidak membelah ligatur lam-alif. Bila rentang
 * [from, to) berakhir di lam (boleh berharakat) yang langsung diikuti
 * alif/alif madda, akhirnya maju melewati alif itu beserta harakatnya; selain
 * itu tidak berubah.
 */
function lamAlifEnd(text, from, to) {
  if (!/\u0644\p{M}*$/u.test(text.slice(from, to))) return to;
  const alif = /^\p{M}*[\u0627\u0622]\p{M}*/u.exec(text.slice(to));
  return alif ? to + alif[0].length : to;
}

/**
 * Potong anotasi ke rentang teks [start, start + text.length) dan kembalikan
 * offset lokal {from, to} yang siap dijadikan Range. Ligatur lam-alif diwarnai
 * utuh (lihat lamAlifStart dan lamAlifEnd).
 */
export function clippedRuns(text, start, annotations) {
  if (typeof text !== 'string' || !text || !Array.isArray(annotations)) return [];
  const from = Number(start) || 0;
  const to = from + text.length;
  const runs = [];
  for (const item of annotations) {
    if (!item || !KNOWN.has(item.class)) continue;
    const s = Math.max(from, Number(item.start));
    const e = Math.min(to, Number(item.end));
    if (!(Number.isFinite(s) && Number.isFinite(e)) || e <= s) continue;
    runs.push({
      className: item.class,
      from: lamAlifStart(text, s - from),
      to: lamAlifEnd(text, s - from, e - from),
    });
  }
  runs.sort((a, b) => a.from - b.from || b.to - a.to);
  return runs;
}

/**
 * Kelas dengan cakupan terpanjang di dalam teks ini. Dipakai hanya sebagai
 * fallback (browser tanpa Highlight API): seluruh potongan diwarnai satu kelas
 * agar huruf tidak terbelah, tanpa memberi petunjuk jawaban pada opsi game.
 */
export function dominantClass(text, start, annotations) {
  const runs = clippedRuns(text, start, annotations);
  if (runs.length === 0) return null;
  const totals = new Map();
  for (const run of runs) {
    totals.set(run.className, (totals.get(run.className) || 0) + (run.to - run.from));
  }
  let best = null;
  let bestLen = -1;
  for (const [className, len] of totals) {
    if (len > bestLen || (len === bestLen && PRIORITY.get(className) < PRIORITY.get(best))) {
      best = className;
      bestLen = len;
    }
  }
  return best;
}

/** Hitung offset awal/akhir setiap potongan di dalam teks ayat. */
export function indexChunkOffsets(ayah) {
  if (!ayah || !Array.isArray(ayah.potongan)) return;
  const words = [...ayah.arab.matchAll(/\S+/g)];
  let cursor = 0;
  for (const chunk of ayah.potongan) {
    const count = chunk.arab.trim().split(/\s+/).filter(Boolean).length;
    if (count > 0 && cursor + count <= words.length) {
      const first = words[cursor];
      const last = words[cursor + count - 1];
      chunk.start = first.index;
      chunk.end = last.index + last[0].length;
    } else {
      chunk.start = null;
      chunk.end = null;
    }
    cursor += count;
  }
}
