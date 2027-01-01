import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import type { buildLists } from './build-lists';
import { readFormattedList } from './build-lists';
import { contentPaths, dropContent } from './content-names';
import { readPaths } from './read-paths';
import { readRemoval } from './read-removal';
import { readRemovalOptions } from './read-removal-options';
import type { Fault } from './types';

type Run = (command: Array<string>, env?: Readonly<Record<string, string>>) => Promise<number>;

const secrets = /(?:^|\/)\.env(?:$|\.)/u;

export async function runRemoval(
  root: string,
  asked: string,
  data: Parameters<typeof buildLists>[0],
  verify: (copy: string, run: Run) => Array<Fault> | Promise<Array<Fault>>,
): Promise<Array<Fault>> {
  const plan = await readRemoval(root, asked, data);

  if (plan.kind === 'refused') {
    return plan.faults;
  }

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

    const kept = plan.paths.filter(
      (path) => !plan.folders.some((folder) => path.startsWith(folder)),
    );

    // a service's committed defaults come from the commit, so no local value reaches the copy
    const settings = kept.filter((path) => secrets.test(path));

    if (settings.length > 0) {
      const committed = git('ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', ...settings);

      for (const path of committed.split('\0').filter(Boolean)) {
        git('restore', '--source=HEAD', '--worktree', '--', path);
      }
    }

    for (const path of kept.filter((entry) => !secrets.test(entry))) {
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

    for (const [path, source] of Object.entries(plan.files)) {
      const file = join(copy, path);

      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, source);
    }

    await writeContent(
      copy,
      plan.removed.map((feature) => feature.name),
    );

    git('add', '--all', '--force');

    const run: Run = (command, env = {}) => {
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
        return [{ check: 8, message: 'Fix workspace dependencies after removal.' }];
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

async function writeContent(copy: string, names: ReadonlyArray<string>) {
  for (const path of contentPaths.filter((entry) => existsSync(join(copy, entry)))) {
    const before: unknown = JSON.parse(readFileSync(join(copy, path), 'utf8'));
    const after = dropContent(before, names);

    if (!Bun.deepEquals(before, after)) {
      const text = await readFormattedList(path, JSON.stringify(after));

      writeFileSync(join(copy, path), text);
    }
  }
}
