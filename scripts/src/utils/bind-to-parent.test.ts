import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitFor } from '@zgeoff/testing';
import { bindToParent } from './bind-to-parent';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'bind-to-parent-'));

  onTestFinished(async () => {
    await rm(directory, { force: true, recursive: true });
  });

  return { directory };
}

test.each([
  ['SIGHUP', 129],
  ['SIGINT', 130],
  ['SIGTERM', 143],
] as const)(
  'it kills the child and exits like the default handler when the parent gets %s',
  async (signal, exitCode) => {
    const ctx = await setupTest();

    const pidPath = join(ctx.directory, 'pid');

    const parent = Bun.spawn([
      'bun',
      '-e',
      `import { bindToParent } from ${JSON.stringify(join(import.meta.dir, 'bind-to-parent.ts'))};
      const child = Bun.spawn(['sleep', '10']);
      bindToParent(child);
      await Bun.write(${JSON.stringify(pidPath)}, String(child.pid));
      await child.exited;`,
    ]);

    onTestFinished(() => {
      parent.kill('SIGKILL');
    });

    // a read can land after another process creates the file and before it writes the pid, and an
    // empty read parses as 0, which signals the test's own process group
    const childPID = await waitFor(
      async () => {
        const pidText = await readFile(pidPath, 'utf8');

        const pid = Number(pidText);

        expect(pid).toBeGreaterThan(0);

        return pid;
      },
      { timeoutMs: 3000 },
    );

    parent.kill(signal);

    const parentExitCode = await parent.exited;

    expect(parentExitCode).toBe(exitCode);

    await waitFor(() => {
      expect(() => process.kill(childPID, 0)).toThrow(expect.objectContaining({ code: 'ESRCH' }));
    });
  },
);

test('it waits for the child to exit before the parent exits', async () => {
  const ctx = await setupTest();

  const readyPath = join(ctx.directory, 'ready');
  const boundPath = join(ctx.directory, 'bound');
  const donePath = join(ctx.directory, 'done');
  const exitPath = join(ctx.directory, 'done-at-exit');

  // the loop is bounded, because a child that outlives a failed test holds the test runner's stderr
  // open, and turbo waits on that pipe until the job times out
  const childScript = `trap 'sleep 0.3; echo done > "${donePath}"; exit 0' TERM\necho ready > "${readyPath}"\nfor _ in $(seq 200); do sleep 0.05; done`;

  const parent = Bun.spawn([
    'bun',
    '-e',
    `import { copyFileSync } from 'node:fs';
    import { bindToParent } from ${JSON.stringify(join(import.meta.dir, 'bind-to-parent.ts'))};
    const child = Bun.spawn(['sh', '-c', ${JSON.stringify(childScript)}]);
    bindToParent(child, { graceMs: 3000 });
    process.once('exit', () => copyFileSync(${JSON.stringify(donePath)}, ${JSON.stringify(exitPath)}));
    await Bun.write(${JSON.stringify(boundPath)}, 'bound');
    await child.exited;`,
  ]);

  onTestFinished(() => {
    parent.kill('SIGKILL');
  });

  // the child can write its marker before the parent runs on from the spawn, and a signal that
  // lands in between meets the default exit of the parent, so each process writes its own marker
  await waitFor(() => Promise.all([readFile(readyPath, 'utf8'), readFile(boundPath, 'utf8')]), {
    timeoutMs: 3000,
  });

  parent.kill('SIGTERM');

  await parent.exited;

  // the parent copies the child's marker as it exits, so a marker that lands later can't pass
  await expect(readFile(exitPath, 'utf8')).resolves.toBe('done\n');
});

test('it kills a child that ignores its signal once the grace runs out', async () => {
  const ctx = await setupTest();

  const boundPath = join(ctx.directory, 'bound');
  const pidPath = join(ctx.directory, 'pid');

  // sleep keeps the ignored signal across exec, and ends by itself when a failed test leaves it
  // running, so it can't hold the test runner's stderr open until the job times out
  const childScript = `trap '' TERM\necho $$ > "${pidPath}"\nexec sleep 10`;

  // the child writes its pid only after its trap is set, so the signal never meets the shell's
  // default exit
  const parent = Bun.spawn([
    'bun',
    '-e',
    `import { bindToParent } from ${JSON.stringify(join(import.meta.dir, 'bind-to-parent.ts'))};
    const child = Bun.spawn(['sh', '-c', ${JSON.stringify(childScript)}]);
    bindToParent(child, { graceMs: 200 });
    await Bun.write(${JSON.stringify(boundPath)}, 'bound');
    await child.exited;`,
  ]);

  onTestFinished(() => {
    parent.kill('SIGKILL');
  });

  const childPID = await waitFor(
    async () => {
      // the child can write its pid before the parent binds it
      const [pidText] = await Promise.all([readFile(pidPath, 'utf8'), readFile(boundPath, 'utf8')]);

      const pid = Number(pidText);

      expect(pid).toBeGreaterThan(0);

      return pid;
    },
    { timeoutMs: 3000 },
  );

  parent.kill('SIGTERM');

  const parentExitCode = await parent.exited;

  expect(parentExitCode).toBe(143);
  expect(() => process.kill(childPID, 0)).toThrow(expect.objectContaining({ code: 'ESRCH' }));
});

test('it removes its listeners once the child exits', async () => {
  const listenersBefore = process.listenerCount('SIGTERM');
  const child = Bun.spawn(['true']);

  bindToParent(child);

  await child.exited;

  expect(process.listenerCount('SIGTERM')).toBe(listenersBefore);
});
