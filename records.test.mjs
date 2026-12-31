import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRecords } from './records.mjs';

test('every possible byte split preserves Unicode, tabs and line breaks', async () => {
  const records = ['first', '日本\t🌲\n', 'last'];
  const bytes = Buffer.from(records.join('\0') + '\0');
  for (let i = 0; i <= bytes.length; i++) {
    const seen = [];
    await readRecords([bytes.subarray(0, i), bytes.subarray(i)], row => seen.push(row));
    assert.deepEqual(seen, records);
  }
});

test('reject malformed UTF-8 and incomplete final records', async () => {
  for (const bytes of [[255, 0], [65, 0, 240], [65, 0, 66]]) {
    await assert.rejects(readRecords([Buffer.from(bytes)], () => {}));
  }
});
