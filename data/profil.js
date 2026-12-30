/**
 * data/profil.js — Mesin simpan profil anak (bagian A, tanpa tampilan).
 * Daftar profil hanya disimpan di localStorage perangkat ini dan tidak
 * dikirim ke mana pun. Profil "utama" memakai kunci state lama apa adanya
 * supaya progres pengguna lama tetap utuh tanpa pemindahan data.
 */

export const KUNCI_PROFIL = 'murajaah_profil_v1';
export const KUNCI_STATE_UTAMA = 'hafalan_juz30_state_v2';
export const ID_UTAMA = 'utama';
export const MAKS_PROFIL = 4;
const ID_SAH = /^[a-z0-9-]{1,24}$/;

function bawaan() {
  return { aktif: ID_UTAMA, daftar: [{ id: ID_UTAMA, nama: 'Utama' }] };
}

function namaSah(nama) {
  if (typeof nama !== 'string') return false;
  const panjang = Array.from(nama.trim()).length;
  return panjang >= 1 && panjang <= 12;
}

function localStorageAman() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function baca() {
  const ls = localStorageAman();
  if (!ls) return bawaan();
  try {
    const teks = ls.getItem(KUNCI_PROFIL);
    if (!teks) return bawaan();
    const obj = JSON.parse(teks);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return bawaan();
    if (!Array.isArray(obj.daftar) || obj.daftar.length < 1 || obj.daftar.length > MAKS_PROFIL) {
      return bawaan();
    }
    const daftar = [];
    const ids = new Set();
    for (const item of obj.daftar) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return bawaan();
      const { id, nama } = item;
      if (typeof id !== 'string' || !ID_SAH.test(id) || ids.has(id)) return bawaan();
      if (!namaSah(nama)) return bawaan();
      ids.add(id);
      daftar.push({ id, nama: nama.trim() });
    }
    // Profil pertama harus "utama": kunci state lama tidak boleh dipindah.
    if (daftar[0].id !== ID_UTAMA || !ids.has(ID_UTAMA)) return bawaan();
    return { aktif: ids.has(obj.aktif) ? obj.aktif : ID_UTAMA, daftar };
  } catch {
    return bawaan();
  }
}

function simpan(state) {
  const ls = localStorageAman();
  if (!ls) return false;
  try {
    ls.setItem(KUNCI_PROFIL, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function idBaru(daftar) {
  const dipakai = new Set(daftar.map((p) => p.id));
  let n = 1;
  while (dipakai.has(`p${n}`)) n += 1;
  return `p${n}`;
}

/** Salinan daftar profil: [{ id, nama }], selalu diawali "utama". */
export function daftarProfil() {
  return baca().daftar.map((p) => ({ id: p.id, nama: p.nama }));
}

/** Profil yang sedang aktif: { id, nama }. */
export function profilAktif() {
  const state = baca();
  const profil = state.daftar.find((p) => p.id === state.aktif);
  return profil ? { id: profil.id, nama: profil.nama } : { ...state.daftar[0] };
}

/** Menambah profil baru (maksimal 4, nama 1–12 karakter). Mengembalikan profil baru atau null. */
export function tambahProfil(nama) {
  if (!namaSah(nama)) return null;
  const state = baca();
  if (state.daftar.length >= MAKS_PROFIL) return null;
  const profil = { id: idBaru(state.daftar), nama: nama.trim() };
  state.daftar.push(profil);
  return simpan(state) ? { ...profil } : null;
}

/** Mengganti nama profil; "utama" juga boleh diganti nama. */
export function gantiNama(id, nama) {
  if (!namaSah(nama)) return false;
  const state = baca();
  const profil = state.daftar.find((p) => p.id === id);
  if (!profil) return false;
  profil.nama = nama.trim();
  return simpan(state);
}

/** Memilih profil aktif; profil harus ada di daftar. */
export function pilihProfil(id) {
  const state = baca();
  if (typeof id !== 'string' || !state.daftar.some((p) => p.id === id)) return false;
  state.aktif = id;
  return simpan(state);
}

/**
 * Menghapus profil (kecuali "utama").
 * Hanya daftar profil yang diubah; tidak menghapus atau menyentuh kunci state
 * profil mana pun maupun kunci localStorage lainnya.
 */
export function hapusProfil(id) {
  if (id === ID_UTAMA) return false;
  const state = baca();
  const indeks = state.daftar.findIndex((p) => p.id === id);
  if (indeks < 0) return false;
  state.daftar.splice(indeks, 1);
  if (state.aktif === id) state.aktif = ID_UTAMA;
  return simpan(state);
}

/**
 * Menghapus profil beserta kunci state miliknya (dipakai tampilan A10).
 * Profil "utama" tidak bisa dihapus dan kunci lamanya tidak pernah disentuh.
 * Mengembalikan true bila profil terhapus.
 */
export function hapusProfilDenganData(id) {
  if (typeof id !== 'string' || id === ID_UTAMA) return false;
  const kunci = kunciState(id);
  if (!hapusProfil(id)) return false;
  const ls = localStorageAman();
  if (ls) {
    try {
      ls.removeItem(kunci);
    } catch {
      // Penyimpanan dibatasi: abaikan, daftar profil sudah diperbarui.
    }
  }
  return true;
}

/** Kunci localStorage state untuk sebuah profil: "utama" memakai kunci lama. */
export function kunciState(id = ID_UTAMA) {
  if (typeof id !== 'string' || id === ID_UTAMA || !ID_SAH.test(id)) return KUNCI_STATE_UTAMA;
  return `${KUNCI_STATE_UTAMA}__${id}`;
}

/** Kunci state profil yang sedang aktif. */
export function kunciStateAktif() {
  return kunciState(profilAktif().id);
}
