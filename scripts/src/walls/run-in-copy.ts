import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { readPaths } from './read-paths';
import { readRemovalOptions } from './read-removal-options';
import type { CopyCheck, Fault, RunInCopy } from './types';

interface Change {
  // every file that the copy keeps
  readonly paths: ReadonlyArray<string>;

  // the new text of each file that differs in the copy
  readonly files: Readonly<Record<string, string>>;
}

const secrets = /(?:^|\/)\.env(?:$|\.)/u;

// Checks a change in a copy of the repo, so the working copy stays as it is. A check that changes
// another file in the copy is a fault.
export async function runInCopy(
  root: string,
  change: Change,
  verify: CopyCheck,
): Promise<Array<Fault>> {
  const copy = mkdtempSync(join(tmpdir(), 'vers-removal-'));

  const git = (...args: ReadonlyArray<string>) => {
    const result = Bun.spawnSync(['git', ...args], readRemovalOptions(copy));

    if (!result.success) {
      throw new Error(`git ${args[0]} failed in the copy: ${result.stderr.toString()}`);
    }

    return result.stdout.toString();
  };

  try {
    git('clone', '--local', '--shared', '--no-checkout', '-q', '--', root, copy);

    // a service's committed defaults come from the commit, so no local value reaches the copy
    const settings = change.paths.filter((path) => secrets.test(path));

    if (settings.length > 0) {
      const committed = git('ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', ...settings);

      for (const path of committed.split('\0').filter(Boolean)) {
        git('restore', '--source=HEAD', '--worktree', '--', path);
      }
    }

    for (const path of change.paths.filter((entry) => !secrets.test(entry))) {
      const source = join(root, path);
      const file = join(copy, path);

      mkdirSync(dirname(file), { recursive: true });

      if (!lstatSync(source).isSymbolicLink()) {
        copyFileSync(source, file);
        continue;
      }

      const link = readlinkSync(source);

      if (!resolve(dirname(file), link).startsWith(`${copy}${sep}`)) {
        return [{ check: 8, message: `Cannot verify a link outside the copy at ${path}.` }];
      }

      symlinkSync(link, file);
    }

    for (const [path, source] of Object.entries(change.files)) {
      const file = join(copy, path);

      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, source);
    }

    git('add', '--all', '--force');

    const run: RunInCopy = (command, env = {}) => {
      const options = readRemovalOptions(copy);

      return Bun.spawn([process.execPath, ...command], {
        ...options,
        env: { ...options.env, ...env },
        stdout: 'inherit',
        stderr: 'inherit',
      }).exited;
    };

    if (existsSync(join(copy, 'bun.lock'))) {
      if ((await run(['install'])) !== 0) {
        return [{ check: 8, message: 'Fix workspace dependencies in the copy.' }];
      }

      git('add', '--force', 'bun.lock');
    }

    const faults = await verify(copy, run);

    if (faults.length > 0) {
      return faults;
    }

    const changed = readPaths(copy, [
      '--modified',
      '--others',
      '--exclude-per-directory=.gitignore',
    ]);

    return [...new Set(changed)].map((path) => ({
      check: 8,
      message: `Unexpected change to ${path}`,
    }));
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
