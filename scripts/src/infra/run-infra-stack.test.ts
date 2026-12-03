import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { runInfraStack } from './run-infra-stack';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'infra-stack-'));

  onTestFinished(() => rm(directory, { force: true, recursive: true }));

  const downloadFailure =
    "error: could not load provider: load plugin for neon provider 'urn:pulumi:prod::vers-infra::pulumi:providers:neon::default_0_13_0': rpc error: code = Unknown desc = github.com: GET https://github.com/kislerdm/terraform-provider-neon/releases/download/v0.13.0/terraform-provider-neon_0.13.0_linux_amd64.zip giving up after 1 attempt(s)";

  return { directory, downloadFailure };
}

test("it runs the pulumi stack script under op with the infra directory's env file and its arguments", async () => {
  const ctx = await setupTest();

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'op', {
    script: `#!/bin/sh\n${String.raw`printf '%s|%s\n' "$PWD" "$*"`}`,
  });

  const result = await runInfraStack({
    args: ['preview', '--refresh', '--diff'],
    infraPath: ctx.directory,
  });

  expect(result.stdout).toBe(
    `${ctx.directory}|run --env-file=.env.example -- bun ${join(import.meta.dirname, '../bin/pulumi-stack.ts')} preview --refresh --diff\n`,
  );
});

test("it keeps op's output and errors apart", async () => {
  const ctx = await setupTest();

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'op', {
    script: "#!/bin/sh\necho '{\"steps\": []}'\necho 'warning: slow provider' >&2",
  });

  const result = await runInfraStack({ args: ['preview', '--json'], infraPath: ctx.directory });

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: '{"steps": []}\n',
    stderr: 'warning: slow provider\n',
  });
});

test("it returns op's exit code when the command fails", async () => {
  const ctx = await setupTest();

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'op', {
    script: "#!/bin/sh\necho 'error: 1 change found' >&2\nexit 255",
  });

  const result = await runInfraStack({
    args: ['preview', '--expect-no-changes'],
    infraPath: ctx.directory,
  });

  expect(result).toStrictEqual({
    exitCode: 255,
    stdout: '',
    stderr: 'error: 1 change found\n',
  });
});

test('it runs the command again when the download of a provider fails, and returns the second run', async () => {
  const ctx = await setupTest();

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'op', {
    script: `#!/bin/sh\n${[
      'calls="$(dirname "$0")/calls"',
      'echo call >> "$calls"',
      `if [ "$(wc -l < "$calls")" -eq 1 ]; then echo "${ctx.downloadFailure}" >&2; exit 255; fi`,
      'echo \'{"steps": []}\'',
    ].join('\n')}`,
  });

  const result = await runInfraStack({
    args: ['preview', '--json'],
    infraPath: ctx.directory,
    retryDelayMs: 0,
  });

  expect(result).toStrictEqual({ exitCode: 0, stdout: '{"steps": []}\n', stderr: '' });
});

test('it gives up after three failed provider downloads', async () => {
  const ctx = await setupTest();

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'op', {
    script: `#!/bin/sh\n${[
      'echo call >> "$(dirname "$0")/calls"',
      `echo "${ctx.downloadFailure}" >&2`,
      'exit 255',
    ].join('\n')}`,
  });

  const result = await runInfraStack({
    args: ['preview', '--json'],
    infraPath: ctx.directory,
    retryDelayMs: 0,
  });

  const calls = await Bun.file(join(stubDirectory, 'calls')).text();

  expect({ calls, exitCode: result.exitCode }).toStrictEqual({
    calls: 'call\ncall\ncall\n',
    exitCode: 255,
  });
});

test.each([
  [
    'a panic of a provider plugin',
    'panic: runtime error: invalid memory address or nil pointer dereference',
  ],
  ['a fatal error of the Go runtime', 'fatal error: concurrent map writes'],
  [
    'a plugin that exited unexpectedly',
    'error: resource monitor shut down: plugin exited unexpectedly',
  ],
  [
    'a dropped connection to a plugin',
    'error: rpc error: code = Unavailable desc = error reading from server: EOF',
  ],
])('it runs the command again after %s', async (_name, crash) => {
  const ctx = await setupTest();

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'op', {
    script: `#!/bin/sh\n${[
      'calls="$(dirname "$0")/calls"',
      'echo call >> "$calls"',
      `if [ "$(wc -l < "$calls")" -eq 1 ]; then echo "${crash}" >&2; exit 2; fi`,
      'echo \'{"steps": []}\'',
    ].join('\n')}`,
  });

  const result = await runInfraStack({
    args: ['preview', '--json'],
    infraPath: ctx.directory,
    retryDelayMs: 0,
  });

  expect(result).toStrictEqual({ exitCode: 0, stdout: '{"steps": []}\n', stderr: '' });
});

test('it does not run the command again when the preview finds drift', async () => {
  const ctx = await setupTest();

  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'op', {
    script: `#!/bin/sh\n${[
      'echo call >> "$(dirname "$0")/calls"',
      "echo 'error: no changes were expected but changes were seen' >&2",
      'exit 255',
    ].join('\n')}`,
  });

  await runInfraStack({
    args: ['preview', '--expect-no-changes'],
    infraPath: ctx.directory,
    retryDelayMs: 0,
  });

  const calls = await Bun.file(join(stubDirectory, 'calls')).text();

  expect(calls).toBe('call\n');
});
