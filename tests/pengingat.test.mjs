// Tes unit pengingat harian lewat kalender HP (MP-13, A11).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PENGINGAT_JAM_BAWAAN,
  PENGINGAT_NAMA_BERKAS,
  PENGINGAT_UID,
  buatPengingatIcs,
  jamPengingatSah,
  kirimBerkasKalender,
  lipatBarisIcs,
} from '../data/pengingat.js';

const OKTET = (s) => new TextEncoder().encode(s).length;
const tanggal = new Date(2026, 11, 30, 9, 0, 0); // 30 Des 2026, jam lokal
const sekarang = new Date(Date.UTC(2026, 11, 30, 2, 0, 0));

function bacaBaris(ics) {
  return ics.split('\r\n').filter((b) => b.length > 0);
}

test('pengingat: jam bawaan 18:30 dan isi .ics 18:30 benar', () => {
  assert.equal(PENGINGAT_JAM_BAWAAN, '18:30');
  const ics = buatPengingatIcs({ jam: '18:30', tanggal, sekarang });
  const baris = bacaBaris(ics);
  assert.ok(baris.includes('DTSTART:20261230T183000'), 'mulai 18:30 jam lokal');
  assert.ok(baris.includes('DTEND:20261230T184500'), 'durasi 15 menit');
  assert.ok(baris.includes('RRULE:FREQ=DAILY'), 'berulang harian');
  assert.ok(baris.includes(`UID:${PENGINGAT_UID}`), 'UID tetap');
  assert.equal(PENGINGAT_UID, 'murajaah-pengingat@421zona');
  assert.ok(baris.includes('DTSTAMP:20261230T020000Z'), 'DTSTAMP waktu UTC');
  assert.ok(baris.includes('BEGIN:VALARM') && baris.includes('TRIGGER:PT0S'), 'alarm tepat waktu');
  assert.ok(baris.includes('ACTION:DISPLAY'));
  assert.equal(ics.startsWith('BEGIN:VCALENDAR\r\n'), true);
  assert.equal(ics.endsWith('END:VCALENDAR\r\n'), true);
  assert.equal(/[^\r]\n/.test(ics), false, 'hanya CRLF, tanpa LF tunggal');
  assert.equal(/\n\r/.test(ics), false);
  // Jam lokal tanpa zona: DTSTART/DTEND tidak berakhiran Z.
  const dtstart = baris.find((b) => b.startsWith('DTSTART:'));
  const dtend = baris.find((b) => b.startsWith('DTEND:'));
  assert.equal(dtstart.endsWith('Z'), false);
  assert.equal(dtend.endsWith('Z'), false);
  assert.equal(dtstart.includes('TZID'), false);
});

test('pengingat: isi .ics 04:45 benar dan melewati tengah malam aman', () => {
  const ics = buatPengingatIcs({ jam: '04:45', tanggal, sekarang });
  const baris = bacaBaris(ics);
  assert.ok(baris.includes('DTSTART:20261230T044500'));
  assert.ok(baris.includes('DTEND:20261230T050000'));
  assert.ok(baris.includes('RRULE:FREQ=DAILY'));

  const lewat = buatPengingatIcs({ jam: '23:50', tanggal, sekarang });
  const barisLewat = bacaBaris(lewat);
  assert.ok(barisLewat.includes('DTSTART:20261230T235000'));
  assert.ok(barisLewat.includes('DTEND:20261231T000500'), 'selesai ke hari berikutnya');
});

test('pengingat: jam tidak sah ditolak, pemeriksa jam benar', () => {
  assert.equal(jamPengingatSah('18:30'), true);
  assert.equal(jamPengingatSah('04:45'), true);
  assert.equal(jamPengingatSah('24:00'), false);
  assert.equal(jamPengingatSah('18:60'), false);
  assert.equal(jamPengingatSah('18.30'), false);
  assert.equal(jamPengingatSah(''), false);
  assert.equal(jamPengingatSah(undefined), false);
  assert.throws(() => buatPengingatIcs({ jam: '25:99', tanggal, sekarang }), RangeError);
  // Jam kosong dari isian dipakai nilai bawaan.
  assert.ok(bacaBaris(buatPengingatIcs({ tanggal, sekarang })).includes('DTSTART:20261230T183000'));
});

test('pengingat: lipatan 75 oktet, sambungan spasi, huruf tidak terpotong', () => {
  const ascii = `SUMMARY:${'A'.repeat(200)}`;
  const lipat = lipatBarisIcs(ascii).split('\r\n');
  assert.ok(lipat.length > 1);
  assert.equal(lipat[0].length, 75);
  for (const b of lipat) assert.ok(OKTET(b) <= 75, `baris ≤75 oktet (${OKTET(b)})`);
  for (const b of lipat.slice(1)) assert.equal(b.startsWith(' '), true, 'sambungan diawali spasi');
  assert.equal(lipat.map((b, i) => (i === 0 ? b : b.slice(1))).join(''), ascii, 'isi utuh kembali');

  // Huruf 2 dan 4 oktet tidak boleh terbelah.
  const arab = `DESCRIPTION:${'مُرَاجَعَة '.repeat(30)}`;
  const lipatArab = lipatBarisIcs(arab).split('\r\n');
  for (const b of lipatArab) {
    assert.ok(OKTET(b) <= 75, `baris Arab ≤75 oktet (${OKTET(b)})`);
    assert.equal(b.includes('\uFFFD'), false, 'tanpa pengganti huruf rusak');
  }
  assert.equal(lipatArab.map((b, i) => (i === 0 ? b : b.slice(1))).join(''), arab);

  // Semua baris .ics yang nyata juga ≤75 oktet.
  for (const jam of ['04:45', '18:30']) {
    for (const b of bacaBaris(buatPengingatIcs({ jam, tanggal, sekarang }))) {
      assert.ok(OKTET(b) <= 75, `baris ${jam} ≤75 oktet (${OKTET(b)}): ${b}`);
    }
  }
});

test('pengingat: jalur menu berbagi dipakai bila peramban menerima berkas', async () => {
  const dibagikan = [];
  const diunduh = [];
  const nav = {
    share: async (data) => {
      dibagikan.push(data);
    },
    canShare: (data) => Boolean(data && data.files && data.files.length === 1),
  };
  const isi = buatPengingatIcs({ jam: '04:45', tanggal, sekarang });
  const hasil = await kirimBerkasKalender({
    isi,
    nav,
    unduh: async (a, b) => {
      diunduh.push([a, b]);
      return true;
    },
  });
  assert.equal(hasil, 'dibagikan');
  assert.equal(dibagikan.length, 1);
  assert.equal(dibagikan[0].files.length, 1);
  assert.equal(dibagikan[0].files[0].name, PENGINGAT_NAMA_BERKAS);
  assert.equal(dibagikan[0].files[0].name, 'murajaah-pengingat.ics');
  assert.equal(dibagikan[0].files[0].type, 'text/calendar');
  assert.equal(await dibagikan[0].files[0].text(), isi);
  assert.deepEqual(diunduh, [], 'tidak mengunduh saat berbagi dipakai');
});

test('pengingat: tanpa dukungan berbagi berkas, berkas diunduh', async () => {
  const diunduh = [];
  const isi = buatPengingatIcs({ jam: '18:30', tanggal, sekarang });
  const hasil = await kirimBerkasKalender({
    isi,
    nav: { share: async () => {}, canShare: () => false },
    unduh: async (a, b) => {
      diunduh.push([a, b]);
      return true;
    },
  });
  assert.equal(hasil, 'diunduh');
  assert.equal(diunduh.length, 1);
  assert.equal(diunduh[0][1], 'murajaah-pengingat.ics');
  assert.equal(diunduh[0][0], isi);

  // Tanpa navigator.share sama sekali (peramban lama).
  const unduh2 = [];
  const hasil2 = await kirimBerkasKalender({
    isi,
    nav: {},
    unduh: async (a, b) => {
      unduh2.push([a, b]);
      return true;
    },
  });
  assert.equal(hasil2, 'diunduh');
  assert.equal(unduh2.length, 1);
});

test('pengingat: membatalkan menu berbagi bukan kegagalan dan tidak mengunduh', async () => {
  const unduh = [];
  const nav = {
    canShare: () => true,
    share: async () => {
      const err = new Error('Dibatalkan');
      err.name = 'AbortError';
      throw err;
    },
  };
  const hasil = await kirimBerkasKalender({
    isi: buatPengingatIcs({ jam: '18:30', tanggal, sekarang }),
    nav,
    unduh: async () => {
      unduh.push(1);
      return true;
    },
  });
  assert.equal(hasil, 'dibatalkan');
  assert.deepEqual(unduh, []);

  // Berbagi gagal karena sebab lain: tetap sediakan unduhan.
  const unduh3 = [];
  const hasil3 = await kirimBerkasKalender({
    isi: 'BEGIN:VCALENDAR\r\n',
    nav: {
      canShare: () => true,
      share: async () => {
        throw new Error('tidak didukung');
      },
    },
    unduh: async () => {
      unduh3.push(1);
      return true;
    },
  });
  assert.equal(hasil3, 'diunduh');
  assert.equal(unduh3.length, 1);

  // canShare melempar galat: dianggap tidak didukung.
  const unduh4 = [];
  const hasil4 = await kirimBerkasKalender({
    isi: 'BEGIN:VCALENDAR\r\n',
    nav: {
      canShare: () => {
        throw new Error('aneh');
      },
      share: async () => {},
    },
    unduh: async () => {
      unduh4.push(1);
      return true;
    },
  });
  assert.equal(hasil4, 'diunduh');
  assert.equal(unduh4.length, 1);
});

test('pengingat: unduhan gagal dilaporkan gagal, BOM/hari tidak bocor', async () => {
  const hasil = await kirimBerkasKalender({
    isi: 'BEGIN:VCALENDAR\r\n',
    nav: {},
    unduh: async () => false,
  });
  assert.equal(hasil, 'gagal');
  const ics = buatPengingatIcs({ jam: '04:45', tanggal, sekarang });
  assert.equal(ics.includes('X-WR-TIMEZONE'), false, 'tanpa zona waktu');
  assert.equal(/^METHOD:PUBLISH$/m.test(ics), true);
});
