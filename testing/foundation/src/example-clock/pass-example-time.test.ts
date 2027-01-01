import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createExampleClock } from './create-example-clock';
import { passExampleTime } from './pass-example-time';

test('it adds to the time that a trial passed before', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vers-pass-time-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  writeFileSync(join(directory, 'example-time'), '1000');

  const clock = createExampleClock(directory);

  passExampleTime(directory, 200);
  passExampleTime(directory, 300);

  expect(clock.now()).toBe(1500);
});
