import test from 'node:test';
import assert from 'node:assert/strict';
import { parseImportedProgress } from '../storage.js';

test('impor menolak input bukan JSON / terlalu besar', () => {
  assert.throws(() => parseImportedProgress('bukan json'));
  assert.throws(() => parseImportedProgress('x'.repeat(2 * 1024 * 1024 + 1)));
  assert.throws(() => parseImportedProgress('{"foo":1}'));
});

test('impor membersihkan prototype pollution dan nilai tak valid', () => {
  const s = parseImportedProgress(
    '{"skor":-5,"mode":"hack","progres":{"__proto__":{"1":{"status":"hafal"}},"an-naba":{"1":{"status":"x","repeats":-1},"abc":{}}}}'
  );
  assert.equal(s.skor, 0);
  assert.equal(s.mode, 'susun');
  assert.equal({}.status, undefined);
  assert.deepEqual(s.progress['an-naba'], { 1: { status: 'belum', repeats: 0 } });
});
