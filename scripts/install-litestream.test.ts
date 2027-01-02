import { expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createStubBin, runBashScript } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';

function setupTest() {
  const tempDirectory = createTempDir('install-litestream-').path;
  const stubDirectory = join(tempDirectory, 'bin');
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
    stubDirectory,
    sleep: createStubBin(stubDirectory, 'sleep', { answers: [{ args: [] }] }),
    script: join(repo, 'scripts', 'install-litestream.sh'),
  };
}

test('it copies the binary out of a local image without pulling it', async () => {
  const ctx = setupTest();

  const docker = createStubBin(ctx.stubDirectory, 'docker', {
    answers: [
      { args: ['image', 'inspect'], stdout: '[]\n' },
      { args: ['create'], stdout: 'c0ffee\n' },
      { args: ['cp'] },
      { args: ['rm'], stdout: 'c0ffee\n' },
    ],
  });

  const result = await runBashScript({
    ...ctx,
    args: [],
    commands: ['dirname', 'sed', 'mkdir'],
    env: {},
  });

  expect({ result, calls: docker.readCalls().map((call) => call.argv) }).toStrictEqual({
    result: { exitCode: 0, stdout: '', stderr: '' },
    calls: [
      ['image', 'inspect', 'litestream/litestream:0.5.21@sha256:abc'],
      ['create', 'litestream/litestream:0.5.21@sha256:abc'],
      ['cp', 'c0ffee:/usr/local/bin/litestream', 'tmp/bin/litestream'],
      ['rm', 'c0ffee'],
    ],
  });
});

test('it retries a pull that the registry fails, then copies the binary out', async () => {
  const ctx = setupTest();

  const docker = createStubBin(ctx.stubDirectory, 'docker', {
    answers: [
      { args: ['image', 'inspect'], exitCode: 1 },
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
    commands: ['dirname', 'sed', 'mkdir'],
    env: { LITESTREAM_PULL_WAIT: '1' },
  });

  expect({
    result,
    docker: docker.readCalls().map((call) => call.argv),
    sleep: ctx.sleep.readCalls().map((call) => call.argv),
  }).toStrictEqual({
    result: {
      exitCode: 0,
      stdout: '',
      stderr:
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 1 of 5), retrying in 1s\n' +
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 2 of 5), retrying in 2s\n',
    },
    docker: [
      ['image', 'inspect', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['create', 'litestream/litestream:0.5.21@sha256:abc'],
      ['cp', 'c0ffee:/usr/local/bin/litestream', 'tmp/bin/litestream'],
      ['rm', 'c0ffee'],
    ],
    sleep: [['1'], ['2']],
  });
});

test('it fails once five pulls have failed, and creates no container', async () => {
  const ctx = setupTest();

  const docker = createStubBin(ctx.stubDirectory, 'docker', {
    answers: [
      { args: ['image', 'inspect'], exitCode: 1 },
      { args: ['pull'], exitCode: 1, stderr: '502 Bad Gateway\n' },
    ],
  });

  const result = await runBashScript({
    ...ctx,
    args: [],
    commands: ['dirname', 'sed', 'mkdir'],
    env: { LITESTREAM_PULL_WAIT: '1' },
  });

  expect({
    result,
    docker: docker.readCalls().map((call) => call.argv),
    sleep: ctx.sleep.readCalls().map((call) => call.argv),
  }).toStrictEqual({
    result: {
      exitCode: 1,
      stdout: '',
      stderr:
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 1 of 5), retrying in 1s\n' +
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 2 of 5), retrying in 2s\n' +
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 3 of 5), retrying in 4s\n' +
        '502 Bad Gateway\n' +
        'install-litestream: docker pull failed (attempt 4 of 5), retrying in 8s\n' +
        '502 Bad Gateway\n' +
        'install-litestream: docker pull litestream/litestream:0.5.21@sha256:abc failed 5 times\n',
    },
    docker: [
      ['image', 'inspect', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
      ['pull', '--quiet', 'litestream/litestream:0.5.21@sha256:abc'],
    ],
    sleep: [['1'], ['2'], ['4'], ['8']],
  });
});

test('it reads a zero-padded wait as decimal seconds', async () => {
  const ctx = setupTest();

  createStubBin(ctx.stubDirectory, 'docker', {
    answers: [
      { args: ['image', 'inspect'], exitCode: 1 },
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
    commands: ['dirname', 'sed', 'mkdir'],
    env: { LITESTREAM_PULL_WAIT: '08' },
  });

  expect({
    exitCode: result.exitCode,
    sleep: ctx.sleep.readCalls().map((call) => call.argv),
  }).toStrictEqual({ exitCode: 0, sleep: [['8'], ['16']] });
});

test('it refuses a wait that is not a whole number of seconds, and pulls nothing', async () => {
  const ctx = setupTest();
  const docker = createStubBin(ctx.stubDirectory, 'docker', { answers: [{ args: ['image'] }] });

  const result = await runBashScript({
    ...ctx,
    args: [],
    commands: ['dirname', 'sed', 'mkdir'],
    env: { LITESTREAM_PULL_WAIT: '1.5' },
  });

  expect({ result, docker: docker.readCalls() }).toStrictEqual({
    result: {
      exitCode: 2,
      stdout: '',
      stderr:
        "install-litestream: LITESTREAM_PULL_WAIT must be a whole number of seconds, not '1.5'\n",
    },
    docker: [],
  });
});
