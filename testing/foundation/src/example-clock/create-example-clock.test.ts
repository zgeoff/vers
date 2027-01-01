import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createExampleClock } from './create-example-clock';

function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'vers-example-clock-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  return { directory, clock: createExampleClock(directory) };
}

test('it tells the real time in a new folder', () => {
  const ctx = setupTest();
  const before = Date.now();

  expect(ctx.clock.now()).toBeWithin(before, Date.now() + 1);
});

test('it runs ahead by the time that a trial passed', () => {
  const ctx = setupTest();

  writeFileSync(join(ctx.directory, 'example-time-passed'), '60000');

  const before = Date.now();

  expect(ctx.clock.now()).toBeWithin(before + 60_000, Date.now() + 60_001);
});

test('it moves a stopped clock on by the time that a trial passed', () => {
  const ctx = setupTest();

  writeFileSync(join(ctx.directory, 'example-time'), '1000');
  writeFileSync(join(ctx.directory, 'example-time-passed'), '500');

  expect(ctx.clock.now()).toBe(1500);
});
