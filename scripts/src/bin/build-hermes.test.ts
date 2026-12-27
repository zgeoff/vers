import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { $ } from 'bun';

function setupTest() {
  const directory = createTempDir('hermes-build-').path;
  const started = join(directory, 'started');

  createStubBin(directory, 'curl', {
    script: '#!/bin/sh\nfor output do :; done\necho altered > "$output"',
  });

  createStubBin(directory, 'docker', { script: `#!/bin/sh\necho started > "${started}"` });

  return { directory, started };
}

test('it stops before Docker sees a changed source archive', async () => {
  const ctx = setupTest();
  const script = join(import.meta.dir, 'build-hermes.ts');

  const result = await $`${process.execPath} ${script}`
    .env({ PATH: ctx.directory, TMPDIR: ctx.directory })
    .quiet()
    .nothrow();

  const stderr = result.stderr.toString();

  const started = await Bun.file(ctx.started).exists();

  expect({ exitCode: result.exitCode, stderr }).toStrictEqual({
    exitCode: 1,
    stderr: expect.stringMatching(/SHA-256 mismatch for .*source\.tar\.gz/u),
  });

  expect(started).toBe(false);
});
