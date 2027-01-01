import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStubBin } from '@zgeoff/testing/bin';

// Each test runs the real runLocalStack in its own process, through run-stub-local-stack.ts, with
// a stand-in `bunx` on PATH. A process of its own lets a test send it SIGTERM and
// SIGKILL, as wringer's `down` does.

interface StackRun {
  readonly answers: Readonly<Record<string, object>>;
  readonly stopGraceMs: number;
  readonly heldChildren: number;
  readonly failedChildren: number;
}

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'run-local-stack-'));

  const pidDirectory = join(directory, 'pids');

  await mkdir(pidDirectory);

  // a stand-in child that outlives a killed stack still dies with the test
  onTestFinished(async () => {
    for (const pid of await readdir(pidDirectory)) {
      try {
        process.kill(Number(pid), 'SIGKILL');
      } catch {
        // already gone
      }
    }

    await rm(directory, { recursive: true, force: true });
  });

  const binDirectory = join(directory, 'bin');
  const scriptPath = join(import.meta.dir, '..', '..', 'run-stub-command.ts');

  createStubBin(binDirectory, 'bunx', {
    script: `#!/bin/sh\nexec bun '${scriptPath}' bunx "$@"\n`,
  });

  return {
    startStack: (run: StackRun) => {
      const stack = Bun.spawn(
        ['bun', join(import.meta.dir, '..', '..', 'run-stub-local-stack.ts')],
        {
          env: {
            ...process.env,
            PATH: `${binDirectory}:${process.env['PATH'] ?? ''}`,
            STUB_COMMAND_ANSWERS: JSON.stringify(run.answers),
            STUB_PID_DIRECTORY: pidDirectory,
            STUB_STACK_PARTS: JSON.stringify({
              stopGraceMs: run.stopGraceMs,
              heldChildren: run.heldChildren,
              failedChildren: run.failedChildren,
            }),
          },
          stdout: 'pipe',
          stderr: 'ignore',
        },
      );

      onTestFinished(() => {
        stack.kill('SIGKILL');
      });

      return stack;
    },
    countStartedChildren: async () => {
      const pids = await readdir(pidDirectory);

      return pids.length;
    },
    killOneChild: async () => {
      const pids = await readdir(pidDirectory);

      process.kill(Number(pids[0]), 'SIGKILL');
    },

    // signal 0 checks that a process exists without touching it
    countLiveChildren: async () => {
      const pids = await readdir(pidDirectory);

      return pids.filter((pid) => {
        try {
          return process.kill(Number(pid), 0);
        } catch {
          return false;
        }
      }).length;
    },
  };
}

test('it exits 1 and starts nothing when the build fails', async () => {
  const ctx = await setupTest();

  const stack = ctx.startStack({
    answers: { bunx: { exitCode: 1 } },
    stopGraceMs: 3000,
    heldChildren: 1,
    failedChildren: 0,
  });

  const exitCode = await stack.exited;
  const startedChildren = await ctx.countStartedChildren();

  expect({ exitCode, startedChildren }).toStrictEqual({ exitCode: 1, startedChildren: 0 });
});

test('it exits 1 and stops the other children when one stops before it is ready', async () => {
  const ctx = await setupTest();

  const stack = ctx.startStack({
    answers: {},
    stopGraceMs: 500,
    heldChildren: 2,
    failedChildren: 1,
  });

  const exitCode = await stack.exited;
  const liveChildren = await ctx.countLiveChildren();

  expect({ exitCode, liveChildren }).toStrictEqual({ exitCode: 1, liveChildren: 0 });
});

test('it exits 1 and stops the other children when one stops while the stack is up', async () => {
  const ctx = await setupTest();

  const stack = ctx.startStack({
    answers: {},
    stopGraceMs: 500,
    heldChildren: 2,
    failedChildren: 0,
  });

  await stack.stdout.getReader().read();
  await ctx.killOneChild();

  const exitCode = await stack.exited;
  const liveChildren = await ctx.countLiveChildren();

  expect({ exitCode, liveChildren }).toStrictEqual({ exitCode: 1, liveChildren: 0 });
});

test('it stops every child before the SIGKILL when children hold their stop', async () => {
  const ctx = await setupTest();

  const stack = ctx.startStack({
    answers: {},
    stopGraceMs: 500,
    heldChildren: 4,
    failedChildren: 0,
  });

  await stack.stdout.getReader().read();

  // wringer's `down`: SIGTERM, then SIGKILL once its grace runs out, here 1.5 s
  stack.kill('SIGTERM');

  const forceKill = setTimeout(() => {
    stack.kill('SIGKILL');
  }, 1500);

  onTestFinished(() => {
    clearTimeout(forceKill);
  });

  const exitCode = await stack.exited;
  const liveChildren = await ctx.countLiveChildren();

  expect({ exitCode, liveChildren }).toStrictEqual({ exitCode: 0, liveChildren: 0 });
});
