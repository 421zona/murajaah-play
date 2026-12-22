import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_REMINDER_DAYS,
  STORAGE_KEY,
  dismissBackupReminder,
  exportProgressToFile,
  hasMemorizationProgress,
  loadProgressState,
  shouldShowBackupReminder,
} from '../storage.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-22T12:00:00.000Z');

function makeState(overrides = {}) {
  return {
    progress: {},
    levelSelesai: [],
    terakhirEkspor: null,
    pengingatCadanganDitutup: null,
    ...overrides,
  };
}

const withProgress = {
  progress: {
    'an-naba': {
      1: { status: 'hafal', repeats: 1 },
    },
  },
};

test('pengingat hanya muncul bila ada progres hafalan', () => {
  assert.equal(BACKUP_REMINDER_DAYS, 7);
  assert.equal(hasMemorizationProgress(makeState()), false);
  assert.equal(
    hasMemorizationProgress(
      makeState({
        progress: { 'an-naba': { 1: { status: 'belum', repeats: 0 } } },
      })
    ),
    false
  );
  assert.equal(
    hasMemorizationProgress(
      makeState({
        progress: { 'an-naba': { 1: { status: 'ulang', repeats: 0 } } },
      })
    ),
    true
  );
  assert.equal(
    hasMemorizationProgress(makeState({ levelSelesai: ['an-naba:1'] })),
    true
  );
  assert.equal(shouldShowBackupReminder(makeState(), NOW), false);
});

test('pengingat muncul setelah 7 hari sejak ekspor terakhir atau belum pernah ekspor', () => {
  assert.equal(shouldShowBackupReminder(makeState(withProgress), NOW), true);

  const recent = makeState({
    ...withProgress,
    terakhirEkspor: new Date(NOW.getTime() - 6 * DAY_MS).toISOString(),
  });
  assert.equal(shouldShowBackupReminder(recent, NOW), false);

  const due = makeState({
    ...withProgress,
    terakhirEkspor: new Date(NOW.getTime() - 7 * DAY_MS).toISOString(),
  });
  assert.equal(shouldShowBackupReminder(due, NOW), true);

  const future = makeState({
    ...withProgress,
    terakhirEkspor: new Date(NOW.getTime() + DAY_MS).toISOString(),
  });
  assert.equal(shouldShowBackupReminder(future, NOW), false);
});

test('pengingat bisa ditutup dan disembunyikan selama 7 hari', () => {
  const state = makeState(withProgress);
  dismissBackupReminder(state, NOW);
  assert.equal(state.pengingatCadanganDitutup, NOW.toISOString());

  assert.equal(
    shouldShowBackupReminder(state, new Date(NOW.getTime() + 6 * DAY_MS)),
    false
  );
  assert.equal(
    shouldShowBackupReminder(state, new Date(NOW.getTime() + 7 * DAY_MS)),
    true
  );
});

test('state mempertahankan waktu ekspor dan penutupan pengingat', () => {
  const prevWin = globalThis.window;
  const saved = JSON.stringify({
    ...makeState(withProgress),
    terakhirEkspor: '2026-12-01T10:00:00.000Z',
    pengingatCadanganDitutup: '2026-12-10T10:00:00.000Z',
  });
  globalThis.window = {
    localStorage: {
      getItem: (key) => (key === STORAGE_KEY ? saved : null),
    },
  };
  try {
    const loaded = loadProgressState();
    assert.equal(loaded.terakhirEkspor, '2026-12-01T10:00:00.000Z');
    assert.equal(loaded.pengingatCadanganDitutup, '2026-12-10T10:00:00.000Z');
  } finally {
    globalThis.window = prevWin;
  }
});

test('ekspor memperbarui waktu ekspor dan menghapus penutupan pengingat', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;
  let capturedBlob = null;
  let clicked = false;

  const link = {
    href: '',
    download: '',
    rel: '',
    click() {
      clicked = true;
    },
  };
  globalThis.document = {
    createElement: () => link,
    body: {
      appendChild() {},
      removeChild() {},
    },
  };
  globalThis.window = { setTimeout: () => 0 };
  URL.createObjectURL = (blob) => {
    capturedBlob = blob;
    return 'blob:test';
  };
  URL.revokeObjectURL = () => {};

  try {
    const state = makeState({
      ...withProgress,
      pengingatCadanganDitutup: '2026-12-01T00:00:00.000Z',
    });
    const filename = exportProgressToFile(state);

    assert.match(filename, /^hafalan-juz30-progres-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(clicked, true);
    assert.equal(state.pengingatCadanganDitutup, null);
    assert.ok(state.terakhirEkspor);

    const exportedMs = Date.parse(state.terakhirEkspor);
    assert.equal(
      shouldShowBackupReminder(state, new Date(exportedMs + 6 * DAY_MS)),
      false
    );
    assert.equal(
      shouldShowBackupReminder(state, new Date(exportedMs + 7 * DAY_MS)),
      true
    );

    const payload = JSON.parse(await capturedBlob.text());
    assert.equal(payload.dieksportPada, state.terakhirEkspor);
    assert.equal(payload.progres['an-naba']['1'].status, 'hafal');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
  }
});
