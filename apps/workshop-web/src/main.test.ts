import { expect, onTestFinished, test } from 'bun:test';
import { resolve } from 'node:path';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';

test('it names the game that a pull reaches on stderr, and prints only its address on stdout', async () => {
  const programs = createTempDir('programs').path;

  createStubBin(programs, 'op', { answers: [{ args: [], exitCode: 1 }] });
  createStubBin(programs, 'flyctl');

  const child = Bun.spawn([process.execPath, resolve(import.meta.dir, 'main.ts'), '--live'], {
    env: {
      PATH: `${programs}:${process.env['PATH'] ?? ''}`,
      WORKSHOP_FOLDER: createTempDir('workshop').path,
      WORKSHOP_PORT: '0',
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  onTestFinished(() => {
    child.kill();
  });

  const reader = child.stdout.pipeThrough(new TextDecoderStream()).getReader();

  const opened = await reader.read();

  const address = /http:\S+/u.exec(opened.value ?? '')?.[0] ?? '';

  await fetch(`${address}rpc/content/pull`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ json: {} }),
  });

  child.kill();

  const [printed, noted] = await Promise.all([reader.read(), new Response(child.stderr).text()]);

  expect(opened.value).toStartWith('The workshop is open at ');
  expect(printed.value).toBeUndefined();
  expect(noted).toContain('Reaching the live game.');
});
