import { expect, test } from 'bun:test';
import { chmod, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import { runHermesCheck } from './run-hermes-check';

async function setupTest() {
  const directory = createTempDir('hermes-check-').path;
  const archive = join(directory, 'hermes-v260318099.0.9-linux-x64.tar.xz');
  const stage = join(directory, 'stage');
  const runtime = join(stage, 'bin/hermes');
  const ran = join(directory, 'ran');
  const answer = join(directory, 'answer');

  const script = `#!/bin/sh
cat "$1" > "${ran}"
cat "${answer}"
`;

  await mkdir(join(stage, 'bin'), { recursive: true });

  await Bun.write(runtime, script);

  await chmod(runtime, 0o755);
  await $`tar -cJf ${archive} -C ${stage} bin/hermes`;

  const bytes = await Bun.file(archive).arrayBuffer();

  const pins = {
    archiveSHA256: new Bun.CryptoHasher('sha256').update(bytes).digest('hex'),
    runtimeSHA256: new Bun.CryptoHasher('sha256').update(script).digest('hex'),
  };

  return { directory, pins, ran, answer };
}

test('it refuses a changed archive before extracting it', async () => {
  const ctx = await setupTest();

  await expect(
    runHermesCheck(ctx.directory, { ...ctx.pins, archiveSHA256: '0'.repeat(64) }),
  ).rejects.toThrow('SHA-256 mismatch');

  const extracted = await Bun.file(join(ctx.directory, 'bin/hermes')).exists();

  expect(extracted).toBe(false);
});

test('it refuses a changed executable before starting it', async () => {
  const ctx = await setupTest();

  await expect(
    runHermesCheck(ctx.directory, { ...ctx.pins, runtimeSHA256: '0'.repeat(64) }),
  ).rejects.toThrow('SHA-256 mismatch');

  const ran = await Bun.file(ctx.ran).exists();

  expect(ran).toBe(false);
});

test('it refuses an unexpected bytecode version', async () => {
  const ctx = await setupTest();

  await Bun.write(ctx.answer, '260318099.0.9 96 42');

  await expect(runHermesCheck(ctx.directory, ctx.pins)).rejects.toThrow('Unexpected Hermes result');
});

test('it runs a JavaScript probe on the verified executable', async () => {
  const ctx = await setupTest();

  await Bun.write(ctx.answer, '260318099.0.9 99 42');

  await runHermesCheck(ctx.directory, ctx.pins);

  const probe = await Bun.file(ctx.ran).text();

  expect(probe).toContain('HermesInternal.getRuntimeProperties()');
});
