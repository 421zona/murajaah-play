/**
 * tajwid.js — Segmen warna tajwid untuk teks Arab.
 *
 * Anotasi berasal dari Kode Pintar (kodepandai/colorful-quran, MIT) yang
 * dihitung ulang untuk teks Mushaf Standar Indonesia. Offset memakai indeks
 * karakter JavaScript (UTF-16) terhadap teks ayat penuh.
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

/**
 * Pecah teks menjadi segmen {text, className}. className null berarti tanpa
 * warna. Anotasi dipotong ke rentang teks [start, start + text.length).
 */
export function buildTajweedSegments(text, start, annotations) {
  if (typeof text !== 'string' || (!annotations || annotations.length === 0)) {
    return [{ text: text || '', className: null }];
  }
  const from = Number(start) || 0;
  const to = from + text.length;
  const clipped = [];
  for (const item of annotations) {
    if (!item || !KNOWN.has(item.class)) continue;
    const s = Math.max(from, Number(item.start));
    const e = Math.min(to, Number(item.end));
    if (!(Number.isFinite(s) && Number.isFinite(e)) || e <= s) continue;
    clipped.push({ className: item.class, s, e });
  }
  if (clipped.length === 0) return [{ text, className: null }];

  clipped.sort((a, b) => a.s - b.s || b.e - a.e);
  const cuts = new Set([from, to]);
  for (const span of clipped) {
    cuts.add(span.s);
    cuts.add(span.e);
  }
  const points = [...cuts].sort((a, b) => a - b);
  const segments = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (b <= a) continue;
    const owner = clipped.find((span) => span.s <= a && span.e >= b);
    segments.push({ text: text.slice(a - from, b - from), className: owner ? owner.className : null });
  }
  // Gabungkan segmen bersebelahan dengan kelas yang sama.
  const merged = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const last = merged[merged.length - 1];
    if (last && last.className === seg.className) last.text += seg.text;
    else merged.push({ ...seg });
  }
  return merged;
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
