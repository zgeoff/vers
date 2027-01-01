import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { $ } from 'bun';
import { findGuardFault } from './find-guard-fault';
import { guards } from './guards';
import { pickFailedPlace } from './pick-failed-place';
import { shouldRetryGuard } from './should-retry-guard';
import type { Guard, TestRun } from './types';

const LIMIT_MS = 60_000;
const PATCHED_ATTEMPTS = 3;
const root = resolve(import.meta.dir, '../../..');
const copy = mkdtempSync(join(tmpdir(), 'vers-guards-'));

async function runTest(guard: Guard): Promise<TestRun> {
  const title = `^${guard.test.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`)}$`;

  const child = Bun.spawn(['bun', 'test', `./${guard.file}`, '-t', title], {
    cwd: join(copy, 'testing/core-simulator'),
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    stdout: 'ignore',
    stderr: 'pipe',
    timeout: LIMIT_MS,
  });

  const output = await new Response(child.stderr).text();

  await child.exited;

  return { exitCode: child.exitCode, output };
}

async function checkGuard(guard: Guard) {
  const patch = join(import.meta.dir, `${guard.patch}.patch`);

  const whole = await runTest(guard);
  const applied = await $`git apply ${patch}`.cwd(copy).nothrow().quiet();

  if (applied.exitCode !== 0) {
    return `the patch is stale: ${applied.stderr.toString().trim()}`;
  }

  try {
    let fault: string | null = null;

    for (let attempt = 1; attempt <= PATCHED_ATTEMPTS; attempt++) {
      const patched = await runTest(guard);

      const place = pickFailedPlace(patched.output, guard.file);
      const lines = place ? readFileSync(place.path, 'utf8').split('\n') : [];
      const failure = place ? { line: lines[place.line - 1] ?? '', error: place.error } : null;

      fault = findGuardFault(guard, { whole, patched, failure });

      if (fault !== null) {
        console.log(`${guard.patch}: attempt ${attempt} with the guard out: ${fault}`);
        console.log(patched.output);
      }

      if (!shouldRetryGuard(fault, { whole, patched })) {
        break;
      }
    }

    return fault;
  } finally {
    await $`git apply --reverse ${patch}`.cwd(copy).quiet();
  }
}

let faults = 0;

try {
  // each package's links to other packages are relative, so in the copy they reach the copy
  await $`tar --exclude=./node_modules --exclude=./.git --exclude=./.turbo -cf - . | tar -xf - -C ${copy}`.cwd(
    root,
  );

  symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'));

  for (const guard of guards) {
    const fault = await checkGuard(guard);

    faults += fault === null ? 0 : 1;

    console.log(`${fault === null ? 'proved' : 'FAILED'}  ${guard.patch}: ${guard.test}`);

    if (fault !== null) {
      console.log(`        ${fault}`);
    }
  }
} finally {
  rmSync(copy, { recursive: true, force: true });
}

process.exitCode = faults === 0 ? 0 : 1;
