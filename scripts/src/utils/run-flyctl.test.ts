import { expect, onTestFinished, test } from 'bun:test';
import { chmodSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { updateEnv, waitFor } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { runFlyctl } from './run-flyctl';

test('it returns what flyctl wrote to stdout', async () => {
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);
  createStubBin(stubDirectory, 'flyctl', { script: '#!/bin/sh\necho "$@"' });

  await expect(runFlyctl(['machines', 'list', '--json'])).resolves.toBe('machines list --json\n');
});

test('it rejects with the exit code and stderr of a flyctl call that fails', async () => {
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'flyctl', {
    script: '#!/bin/sh\necho "app not found" >&2\nexit 1',
  });

  await expect(runFlyctl(['status', '--app', 'vers-missing'])).rejects.toMatchObject({
    exitCode: 1,
    message: 'flyctl status --app vers-missing failed with exit code 1\napp not found',
    stderr: 'app not found\n',
  });
});

test('it ends flyctl when the process that ran it gets SIGTERM', async () => {
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  const flyctlPath = createStubBin(stubDirectory, 'flyctl', {
    script: '#!/bin/sh\necho $$ > "$(dirname "$0")/pid"\nexec sleep 30',
  }).path;

  const pidPath = join(dirname(flyctlPath), 'pid');

  const cli = Bun.spawn(
    [
      'bun',
      '-e',
      `import { runFlyctl } from ${JSON.stringify(join(import.meta.dir, 'run-flyctl.ts'))};
      await runFlyctl(['machines', 'list']);`,
    ],
    { env: process.env },
  );

  onTestFinished(() => {
    cli.kill('SIGKILL');
  });

  // a read can land after the stub creates the file and before it writes the pid, and an empty read
  // parses as 0, which signals the test's own process group
  const flyctlPID = await waitFor(
    async () => {
      const pidText = await readFile(pidPath, 'utf8');

      const pid = Number(pidText);

      expect(pid).toBeGreaterThan(0);

      return pid;
    },
    { timeoutMs: 3000 },
  );

  cli.kill('SIGTERM');

  await cli.exited;

  await waitFor(() => {
    expect(() => process.kill(flyctlPID, 0)).toThrow(expect.objectContaining({ code: 'ESRCH' }));
  });
});

test('it ends a flyctl call that is still pending when the cancel signal aborts', async () => {
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  // the script is the command itself, with no stand-in in front of it: a stand-in passes SIGTERM on
  // and exits with 143, so the error would carry no signal, and this test asserts that field
  const flyctlPath = join(stubDirectory, 'flyctl');

  writeFileSync(flyctlPath, '#!/bin/sh\nexec sleep 30\n');
  chmodSync(flyctlPath, 0o755);

  await expect(
    runFlyctl(['machines', 'list'], { cancelSignal: AbortSignal.timeout(50) }),
  ).rejects.toMatchObject({ signal: 'SIGTERM' });
});

// the stub loops for as long as the stand-in that runs it lives, because a SIGKILL ends the
// stand-in and cannot reach the script
test('it sends SIGINT to a flyctl call that outlives its interrupt deadline', async () => {
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'flyctl', {
    script:
      '#!/bin/sh\ntrap \'echo interrupted; exit 130\' INT\nwhile kill -0 "$PPID" 2>/dev/null; do sleep 0.05; done',
  });

  // a SIGINT that reaches the stub before its trap is set ends it with the shell's default exit, and
  // a loaded host can take longer than 100 ms to start the stub
  await expect(
    runFlyctl(['deploy'], { interrupt: { afterMs: 1000, graceMs: 2000 } }),
  ).rejects.toMatchObject({ exitCode: 130, stdout: 'interrupted\n' });
});

test('it kills a flyctl call that ignores SIGINT once the grace runs out', async () => {
  const stubDirectory = createTempDir('stubs').path;

  updateEnv('PATH', `${stubDirectory}:${process.env['PATH'] ?? ''}`);

  createStubBin(stubDirectory, 'flyctl', {
    script: '#!/bin/sh\ntrap \'\' INT\nwhile kill -0 "$PPID" 2>/dev/null; do sleep 0.05; done',
  });

  await expect(
    runFlyctl(['deploy'], { interrupt: { afterMs: 1000, graceMs: 100 } }),
  ).rejects.toMatchObject({ signal: 'SIGKILL' });
});
