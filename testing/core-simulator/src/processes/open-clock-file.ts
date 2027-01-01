import assert from 'node:assert/strict';
import { closeSync, openSync, readSync, writeSync } from 'node:fs';

const WIDTH = 16;

// The simulated time in a file, so that each process reads it with no message on its way. Every write
// has the same length, so no reader sees part of one.
export function openClockFile(path: string, mode: 'read' | 'write') {
  const flag = mode === 'write' ? 'w' : 'r';
  const file = openSync(path, flag);

  return {
    now: () => {
      const bytes = Buffer.alloc(WIDTH);
      const length = readSync(file, bytes, 0, WIDTH, 0);

      assert.equal(length, WIDTH, 'The clock file holds no time');

      const nowMs = Number(bytes.toString());

      assert.ok(Number.isSafeInteger(nowMs), 'The clock file holds no time');

      return nowMs;
    },
    write: (nowMs: number) => {
      writeSync(file, String(nowMs).padStart(WIDTH, '0'), 0);
    },
    close: () => {
      closeSync(file);
    },
  };
}
