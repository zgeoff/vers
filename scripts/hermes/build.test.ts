import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createStubBin, runBashScript } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';

function setupTest() {
  const tempDirectory = createTempDir('hermes-recipe-').path;
  const stubDirectory = join(tempDirectory, 'bin');

  for (const name of ['apt-get', 'mkdir', 'tar', 'strip', 'chmod', 'bash']) {
    createStubBin(stubDirectory, name);
  }

  const cmake = createStubBin(stubDirectory, 'cmake', { recordEnv: ['CC', 'CXX'] });

  return { tempDirectory, stubDirectory, cmake };
}

test('it builds the runtime with one job even when the memory counters are unavailable', async () => {
  const ctx = setupTest();

  createStubBin(ctx.stubDirectory, 'cat', { answers: [{ args: [], exitCode: 1 }] });

  const result = await runBashScript({
    ...ctx,
    script: join(import.meta.dir, 'build.sh'),
    args: [],
    commands: [],
    env: {},
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: '',
    stderr: expect.stringContaining('real'),
  });

  expect(ctx.cmake.readCalls()).toMatchObject([
    {
      env: { CC: 'clang-17', CXX: 'clang++-17' },
      argv: expect.arrayContaining([
        '-DCMAKE_BUILD_TYPE=Release',
        '-DCMAKE_C_FLAGS_RELEASE=-O2 -DNDEBUG',
        '-DCMAKE_CXX_FLAGS_RELEASE=-O2 -DNDEBUG',
        '-DHERMES_RELEASE_VERSION=260318099.0.9',
        '-DHERMES_ENABLE_INTL=ON',
        '-DHERMES_USE_STATIC_ICU=ON',
      ]),
    },
    { argv: ['--build', '/build', '--target', 'hermes', '--parallel', '1'] },
  ]);
});
