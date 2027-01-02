import { expect, onTestFinished, test } from 'bun:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { updateEnv } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { readGitEnv, runGit } from '@zgeoff/testing/git';
import { hasInfraChange, readInfraChange } from './read-infra-change';

async function setupTest() {
  // a git hook exports GIT_DIR and its siblings to every child process, and git honours them over
  // `cwd`, so under the pre-push gate the fixture commands and the reader would otherwise act on
  // the real repository
  for (const name of Object.keys(process.env).filter((key) => key.startsWith('GIT_'))) {
    updateEnv(name, undefined);
  }

  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'vers-infra-change-'));

  onTestFinished(async () => {
    await fs.rm(cwd, { force: true, recursive: true });
  });

  const gitEnv = readGitEnv(createTempDir('git-home').path);

  const git = async (args: ReadonlyArray<string>): Promise<string> => {
    const stdout = await runGit(cwd, gitEnv, args);

    return stdout.trim();
  };

  await git(['init', '-q', '-b', 'main']);

  const commitFile = async (file: string): Promise<string> => {
    await fs.mkdir(path.dirname(path.join(cwd, file)), { recursive: true });
    await fs.writeFile(path.join(cwd, file), `${file}\n`);

    await git(['add', '.']);
    await git(['commit', '-q', '-m', `change ${file}`]);

    return git(['rev-parse', 'HEAD']);
  };

  return { commitFile, cwd, git };
}

test.each([
  ['infra/neon.ts', true],
  ['bun.lock', true],
  ['package.json', true],
  ['scripts/src/infra/run-infra-step.ts', true],
  ['apps/web/package.json', false],
  ['services/accounts/src/index.ts', false],
])('it reads a change to %s as an infra change: %s', (changed, expected) => {
  expect(hasInfraChange([changed])).toBe(expected);
});

test('it finds a change when a commit since the last apply touched the program', async () => {
  const ctx = await setupTest();
  const applied = await ctx.commitFile('README.md');

  await ctx.commitFile('infra/axiom.ts');
  await ctx.commitFile('apps/web/src/index.ts');

  const change = await readInfraChange({ beforeSHA: 'unused', cwd: ctx.cwd, appliedSHA: applied });

  expect(change).toStrictEqual({ base: applied, changed: true });
});

test('it finds no change when no commit since the last apply touched the program', async () => {
  const ctx = await setupTest();
  const applied = await ctx.commitFile('infra/axiom.ts');

  await ctx.commitFile('apps/web/src/index.ts');

  const change = await readInfraChange({ beforeSHA: 'unused', cwd: ctx.cwd, appliedSHA: applied });

  expect(change).toStrictEqual({ base: applied, changed: false });
});

test('it finds no change for a commit that is the last applied one or older', async () => {
  const ctx = await setupTest();

  await ctx.commitFile('infra/axiom.ts');

  const older = await ctx.git(['rev-parse', 'HEAD']);
  const applied = await ctx.commitFile('infra/neon.ts');

  await ctx.git(['checkout', '-q', older]);

  const change = await readInfraChange({ beforeSHA: 'unused', cwd: ctx.cwd, appliedSHA: applied });

  expect(change).toStrictEqual({ base: applied, changed: false });
});

test('it finds a change when the program was changed and reverted since the last apply', async () => {
  const ctx = await setupTest();

  await ctx.commitFile('README.md');

  const applied = await ctx.git(['rev-parse', 'HEAD']);

  await ctx.commitFile('infra/dns.ts');
  await ctx.git(['revert', '--no-edit', 'HEAD']);

  const change = await readInfraChange({ beforeSHA: 'unused', cwd: ctx.cwd, appliedSHA: applied });

  expect(change).toStrictEqual({ base: applied, changed: true });
});

test('it applies on every push while no apply is recorded, so a failed change stays pending', async () => {
  const ctx = await setupTest();
  const first = await ctx.commitFile('README.md');

  await ctx.commitFile('infra/axiom.ts');

  const retry = await readInfraChange({ beforeSHA: first, cwd: ctx.cwd, appliedSHA: undefined });
  const failed = await ctx.git(['rev-parse', 'HEAD']);

  await ctx.commitFile('apps/web/src/index.ts');

  const later = await readInfraChange({ beforeSHA: failed, cwd: ctx.cwd, appliedSHA: undefined });

  expect(retry).toStrictEqual({ base: first, changed: true });
  expect(later).toStrictEqual({ base: failed, changed: true });
});

test('it applies when the last applied commit is missing from the history', async () => {
  const ctx = await setupTest();
  const before = await ctx.commitFile('README.md');

  const change = await readInfraChange({
    beforeSHA: before,
    cwd: ctx.cwd,
    appliedSHA: '0123456789abcdef0123456789abcdef01234567',
  });

  expect(change).toStrictEqual({ base: before, changed: true });
});
