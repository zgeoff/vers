import { expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createStubBin, runBashScript } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';

function setupTest() {
  const tempDirectory = createTempDir('install-litestream-').path;
  const repo = join(tempDirectory, 'repo');

  mkdirSync(join(repo, 'scripts'), { recursive: true });
  mkdirSync(join(repo, 'services'));

  copyFileSync(
    join(import.meta.dir, 'install-litestream.sh'),
    join(repo, 'scripts', 'install-litestream.sh'),
  );

  writeFileSync(
    join(repo, 'services', 'Dockerfile'),
    'FROM scratch\nCOPY --from=litestream/litestream:0.5.21@sha256:abc \\\n  /usr/local/bin/litestream /usr/local/bin/litestream\n',
  );

  return {
    tempDirectory,
    stubDirectory: join(tempDirectory, 'bin'),
    script: join(repo, 'scripts', 'install-litestream.sh'),
  };
}

test('it retries a pull that the registry fails, then copies the binary out', async () => {
  const ctx = setupTest();

  const docker = createStubBin(ctx.stubDirectory, 'docker', {
    answers: [
      { args: ['pull'], exitCode: 1, stderr: '502 Bad Gateway\n' },
      { args: ['pull'], exitCode: 1, stderr: '502 Bad Gateway\n' },
      { args: ['pull'] },
      { args: ['create'], stdout: 'c0ffee\n' },
      { args: ['cp'] },
      { args: ['rm'], stdout: 'c0ffee\n' },
    ],
  });

  const result = await runBashScript({
    ...ctx,
    args: [],
    commands: ['dirname', 'sed', 'mkdir', 'sleep'],
    env: { LITESTREAM_PULL_ATTEMPTS: '3', LITESTREAM_PULL_WAIT: '0' },
  });

  expect({ result, calls: docker.readCalls().map((call) => call.argv) }).toStrictEqual({
    result: {
      exitCode: 0,
      stdout: '',
      stderr:
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 1 of 3), retrying in 0s\n' +
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 2 of 3), retrying in 0s\n',
    },
    calls: [
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['create', 'litestream/litestream:0.5.21@sha256:abc'],
      ['cp', 'c0ffee:/usr/local/bin/litestream', 'tmp/bin/litestream'],
      ['rm', 'c0ffee'],
    ],
  });
});

test('it fails once every pull has failed, and creates no container', async () => {
  const ctx = setupTest();

  const docker = createStubBin(ctx.stubDirectory, 'docker', {
    answers: [{ args: ['pull'], exitCode: 1, stderr: '502 Bad Gateway\n' }],
  });

  const result = await runBashScript({
    ...ctx,
    args: [],
    commands: ['dirname', 'sed', 'mkdir', 'sleep'],
    env: { LITESTREAM_PULL_ATTEMPTS: '3', LITESTREAM_PULL_WAIT: '0' },
  });

  expect({ result, calls: docker.readCalls().map((call) => call.argv) }).toStrictEqual({
    result: {
      exitCode: 1,
      stdout: '',
      stderr:
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 1 of 3), retrying in 0s\n' +
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 2 of 3), retrying in 0s\n' +
        '502 Bad Gateway\n' +
        'install-litestream: docker pull litestream/litestream:0.5.21@sha256:abc failed 3 times\n',
    },
    calls: [
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
    ],
  });
});
