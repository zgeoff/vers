import { expect, onTestFinished, test } from 'bun:test';
import { join, resolve } from 'node:path';
import { waitFor } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';

test('it names the game that a pull reaches on stderr, and prints only its address on stdout', async () => {
  const programs = createTempDir('programs').path;
  const folder = createTempDir('workshop').path;
  const printed = Bun.file(join(folder, 'stdout.txt'));
  const noted = Bun.file(join(folder, 'stderr.txt'));

  createStubBin(programs, 'op', { answers: [{ args: [], exitCode: 1 }] });
  createStubBin(programs, 'flyctl');

  const child = Bun.spawn([process.execPath, resolve(import.meta.dir, 'main.ts'), '--live'], {
    env: {
      PATH: `${programs}:${process.env['PATH'] ?? ''}`,
      WORKSHOP_FOLDER: folder,
      WORKSHOP_PORT: '0',
    },
    stdout: printed,
    stderr: noted,
  });

  onTestFinished(() => {
    child.kill();
  });

  const address = await waitFor(async () => {
    const line = await printed.text();

    const opened = /http:\S+(?=.*\n)/u.exec(line);

    expect(opened).not.toBeNull();

    return opened?.[0] ?? '';
  });

  await fetch(`${address}rpc/content/pull`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ json: {} }),
  });

  child.kill();

  await child.exited;

  const [stdout, stderr] = await Promise.all([printed.text(), noted.text()]);

  expect({ stdout, stderr }).toStrictEqual({
    stdout: `The workshop is open at ${address} on the live game. Stop it with Ctrl+C.\n`,
    stderr: 'Reaching the live game.\n',
  });
});
