import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openClockFile } from './open-clock-file';

test('it reads the latest time that another process wrote', () => {
  const folder = mkdtempSync(join(tmpdir(), 'vers-clock-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true });
  });

  const path = join(folder, 'clock');
  const writer = openClockFile(path, 'write');

  writer.write(1_700_000_000_000);

  const reader = openClockFile(path, 'read');
  const first = reader.now();

  writer.write(5);

  const second = reader.now();

  writer.close();
  reader.close();

  expect([first, second]).toStrictEqual([1_700_000_000_000, 5]);
});

test.each(['/dev/null', '/dev/zero'])('it refuses %s, which holds no time', (path) => {
  const clock = openClockFile(path, 'read');

  onTestFinished(clock.close);

  expect(() => clock.now()).toThrow('The clock file holds no time');
});
