import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { expect, test } from '@playwright/test';
import { probeProgram } from './probe-program';

test.skip(process.platform !== 'linux', 'Only Linux links a PID to its program');

test('it finds a process that runs the program', () => {
  expect(probeProgram(process.pid, process.execPath)).toBe(true);
});

test('it refuses a process that runs another program', () => {
  expect(probeProgram(process.pid, '/bin/sh')).toBe(false);
});

test('it refuses a process that has ended', async () => {
  const child = spawn(process.execPath, ['--eval', '']);

  await once(child, 'exit');

  expect(probeProgram(child.pid ?? 0, process.execPath)).toBe(false);
});
